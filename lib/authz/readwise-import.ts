/**
 * Lands one mapped Readwise source into a user's library: finds or creates its
 * book, then inserts the source's highlights that aren't already there.
 * "Already there" is decided by (1) the Readwise highlight ids already seen
 * (`import_highlight_refs`), then (2) the shared content match against every
 * highlight the user has in that book, whatever source it came from, so a
 * passage that arrived by Scribe email is never stored or researched twice.
 *
 * Safe to retry or re-run: nothing is inserted twice, and the work is
 * serialized per user by the sync workflow (one sync at a time).
 */
import { and, eq, inArray, sql } from "drizzle-orm";

import {
  ensureUserBook,
  findOrCreateBookByAsin,
  getUserBookStatus,
} from "@/lib/authz/books";
import {
  addNoteIfMissing,
  createHighlights,
  listBookHighlightsForMatching,
  type NewHighlightInput,
} from "@/lib/authz/highlights";
import { db } from "@/lib/db";
import { books, importBookRefs, importHighlightRefs } from "@/lib/db/schema";
import { createHighlightMatcher } from "@/lib/ingestion/highlight-match";
import {
  READWISE_SOURCE,
  UNSORTED_EXTERNAL_ID,
  type MappedSource,
} from "@/lib/ingestion/readwise";

export type ReadwiseSourceSummary = {
  /** Highlights seen in this source. */
  found: number;
  /** Highlights inserted (and so sent through the pipeline). */
  new: number;
  /** Highlights already in the library: skipped. */
  alreadyInLibrary: number;
  /** Existing highlights that gained the Readwise note. */
  notesAdded: number;
};

const letters = (value: string | null) =>
  (value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "");

/** An existing non-ASIN book with the same normalized title and author, if any. */
async function findBookByTitleAndAuthor(
  title: string,
  author: string | null,
): Promise<string | null> {
  const normalizedTitle = letters(title);
  if (!normalizedTitle) return null;
  const rows = await db.execute<{ id: string }>(sql`
    select id from v3.books
    where kind = 'book' and asin is null
      and regexp_replace(lower(title), '[^a-z0-9]+', '', 'g') = ${normalizedTitle}
      and coalesce(regexp_replace(lower(author), '[^a-z0-9]+', '', 'g'), '') = ${letters(author)}
    order by created_at, id
    limit 1
  `);
  return Array.from(rows)[0]?.id ?? null;
}

/**
 * The `books` row for a Readwise source: Kindle books share the catalog entry
 * Scribe uses (by ASIN); other books match by normalized title and author;
 * articles, tweets and podcasts are per-user entries (so users never share one
 * entry's metadata); untitled highlights share one per-user "Unsorted" entry.
 */
export async function resolveReadwiseBook(
  userId: string,
  source: MappedSource,
): Promise<{ bookId: string; created: boolean }> {
  if (source.asin) {
    const { book, created } = await findOrCreateBookByAsin({
      asin: source.asin,
      title: source.title,
      author: source.author,
      coverImageUrl: source.coverImageUrl ?? undefined,
    });
    return { bookId: book.id, created };
  }

  const refId = source.unsorted ? UNSORTED_EXTERNAL_ID : source.externalId;
  const [ref] = await db
    .select({ bookId: importBookRefs.bookId })
    .from(importBookRefs)
    .where(
      and(
        eq(importBookRefs.userId, userId),
        eq(importBookRefs.source, READWISE_SOURCE),
        eq(importBookRefs.externalId, refId),
      ),
    )
    .limit(1);
  if (ref) return { bookId: ref.bookId, created: false };

  let bookId =
    source.kind === "book" && !source.unsorted
      ? await findBookByTitleAndAuthor(source.title, source.author)
      : null;
  const created = bookId === null;
  if (!bookId) {
    const [inserted] = await db
      .insert(books)
      .values({
        title: source.title,
        author: source.author,
        kind: source.kind,
        coverImageUrl: source.coverImageUrl,
      })
      .returning({ id: books.id });
    bookId = inserted.id;
  }
  await db
    .insert(importBookRefs)
    .values({
      userId,
      source: READWISE_SOURCE,
      externalId: refId,
      bookId,
    })
    .onConflictDoNothing();
  return { bookId, created };
}

