"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { BOOK_GAP, layoutShelf, type ShelfItem } from "@/lib/library/bookshelf";
import { coverColor } from "@/lib/library/cover-color";
import type { LibraryBook } from "@/lib/library/types";

type BookshelfProps = {
  books: LibraryBook[];
  /** The book the Library is scoped to; it stands lifted. */
  scopedBookId: string | null;
  onSelectBook: (bookId: string) => void;
  onShowBooks: () => void;
};

const LIFT = "-translate-y-1 shadow-[0_6px_24px_rgba(42,38,32,0.06)]";

function plural(count: number, noun: string) {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

function ShelfBook({
  item,
  lifted,
  atRowStart,
  onSelect,
}: {
  item: ShelfItem;
  lifted: boolean;
  /** The first book in a row: its tooltip aligns left so it is not cut off. */
  atRowStart: boolean;
  onSelect: (bookId: string) => void;
}) {
  const { book } = item;
  const label = book.author ? `${book.title}, ${book.author}` : book.title;
  const stats = `${plural(book.highlightCount, "highlight")}, ${plural(book.insightCount, "insight")}`;
  const lift = lifted || item.featured;

  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={lifted}
      onClick={() => onSelect(book.id)}
      style={{ width: item.width, height: item.height }}
      className={`group focus-visible:outline-link relative shrink-0 rounded-none transition-transform duration-150 hover:-translate-y-1 focus-visible:outline-2 focus-visible:outline-offset-2 ${lift ? LIFT : ""}`}
    >
      {item.kind === "cover" ? (
        <Cover item={item} />
      ) : (
        <span
          aria-hidden="true"
          className="block h-full w-full rounded-none"
          style={{ backgroundColor: coverColor(book.id) }}
        >
          <span
            className="block h-1 w-full bg-white/40"
            style={{ marginTop: 8 }}
          />
        </span>
      )}
      <span
        role="tooltip"
        className={`bg-ink text-paper pointer-events-none invisible absolute top-full z-30 mt-2 w-max max-w-56 px-2 py-1 text-left text-xs ${atRowStart ? "left-0" : "left-1/2 -translate-x-1/2"} group-hover:visible group-focus-visible:visible`}
      >
        <span className="block font-semibold">{book.title}</span>
        {book.author ? <span className="block">{book.author}</span> : null}
        <span className="block opacity-80">{stats}</span>
      </span>
    </button>
  );
}

function Cover({ item }: { item: ShelfItem }) {
  const { book } = item;
  if (book.coverImageUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- catalog URLs come from arbitrary hosts
      <img
        src={book.coverImageUrl}
        alt=""
        width={item.width}
        height={item.height}
        loading="lazy"
        className="h-full w-full rounded-none object-cover"
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      style={{ backgroundColor: coverColor(book.id) }}
      className="text-ink flex h-full w-full items-center justify-center overflow-hidden rounded-none p-2 text-center font-serif text-[10px] leading-tight"
    >
      {book.title}
    </span>
  );
}

/**
 * A decorative shelf of the user's books: mostly spines, a few face-out
 * covers. Layout is computed by `layoutShelf`; this only measures the width.
 */
export function Bookshelf({
  books,
  scopedBookId,
  onSelectBook,
  onShowBooks,
}: BookshelfProps) {
  const bandRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const band = bandRef.current;
    if (!band) return;
    setWidth(band.getBoundingClientRect().width);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() =>
      setWidth(band.getBoundingClientRect().width),
    );
    observer.observe(band);
    return () => observer.disconnect();
  }, [books.length]);

  const shelf = useMemo(() => layoutShelf(books, width), [books, width]);
  const featured = books.find((book) => book.id === shelf.featuredId) ?? null;

  if (books.length === 0) return null;

  // Until the band is measured nothing is laid out: don't claim books are
  // left off, and hold the band's height so the page doesn't jump.
  const measured = width > 0;
  const count =
    measured && shelf.shown < shelf.total
      ? `Showing ${shelf.shown} of ${shelf.total} books.`
      : `${plural(shelf.total, "book")}.`;
  const newest = featured ? ` ${featured.title} has your newest insights.` : "";

  return (
    <section aria-label="Bookshelf" className="pt-5">
      <div ref={bandRef} style={measured ? undefined : { minHeight: 114 }}>
        {shelf.rows.map((row, index) => (
          <div key={index} className="mt-3 first:mt-0">
            <div
              className="flex items-end"
              style={{ gap: BOOK_GAP, minHeight: 0 }}
            >
              {row.map((item, position) => (
                <ShelfBook
                  key={item.book.id}
                  item={item}
                  lifted={item.book.id === scopedBookId}
                  atRowStart={position === 0}
                  onSelect={onSelectBook}
                />
              ))}
            </div>
            <div className="bg-border-strong h-1.5 w-full" />
          </div>
        ))}
      </div>
      <p className="text-ink-muted mt-2 text-sm">
        {count}
        {newest}{" "}
        <button
          type="button"
          onClick={onShowBooks}
          className="text-link focus-visible:outline-link underline-offset-2 hover:underline focus-visible:outline-2"
        >
          Show books
        </button>
      </p>
    </section>
  );
}
