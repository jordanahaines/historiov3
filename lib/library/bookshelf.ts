import type { LibraryBook } from "@/lib/library/types";

export const COVER_WIDTH = 72;
export const COVER_HEIGHT = 108;
export const BOOK_GAP = 4;
/** Below this band width the shelf is a single row. */
export const NARROW_WIDTH = 640;
export const MAX_COVERS = 4;

const SPINE_MIN_WIDTH = 14;
const SPINE_MAX_WIDTH = 26;
const SPINE_MIN_HEIGHT = 88;
const SPINE_MAX_HEIGHT = 122;

export type ShelfItem = {
  book: LibraryBook;
  kind: "spine" | "cover";
  width: number;
  height: number;
  /** True for the book with the most recent insights. */
  featured: boolean;
};

export type Shelf = {
  rows: ShelfItem[][];
  /** Books on the shelf. */
  shown: number;
  /** Active books in the library. */
  total: number;
  /** The book with the most recent insights, if any. */
  featuredId: string | null;
};

/** Deterministic 32-bit hash of a string and a salt (FNV-1a). */
function hash(value: string, salt: string): number {
  let h = 2166136261;
  for (const char of `${salt}:${value}`) {
    h = Math.imul(h ^ char.charCodeAt(0), 16777619) >>> 0;
  }
  return h;
}

/** Spine size from the book id alone, so it never changes between loads. */
export function spineSize(bookId: string): { width: number; height: number } {
  return {
    width:
      SPINE_MIN_WIDTH +
      (hash(bookId, "w") % (SPINE_MAX_WIDTH - SPINE_MIN_WIDTH + 1)),
    height:
      SPINE_MIN_HEIGHT +
      (hash(bookId, "h") % (SPINE_MAX_HEIGHT - SPINE_MIN_HEIGHT + 1)),
  };
}

/** The book whose published insights are the most recent; ties go to the lower id. */
export function featuredBook(books: LibraryBook[]): LibraryBook | null {
  let best: LibraryBook | null = null;
  for (const book of books) {
    // insightCount drops to 0 when the last one is hidden; the timestamp may be stale then.
    if (!book.latestInsightAt || book.insightCount === 0) continue;
    if (
      !best ||
      book.latestInsightAt > best.latestInsightAt! ||
      (book.latestInsightAt === best.latestInsightAt && book.id < best.id)
    ) {
      best = book;
    }
  }
  return best;
}

/** How many books are covers: about 1 per 10 books, at least 1, at most 4. */
export function coverCount(bookCount: number): number {
  if (bookCount === 0) return 0;
  return Math.min(MAX_COVERS, Math.max(1, Math.floor(bookCount / 10)));
}

/** Ids of the face-out books: the featured one first, then real-image books, then the rest, each in id-hash order. */
export function pickCovers(books: LibraryBook[]): Set<string> {
  const featured = featuredBook(books);
  const picks = new Set<string>(featured ? [featured.id] : []);
  const candidates = books
    .filter((book) => book.id !== featured?.id)
    .sort(
      (a, b) =>
        Number(!!b.coverImageUrl) - Number(!!a.coverImageUrl) ||
        hash(a.id, "c") - hash(b.id, "c") ||
        (a.id < b.id ? -1 : 1),
    );
  for (const book of candidates) {
    if (picks.size >= coverCount(books.length)) break;
    picks.add(book.id);
  }
  return picks;
}

/** Newest highlight first; books with none last. */
function byRecency(a: LibraryBook, b: LibraryBook): number {
  if (a.lastHighlightAt !== b.lastHighlightAt) {
    if (!a.lastHighlightAt) return 1;
    if (!b.lastHighlightAt) return -1;
    return a.lastHighlightAt > b.lastHighlightAt ? -1 : 1;
  }
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Lays the library out as a shelf of at most two rows (one under 640px).
 * When every book fits face-out, they are all covers. Otherwise it is a mix of
 * spines and a few covers: the featured book comes first, then the rest by
 * newest highlight, and books that do not fit are left off. A width of 0 (not
 * measured yet) lays out nothing.
 */
export function layoutShelf(books: LibraryBook[], width: number): Shelf {
  const featured = featuredBook(books);
  const empty: Shelf = {
    rows: [],
    shown: 0,
    total: books.length,
    featuredId: featured?.id ?? null,
  };
  if (books.length === 0 || width <= 0) return empty;

  const ordered = [...books].sort(byRecency);
  if (featured) {
    ordered.splice(ordered.indexOf(featured), 1);
    ordered.unshift(featured);
  }

  const allCovers = place(empty, ordered, width, featured, null);
  if (allCovers.shown === books.length) return allCovers;
  return place(empty, ordered, width, featured, pickCovers(books));
}

/** Packs books into rows in order; `covers` null makes every book a cover. */
function place(
  base: Shelf,
  ordered: LibraryBook[],
  width: number,
  featured: LibraryBook | null,
  covers: Set<string> | null,
): Shelf {
  const result: Shelf = { ...base, rows: [] };
  const maxRows = width < NARROW_WIDTH ? 1 : 2;
  let used = 0;
  for (const book of ordered) {
    const isCover = covers === null || covers.has(book.id);
    const size = isCover
      ? { width: COVER_WIDTH, height: COVER_HEIGHT }
      : spineSize(book.id);
    const item: ShelfItem = {
      book,
      kind: isCover ? "cover" : "spine",
      featured: book.id === featured?.id,
      ...size,
    };
    let row = result.rows[result.rows.length - 1];
    const rowWidth = row
      ? row.reduce((sum, i) => sum + i.width + BOOK_GAP, -BOOK_GAP)
      : 0;
    if (!row || rowWidth + BOOK_GAP + item.width > width) {
      if (result.rows.length >= maxRows) break;
      row = [];
      result.rows.push(row);
    }
    row.push(item);
    used += 1;
  }
  result.shown = used;
  return result;
}
