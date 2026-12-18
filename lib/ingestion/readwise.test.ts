import { describe, expect, it, vi } from "vitest";

import {
  createReadwiseClient,
  mapExportSource,
  ReadwiseAuthError,
  ReadwiseRateLimitError,
  ReadwiseUnavailableError,
  totalsForKinds,
  UNSORTED_TITLE,
  type ExportSource,
} from "@/lib/ingestion/readwise";

const ALL = ["books", "articles", "tweets", "podcasts", "supplementals"];

function source(over: Partial<ExportSource> = {}): ExportSource {
  return {
    user_book_id: 7,
    is_deleted: false,
    title: "The Silk Roads",
    author: "Peter Frankopan",
    category: "books",
    asin: "B01234",
    cover_image_url: "https://example.com/c.jpg",
    highlights: [
      {
        id: 101,
        is_deleted: false,
        text: "  A highlight.  ",
        note: " my note ",
        highlighted_at: "2026-01-02T03:04:05Z",
      },
    ],
    ...over,
  };
}

describe("mapExportSource", () => {
  it("maps a Kindle book with its ASIN, trimmed text and note", () => {
    const mapped = mapExportSource(source(), ALL)!;
    expect(mapped).toMatchObject({
      externalId: "7",
      kind: "book",
      title: "The Silk Roads",
      author: "Peter Frankopan",
      asin: "B01234",
      unsorted: false,
    });
    expect(mapped.highlights).toEqual([
      {
        externalId: "101",
        text: "A highlight.",
        note: "my note",
        annotatedAt: new Date("2026-01-02T03:04:05Z"),
      },
    ]);
  });

  it.each([
    ["articles", "article"],
    ["tweets", "tweet"],
    ["podcasts", "podcast"],
    ["supplementals", "other"],
  ])(
    "maps the %s category to kind %s and ignores any ASIN",
    (category, kind) => {
      const mapped = mapExportSource(source({ category }), ALL)!;
      expect(mapped.kind).toBe(kind);
      expect(mapped.asin).toBeNull();
    },
  );

  it("drops deleted sources, deleted highlights and highlights with no text", () => {
    expect(mapExportSource(source({ is_deleted: true }), ALL)).toBeNull();
    const mapped = mapExportSource(
      source({
        highlights: [
          { id: 1, is_deleted: true, text: "gone", note: null },
          { id: 2, is_deleted: false, text: "   ", note: null },
          { id: 3, is_deleted: false, text: "kept", note: null },
        ],
      }),
      ALL,
    )!;
    expect(mapped.highlights.map((h) => h.externalId)).toEqual(["3"]);
    expect(
      mapExportSource(
        source({ highlights: [{ id: 1, is_deleted: true, text: "x" }] }),
        ALL,
      ),
    ).toBeNull();
  });

  it("filters by the selected kinds and ignores unknown categories", () => {
    expect(mapExportSource(source(), ["articles"])).toBeNull();
    expect(mapExportSource(source({ category: "weird" }), ALL)).toBeNull();
  });

  it("sends a source with no title to the unsorted entry", () => {
    const mapped = mapExportSource(
      source({ category: "supplementals", title: " ", asin: null }),
      ALL,
    )!;
    expect(mapped).toMatchObject({ unsorted: true, title: UNSORTED_TITLE });
  });

  it("treats an unparsable highlighted_at as unknown", () => {
    const mapped = mapExportSource(
      source({
        highlights: [{ id: 1, text: "x", highlighted_at: "not a date" }],
      }),
      ALL,
    )!;
    expect(mapped.highlights[0].annotatedAt).toBeNull();
  });
});

describe("totalsForKinds", () => {
  it("sums only the selected kinds", () => {
    const counts = {
      books: { sources: 2, highlights: 20 },
      articles: { sources: 3, highlights: 5 },
      tweets: { sources: 1, highlights: 1 },
      podcasts: { sources: 0, highlights: 0 },
      supplementals: { sources: 1, highlights: 6 },
    };
    expect(totalsForKinds(counts, ["books", "tweets"])).toEqual({
      sources: 3,
      highlights: 21,
    });
  });
});

function jsonResponse(body: unknown, init: ResponseInit = {}) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
    ...init,
  });
}