export async function importReadwiseSource(
  userId: string,
  ingestionEventId: string,
  source: MappedSource,
): Promise<ReadwiseSourceSummary> {
  const { bookId } = await resolveReadwiseBook(userId, source);
  // A book the user removed stays removed: a daily sync must not undo that
  // (a Scribe email bringing it back is a deliberate act; a sync is not), and
  // importing it would spend model calls on highlights they can't see.
  if ((await getUserBookStatus(userId, bookId)) === "removed") {
    return {
      found: source.highlights.length,
      new: 0,
      alreadyInLibrary: 0,
      notesAdded: 0,
    };
  }
  // Must exist before any highlight insert (highlights FK to user_books).
  await ensureUserBook(userId, bookId);

  const externalIds = source.highlights.map((h) => h.externalId);
  const knownRefs = await db
    .select({
      externalId: importHighlightRefs.externalId,
      highlightId: importHighlightRefs.highlightId,
    })
    .from(importHighlightRefs)
    .where(
      and(
        eq(importHighlightRefs.userId, userId),
        eq(importHighlightRefs.source, READWISE_SOURCE),
        inArray(importHighlightRefs.externalId, externalIds),
      ),
    );
  const refById = new Map(knownRefs.map((r) => [r.externalId, r.highlightId]));

  const pool = await listBookHighlightsForMatching(userId, bookId);
  const matcher = createHighlightMatcher(
    pool.map((h) => ({ id: h.id, text: h.text })),
  );
  const poolById = new Map(pool.map((h) => [h.id, h]));

  const summary: ReadwiseSourceSummary = {
    found: source.highlights.length,
    new: 0,
    alreadyInLibrary: 0,
    notesAdded: 0,
  };
  const toInsert: NewHighlightInput[] = [];
  /** Readwise ids that matched a highlight in this batch that isn't inserted yet. */
  const matchedToPending = new Map<string, string>();
  const refsToRecord = new Map<string, string>();

  for (const highlight of source.highlights) {
    const existingId =
      refById.get(highlight.externalId) ??
      matcher.find(highlight.text)?.id ??
      null;

    if (existingId) {
      summary.alreadyInLibrary += 1;
      if (existingId.startsWith("pending:")) {
        matchedToPending.set(highlight.externalId, existingId);
        continue;
      }
      if (!refById.has(highlight.externalId)) {
        refsToRecord.set(highlight.externalId, existingId);
      }
      const existing = poolById.get(existingId);
      if (highlight.note && existing && !existing.noteText) {
        const added = await addNoteIfMissing(userId, existingId, {
          text: highlight.note,
          origin: "typed",
        });
        if (added) {
          summary.notesAdded += 1;
          existing.noteText = highlight.note;
        }
      }
      continue;
    }

    const pendingId = `pending:${highlight.externalId}`;
    matcher.add({ id: pendingId, text: highlight.text });
    toInsert.push({
      userId,
      bookId,
      ingestionEventId,
      source: READWISE_SOURCE,
      externalId: highlight.externalId,
      // Readwise's location is a Kindle location, not a page.
      page: null,
      chapter: null,
      highlightedText: highlight.text,
      noteText: highlight.note,
      noteOrigin: highlight.note ? "typed" : null,
      noteImagePath: null,
      annotatedAt: highlight.annotatedAt,
    });
  }

  const inserted = await createHighlights(toInsert);
  const insertedIdByExternal = new Map(
    inserted.map((row) => [row.externalId, row.id]),
  );
  summary.new = inserted.length;
  // An insert skipped by the unique key already exists: not new.
  summary.alreadyInLibrary += toInsert.length - inserted.length;

  for (const [externalId, id] of insertedIdByExternal) {
    refsToRecord.set(externalId, id);
  }
  for (const [externalId, pendingId] of matchedToPending) {
    const realId = insertedIdByExternal.get(pendingId.slice("pending:".length));
    if (realId) refsToRecord.set(externalId, realId);
  }

  if (refsToRecord.size > 0) {
    await db
      .insert(importHighlightRefs)
      .values(
        [...refsToRecord].map(([externalId, highlightId]) => ({
          userId,
          source: READWISE_SOURCE,
          externalId,
          highlightId,
        })),
      )
      .onConflictDoNothing();
  }
  return summary;
}
