import { describe, expect, it } from "vitest";

import {
  BOOK_GAP,
  COVER_WIDTH,
  coverCount,
  featuredBook,
  layoutShelf,
  pickCovers,
  spineSize,
} from "@/lib/library/bookshelf";
import type { LibraryBook } from "@/lib/library/types";

function book(id: string, over: Partial<LibraryBook> = {}): LibraryBook {
  return {
    id,
    title: `Book ${id}`,
    author: null,
    kind: "book",
    coverImageUrl: null,
    lastHighlightAt: "2026-01-01T00:00:00Z",
    highlightCount: 1,
    insightCount: 1,
    latestInsightAt: null,
    ...over,
  };
}

function many(count: number, over?: (i: number) => Partial<LibraryBook>) {
  return Array.from({ length: count }, (_, i) =>
    book(`b${String(i).padStart(3, "0")}`, over?.(i)),
  );
}

describe("spineSize", () => {
  it("is deterministic and inside the spec ranges", () => {
    for (let i = 0; i < 200; i++) {
      const size = spineSize(`id-${i}`);
      expect(size).toEqual(spineSize(`id-${i}`));
      expect(size.width).toBeGreaterThanOrEqual(14);
      expect(size.width).toBeLessThanOrEqual(26);
      expect(size.height).toBeGreaterThanOrEqual(88);
      expect(size.height).toBeLessThanOrEqual(122);
    }
  });
});

describe("featuredBook", () => {
  it("is the book with the latest insight; null timestamps never win", () => {
    const books = [
      book("a", { latestInsightAt: "2026-02-01T00:00:00Z" }),
      book("b", { latestInsightAt: "2026-03-01T00:00:00Z" }),
      book("c"),
    ];
    expect(featuredBook(books)?.id).toBe("b");
    expect(featuredBook([book("c")])).toBeNull();
  });

  it("ignores a book whose insights were all hidden", () => {
    expect(
      featuredBook([
        book("a", { latestInsightAt: "2026-03-01T00:00:00Z", insightCount: 0 }),
      ]),
    ).toBeNull();
  });

  it("breaks ties by id", () => {
    const at = "2026-03-01T00:00:00Z";
    expect(
      featuredBook([
        book("z", { latestInsightAt: at }),
        book("m", { latestInsightAt: at }),
      ])?.id,
    ).toBe("m");
  });
});

describe("covers", () => {
  it("caps covers at about 1 per 10 books, between 1 and 4", () => {
    expect(coverCount(0)).toBe(0);
    expect(coverCount(1)).toBe(1);
    expect(coverCount(19)).toBe(1);
    expect(coverCount(20)).toBe(2);
    expect(coverCount(200)).toBe(4);
  });

  it("always includes the newest-insight book and prefers real images", () => {
    const books = many(40, (i) => ({
      coverImageUrl: i === 7 || i === 9 ? `https://x/${i}.jpg` : null,
      latestInsightAt: i === 30 ? "2026-05-01T00:00:00Z" : null,
    }));
    const picks = pickCovers(books);
    expect(picks.size).toBe(4);
    expect(picks.has("b030")).toBe(true);
    expect(picks.has("b007")).toBe(true);
    expect(picks.has("b009")).toBe(true);
  });

  it("is stable across calls and unaffected by input order", () => {
    const books = many(50);
    expect([...pickCovers(books)].sort()).toEqual(
      [...pickCovers([...books].reverse())].sort(),
    );
  });

  it("keeps existing books' look when a book is added", () => {
    const books = many(25);
    const before = layoutShelf(books, 2000).rows.flat();
    const after = layoutShelf([...books, book("new")], 2000).rows.flat();
    for (const item of before) {
      const same = after.find((i) => i.book.id === item.book.id);
      expect(same?.width).toBe(item.width);
      expect(same?.height).toBe(item.height);
    }
  });
});

describe("layoutShelf", () => {
  it("lays out nothing for no books or an unmeasured width", () => {
    expect(layoutShelf([], 1000).rows).toEqual([]);
    expect(layoutShelf(many(3), 0)).toMatchObject({
      rows: [],
      shown: 0,
      total: 3,
    });
  });

  it("puts a single book on one row as a cover", () => {
    const shelf = layoutShelf([book("only")], 800);
    expect(shelf.rows).toHaveLength(1);
    expect(shelf.rows[0][0]).toMatchObject({
      kind: "cover",
      width: COVER_WIDTH,
    });
    expect(shelf.shown).toBe(1);
  });

  it("shows every book as a cover when they all fit", () => {
    const shelf = layoutShelf(many(12), 1200);
    expect(shelf.shown).toBe(12);
    expect(shelf.rows.flat().every((i) => i.kind === "cover")).toBe(true);
  });

  it("mixes spines and covers once the books do not all fit as covers", () => {
    const shelf = layoutShelf(many(60), 1200);
    const kinds = new Set(shelf.rows.flat().map((i) => i.kind));
    expect(kinds).toEqual(new Set(["cover", "spine"]));
  });

  it("makes the newest-insight book a featured cover, first on the shelf", () => {
    const books = many(30, (i) => ({
      latestInsightAt: i === 12 ? "2026-06-01T00:00:00Z" : null,
    }));
    const first = layoutShelf(books, 1200).rows[0][0];
    expect(first.book.id).toBe("b012");
    expect(first.kind).toBe("cover");
    expect(first.featured).toBe(true);
  });

  it("wraps to two rows, and one row under 640px, leaving the overflow off", () => {
    const books = many(200);
    const wide = layoutShelf(books, 900);
    expect(wide.rows).toHaveLength(2);
    expect(wide.shown).toBeLessThan(200);
    expect(wide.total).toBe(200);
    const narrow = layoutShelf(books, 600);
    expect(narrow.rows).toHaveLength(1);
    for (const shelf of [wide, narrow]) {
      for (const row of shelf.rows) {
        const used = row.reduce(
          (sum, i) => sum + i.width + BOOK_GAP,
          -BOOK_GAP,
        );
        expect(used).toBeLessThanOrEqual(shelf === wide ? 900 : 600);
      }
    }
  });

  it("keeps the books with the newest highlights when it must drop some", () => {
    const books = many(200, (i) => ({
      lastHighlightAt: `2026-01-${String(1 + (i % 28)).padStart(2, "0")}T00:00:00Z`,
    }));
    const shown = layoutShelf(books, 700).rows.flat();
    const dropped = books.filter((b) => !shown.some((s) => s.book.id === b.id));
    const oldestShown = shown.map((s) => s.book.lastHighlightAt!).sort()[0];
    for (const b of dropped) {
      expect(b.lastHighlightAt! <= oldestShown).toBe(true);
    }
  });

  it("shows everything when it fits", () => {
    const shelf = layoutShelf(many(12), 1400);
    expect(shelf.shown).toBe(12);
  });

  it("sorts books with no highlights last", () => {
    const books = [
      book("a", { lastHighlightAt: null }),
      book("b", { lastHighlightAt: "2026-02-01T00:00:00Z" }),
    ];
    const ids = layoutShelf(books, 800)
      .rows.flat()
      .map((i) => i.book.id);
    expect(ids).toEqual(["b", "a"]);
  });
});
