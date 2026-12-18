/**
 * Readwise adapter: a small API client (auth check, per-kind counts, export
 * pages) and the mapping from Readwise's export shape to what we import.
 * External input is validated with zod; the token is only ever sent in the
 * Authorization header and never logged or put in an error message.
 */
import { z } from "zod";

import type { books } from "@/lib/db/schema";

export const READWISE_SOURCE = "readwise" as const;
const API = "https://readwise.io/api/v2";

export type BookKind = typeof books.$inferSelect.kind;

/**
 * Only Readwise's "books" category is imported: its highlights are the ones
 * that become Insights. Articles, tweets, podcasts and notes are left behind.
 */
export const READWISE_BOOKS_CATEGORY = "books" as const;

/** How many of the most recent highlights one sync considers (the cost cap). */
export const READWISE_SYNC_LIMIT = 100;

export const UNSORTED_TITLE = "Unsorted Readwise notes";
/** The per-user `import_book_refs` key of the "Unsorted Readwise notes" entry. */
export const UNSORTED_EXTERNAL_ID = "unsorted";

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

/** The token was rejected (revoked or wrong): stop and ask the user to reconnect. */
export class ReadwiseAuthError extends Error {
  constructor() {
    super("Readwise rejected the access token");
    this.name = "ReadwiseAuthError";
  }
}

/** Readwise asked us to slow down; retry after this many seconds. */
export class ReadwiseRateLimitError extends Error {
  constructor(readonly retryAfterSeconds: number) {
    super(`Readwise rate limit; retry in ${retryAfterSeconds}s`);
    this.name = "ReadwiseRateLimitError";
  }
}

/** Readwise is down or returned something unexpected. */
export class ReadwiseUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ReadwiseUnavailableError";
  }
}

// ---------------------------------------------------------------------------
// Response schemas (only the fields we use)
// ---------------------------------------------------------------------------

const exportHighlightSchema = z.object({
  id: z.number(),
  is_deleted: z.boolean().optional().default(false),
  text: z.string().nullable().optional(),
  note: z.string().nullable().optional(),
  highlighted_at: z.string().nullable().optional(),
});

const exportSourceSchema = z.object({
  user_book_id: z.number(),
  is_deleted: z.boolean().optional().default(false),
  title: z.string().nullable().optional(),
  author: z.string().nullable().optional(),
  category: z.string().nullable().optional(),
  asin: z.string().nullable().optional(),
  cover_image_url: z.string().nullable().optional(),
  highlights: z.array(exportHighlightSchema).default([]),
});

const exportPageSchema = z.object({
  nextPageCursor: z.union([z.string(), z.number()]).nullable().optional(),
  results: z.array(exportSourceSchema),
});

const booksPageSchema = z.object({
  next: z.string().nullable().optional(),
  results: z.array(
    z.object({
      category: z.string().nullable().optional(),
      num_highlights: z.number().optional().default(0),
    }),
  ),
});

export type ExportSource = z.input<typeof exportSourceSchema>;
export type ExportPage = {
  nextCursor: string | null;
  sources: ExportSource[];
};

/** Books and highlights in the user's Readwise account, for the wizard. */
export type BookCounts = { sources: number; highlights: number };

// ---------------------------------------------------------------------------
// Client
// ---------------------------------------------------------------------------

export type ReadwiseClient = {
  /** True if the token is valid; throws ReadwiseUnavailableError on an outage. */
  validateToken(): Promise<boolean>;
  countBooks(): Promise<BookCounts>;
  fetchExportPage(input: {
    updatedAfter: Date | null;
    cursor: string | null;
  }): Promise<ExportPage>;
};

type FetchLike = typeof fetch;

export function createReadwiseClient(
  token: string,
  fetchImpl: FetchLike = fetch,
): ReadwiseClient {
  async function request(path: string): Promise<Response> {
    let response: Response;
    try {
      response = await fetchImpl(`${API}${path}`, {
        headers: { Authorization: `Token ${token}` },
        cache: "no-store",
      });
    } catch {
      throw new ReadwiseUnavailableError("Couldn't reach Readwise");
    }
    if (response.status === 401 || response.status === 403) {
      throw new ReadwiseAuthError();
    }
    if (response.status === 429) {
      const header = Number(response.headers.get("retry-after"));
      throw new ReadwiseRateLimitError(
        Number.isFinite(header) && header > 0 ? Math.ceil(header) : 60,
      );
    }
    if (!response.ok) {
      throw new ReadwiseUnavailableError(
        `Readwise returned ${response.status}`,
      );
    }
    return response;
  }

  async function json<T>(path: string, schema: z.ZodType<T>): Promise<T> {
    const response = await request(path);
    const parsed = schema.safeParse(await response.json());
    if (!parsed.success) {
      throw new ReadwiseUnavailableError(
        "Readwise returned an unexpected shape",
      );
    }
    return parsed.data;
  }

  return {
    async validateToken() {
      try {
        await request("/auth/");
        return true;
      } catch (error) {
        if (error instanceof ReadwiseAuthError) return false;
        throw error;
      }
    },

    async countBooks() {
      const counts: BookCounts = { sources: 0, highlights: 0 };
      let path: string | null = "/books/?page_size=1000&category=books";
      while (path) {
        const page: z.infer<typeof booksPageSchema> = await json(
          path,
          booksPageSchema,
        );
        for (const source of page.results) {
          if (source.category !== READWISE_BOOKS_CATEGORY) continue;
          counts.sources += 1;
          counts.highlights += source.num_highlights;
        }
        path = page.next ? page.next.replace(API, "") : null;
      }
      return counts;
    },

    async fetchExportPage({ updatedAfter, cursor }) {
      const query = new URLSearchParams();
      if (updatedAfter) query.set("updatedAfter", updatedAfter.toISOString());
      if (cursor) query.set("pageCursor", cursor);
      const qs = query.toString();
      const page = await json(
        `/export/${qs ? `?${qs}` : ""}`,
        exportPageSchema,
      );
      return {
        nextCursor:
          page.nextPageCursor == null ? null : String(page.nextPageCursor),
        sources: page.results,
      };
    },
  };
}

