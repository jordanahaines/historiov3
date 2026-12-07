import { describe, expect, it } from "vitest";

import { makeLibrary } from "@/lib/library/fixtures";
import {
  bookColor,
  dateToYear,
  formatVisibleRange,
  formatAxisYear,
  itemColor,
  toTimelineItems,
  yearToDate,
} from "@/lib/timeline/items";

function items() {
  const data = makeLibrary();
  const booksById = Object.fromEntries(data.books.map((b) => [b.id, b]));
  return toTimelineItems(data.insights, booksById);
}

describe("year <-> date", () => {
  it("round-trips whole years across BC and CE", () => {
    for (const year of [-2560, -43, 0, 1, 476, 1453, 2000]) {
      expect(Math.floor(dateToYear(yearToDate(year)) + 1e-6)).toBe(year);
    }
  });

  it("places a fraction inside the year", () => {
    expect(yearToDate(1453.5).getFullYear()).toBe(1453);
    expect(yearToDate(-43).getFullYear()).toBe(-43);
  });
});

describe("formatting", () => {
  it("writes axis years as BC / CE", () => {
    expect(formatAxisYear(0)).toBe("1 CE");
    expect(formatAxisYear(-500)).toBe("500 BC");
    expect(formatAxisYear(1453)).toBe("1453 CE");
  });

  it("describes the visible range", () => {
    expect(formatVisibleRange(-3000, 2000)).toBe("Showing 3000 BC to 2000 CE");
  });
});

describe("toTimelineItems", () => {
  it("makes one bar per insight over its period", () => {
    const list = items();
    expect(list).toHaveLength(3);
    const silk = list.find((i) => i.id === "i-silk")!;
    expect([silk.startYear, silk.endYear]).toEqual([-200, 1401]);
    expect(silk.end.getTime()).toBeGreaterThan(silk.start.getTime());
  });

  it("gives an insight with no end its own precision unit", () => {
    const fall = items().find((i) => i.id === "i-fall")!;
    const days = (fall.end.getTime() - fall.start.getTime()) / 86_400_000;
    expect(days).toBeGreaterThan(0);
    expect(days).toBeLessThan(2);
  });

  it("links the first known book", () => {
    const fall = items().find((i) => i.id === "i-fall")!;
    expect(fall.book?.id).toBe("book-silk");
  });

  it("leaves the book empty when none is in the library", () => {
    const data = makeLibrary();
    const [insight] = toTimelineItems(data.insights.slice(0, 1), {});
    expect(insight!.book).toBeNull();
  });
});

describe("itemColor", () => {
  it("uses the type colour or a stable book colour", () => {
    const fall = items().find((i) => i.id === "i-fall")!;
    expect(itemColor(fall, "type")).toBe("var(--color-type-event)");
    expect(itemColor(fall, "book")).toBe(bookColor("book-silk"));
    expect(bookColor("book-silk")).toBe(bookColor("book-silk"));
  });

  it("falls back to muted for a book-less insight", () => {
    const [insight] = toTimelineItems(makeLibrary().insights.slice(0, 1), {});
    expect(itemColor(insight!, "book")).toBe("var(--color-ink-muted)");
  });
});
