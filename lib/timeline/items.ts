import { periodValues } from "@/lib/insights/period";
import type {
  InsightType,
  LibraryBook,
  LibraryInsight,
} from "@/lib/library/types";

export type ColorBy = "type" | "book";

export type TimelineItem = {
  id: string;
  title: string;
  type: InsightType;
  /** Astronomical year (1 BC = 0), fractional for month/day precision. */
  startYear: number;
  endYear: number;
  start: Date;
  end: Date;
  /** The insight's first book (only set when one is linked). */
  book: Pick<LibraryBook, "id" | "title" | "coverImageUrl"> | null;
};

const MS_PER_YEAR = 365.25 * 24 * 60 * 60 * 1000;

/**
 * A fractional astronomical year as a Date (JS Dates support negative years).
 * Local time, like vis-timeline's axis, so a January 1 tick shows that year.
 */
export function yearToDate(year: number): Date {
  const whole = Math.floor(year);
  const date = new Date(0);
  date.setFullYear(whole, 0, 1);
  date.setHours(0, 0, 0, 0);
  return new Date(date.getTime() + (year - whole) * MS_PER_YEAR);
}

/** Inverse of `yearToDate`, to a fractional astronomical year. */
export function dateToYear(date: Date): number {
  const start = new Date(0);
  start.setFullYear(date.getFullYear(), 0, 1);
  start.setHours(0, 0, 0, 0);
  return date.getFullYear() + (date.getTime() - start.getTime()) / MS_PER_YEAR;
}

/**
 * An axis year as the ruler writes it: "500 BC", "1 CE" for year 0, "1453 CE".
 * (The axis counts -500 as "500 BC"; the strict calendar has no year 0.)
 */
export function formatAxisYear(year: number): string {
  const whole = Math.round(year);
  return whole < 0 ? `${-whole} BC` : whole === 0 ? "1 CE" : `${whole} CE`;
}

/** "Showing 3000 BC to 2000 CE". */
export function formatVisibleRange(startYear: number, endYear: number): string {
  return `Showing ${formatAxisYear(startYear)} to ${formatAxisYear(endYear)}`;
}

/**
 * One bar per insight, spanning its period. An insight with no end date spans
 * its own precision unit (a year-precision date is one year wide), so its bar
 * is thin when zoomed out and widens as the user zooms in.
 */
export function toTimelineItems(
  insights: LibraryInsight[],
  booksById: Record<string, LibraryBook>,
): TimelineItem[] {
  return insights.map((insight) => {
    const { start, end } = periodValues(insight.period);
    const book = insight.bookIds
      .map((id) => booksById[id])
      .find((b): b is LibraryBook => b !== undefined);
    return {
      id: insight.id,
      title: insight.title,
      type: insight.type,
      startYear: start,
      endYear: end,
      start: yearToDate(start),
      end: yearToDate(end),
      book: book
        ? { id: book.id, title: book.title, coverImageUrl: book.coverImageUrl }
        : null,
    };
  });
}

// Book colours: distinct from the four type colours and from each other.
const BOOK_COLORS = [
  "#6A4C93",
  "#C17F24",
  "#2A7F7A",
  "#A34A6D",
  "#5B6C2E",
  "#3F5E8C",
  "#8C5A3C",
  "#7A7A2E",
] as const;

/** Deterministic bar colour for a book, from its id. */
export function bookColor(bookId: string): string {
  let hash = 0;
  for (const char of bookId) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return BOOK_COLORS[hash % BOOK_COLORS.length]!;
}

const TYPE_COLORS: Record<InsightType, string> = {
  event: "var(--color-type-event)",
  person: "var(--color-type-person)",
  place: "var(--color-type-place)",
  concept: "var(--color-type-concept)",
};

const NO_BOOK_COLOR = "var(--color-ink-muted)";

/** The bar colour under the chosen scheme. */
export function itemColor(item: TimelineItem, colorBy: ColorBy): string {
  if (colorBy === "type") return TYPE_COLORS[item.type];
  return item.book ? bookColor(item.book.id) : NO_BOOK_COLOR;
}