describe("createReadwiseClient", () => {
  it("validates a token: 204 is valid, 401 is not, an outage throws", async () => {
    const ok = createReadwiseClient(
      "t",
      async () => new Response(null, { status: 204 }),
    );
    await expect(ok.validateToken()).resolves.toBe(true);
    const bad = createReadwiseClient(
      "t",
      async () => new Response(null, { status: 401 }),
    );
    await expect(bad.validateToken()).resolves.toBe(false);
    const down = createReadwiseClient(
      "t",
      async () => new Response(null, { status: 503 }),
    );
    await expect(down.validateToken()).rejects.toBeInstanceOf(
      ReadwiseUnavailableError,
    );
    const offline = createReadwiseClient("t", async () => {
      throw new TypeError("fetch failed");
    });
    await expect(offline.validateToken()).rejects.toBeInstanceOf(
      ReadwiseUnavailableError,
    );
  });

  it("sends the token only in the Authorization header", async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    await createReadwiseClient(
      "secret-token",
      fetchMock as never,
    ).validateToken();
    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).not.toContain("secret-token");
    expect((init.headers as Record<string, string>).Authorization).toBe(
      "Token secret-token",
    );
  });

  it("never puts the token in an error message", async () => {
    const client = createReadwiseClient(
      "secret-token",
      async () => new Response(null, { status: 500 }),
    );
    await expect(
      client.fetchExportPage({ updatedAfter: null, cursor: null }),
    ).rejects.toThrow(
      expect.objectContaining({
        message: expect.not.stringContaining("secret-token"),
      }),
    );
  });

  it("raises a rate-limit error with Readwise's Retry-After", async () => {
    const client = createReadwiseClient(
      "t",
      async () =>
        new Response(null, { status: 429, headers: { "retry-after": "17" } }),
    );
    const error = await client
      .fetchExportPage({ updatedAfter: null, cursor: null })
      .catch((e) => e);
    expect(error).toBeInstanceOf(ReadwiseRateLimitError);
    expect((error as ReadwiseRateLimitError).retryAfterSeconds).toBe(17);
  });

  it("raises an auth error when the token is revoked mid-sync", async () => {
    const client = createReadwiseClient(
      "t",
      async () => new Response(null, { status: 403 }),
    );
    await expect(
      client.fetchExportPage({ updatedAfter: null, cursor: null }),
    ).rejects.toBeInstanceOf(ReadwiseAuthError);
  });

  it("passes updatedAfter and the cursor, and returns the next cursor", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({ nextPageCursor: 42, results: [source()] }),
    );
    const page = await createReadwiseClient(
      "t",
      fetchMock as never,
    ).fetchExportPage({
      updatedAfter: new Date("2026-01-01T00:00:00Z"),
      cursor: "abc",
    });
    const [url] = fetchMock.mock.calls[0] as unknown as [string];
    expect(url).toContain("updatedAfter=2026-01-01T00%3A00%3A00.000Z");
    expect(url).toContain("pageCursor=abc");
    expect(page.nextCursor).toBe("42");
    expect(page.sources).toHaveLength(1);
  });

  it("rejects an unexpected response shape", async () => {
    const client = createReadwiseClient("t", async () =>
      jsonResponse({ nope: true }),
    );
    await expect(
      client.fetchExportPage({ updatedAfter: null, cursor: null }),
    ).rejects.toBeInstanceOf(ReadwiseUnavailableError);
  });

  it("counts sources and highlights per category across pages", async () => {
    const pages = [
      jsonResponse({
        next: "https://readwise.io/api/v2/books/?page_size=1000&page=2",
        results: [
          { category: "books", num_highlights: 10 },
          { category: "articles", num_highlights: 3 },
        ],
      }),
      jsonResponse({
        next: null,
        results: [
          { category: "books", num_highlights: 5 },
          { category: "unknown", num_highlights: 99 },
        ],
      }),
    ];
    const client = createReadwiseClient("t", async () => pages.shift()!);
    const counts = await client.countByCategory();
    expect(counts.books).toEqual({ sources: 2, highlights: 15 });
    expect(counts.articles).toEqual({ sources: 1, highlights: 3 });
    expect(counts.podcasts).toEqual({ sources: 0, highlights: 0 });
  });
});