// ---------------------------------------------------------------------------
// Mapping
// ---------------------------------------------------------------------------

export type MappedHighlight = {
  /** Readwise's highlight id, as a string. */
  externalId: string;
  text: string;
  note: string | null;
  annotatedAt: Date | null;
};

export type MappedSource = {
  /** Readwise's `user_book_id`, as a string; the per-user key for non-book sources. */
  externalId: string;
  kind: BookKind;
  title: string;
  author: string | null;
  /** Present for Kindle books: the shared-catalog match key. */
  asin: string | null;
  coverImageUrl: string | null;
  /** No title: its highlights go to the per-user "Unsorted Readwise notes" entry. */
  unsorted: boolean;
  highlights: MappedHighlight[];
};

function clean(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

export type SourceFilter = {
  /** A Readwise book id, or part of a title (case, spacing and punctuation ignored). */
  book?: string;
  /** Only these Readwise highlight ids (the sync's most-recent selection). */
  highlightIds?: ReadonlySet<string>;
};

const squash = (value: string | null | undefined) =>
  (value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "");

function sourceMatchesBook(source: ExportSource, book: string): boolean {
  const query = book.trim();
  if (/^\d+$/.test(query) && String(source.user_book_id) === query) return true;
  const wanted = squash(query);
  return wanted !== "" && squash(source.title).includes(wanted);
}

/**
 * Maps one export source. Only books are imported: other categories, deleted
 * sources and highlights, and highlights with no text are dropped, as are
 * sources the filter excludes. Returns null when nothing is left to import.
 */
export function mapExportSource(
  source: ExportSource,
  filter: SourceFilter = {},
): MappedSource | null {
  if (source.is_deleted) return null;
  if (source.category !== READWISE_BOOKS_CATEGORY) return null;
  if (filter.book && !sourceMatchesBook(source, filter.book)) return null;

  const highlights = (source.highlights ?? []).flatMap((highlight) => {
    const text = clean(highlight.text);
    if (highlight.is_deleted || !text) return [];
    if (filter.highlightIds && !filter.highlightIds.has(String(highlight.id))) {
      return [];
    }
    const annotatedAt = highlight.highlighted_at
      ? new Date(highlight.highlighted_at)
      : null;
    return [
      {
        externalId: String(highlight.id),
        text,
        note: clean(highlight.note),
        annotatedAt:
          annotatedAt && !Number.isNaN(annotatedAt.getTime())
            ? annotatedAt
            : null,
      },
    ];
  });
  if (highlights.length === 0) return null;

  const title = clean(source.title);
  return {
    externalId: String(source.user_book_id),
    kind: "book",
    title: title ?? UNSORTED_TITLE,
    author: clean(source.author),
    asin: clean(source.asin),
    coverImageUrl: clean(source.cover_image_url),
    unsorted: title === null,
    highlights,
  };
}

/** A highlight seen while scanning: its Readwise id and when it was highlighted. */
export type RecentCandidate = { id: string; at: string | null };

/**
 * The `limit` most recent of `current` plus `incoming`, newest first. A
 * highlight with no date counts as oldest; ties go to the higher Readwise id
 * (newer). Deduplicates by id, so a retried scan page changes nothing.
 */
export function selectMostRecent(
  current: readonly RecentCandidate[],
  incoming: readonly RecentCandidate[],
  limit: number,
): RecentCandidate[] {
  const byId = new Map<string, RecentCandidate>();
  for (const candidate of [...current, ...incoming]) {
    byId.set(candidate.id, candidate);
  }
  const time = (c: RecentCandidate) => (c.at ? Date.parse(c.at) : -Infinity);
  return [...byId.values()]
    .sort((a, b) => {
      const byTime = time(b) - time(a);
      if (byTime !== 0 && !Number.isNaN(byTime)) return byTime;
      return Number(b.id) - Number(a.id);
    })
    .slice(0, Math.max(0, limit));
}
