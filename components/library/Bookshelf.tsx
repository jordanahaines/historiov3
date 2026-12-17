"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { BOOK_GAP, layoutShelf, type ShelfItem } from "@/lib/library/bookshelf";
import { coverColor } from "@/lib/library/cover-color";
import type { LibraryBook } from "@/lib/library/types";

type BookshelfProps = {
  books: LibraryBook[];
  /** Books the Library is filtered to; they stand lifted. */
  selectedBookIds: string[];
  onSelectBook: (bookId: string) => void;
};

const TIP_MAX_WIDTH = 224;
const LIFT = "-translate-y-1 shadow-[0_6px_24px_rgba(42,38,32,0.06)]";

function plural(count: number, noun: string) {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

function ShelfBook({
  item,
  lifted,
  onSelect,
}: {
  item: ShelfItem;
  lifted: boolean;
  onSelect: (bookId: string) => void;
}) {
  const { book } = item;
  const label = book.author ? `${book.title}, ${book.author}` : book.title;
  const stats = `${plural(book.highlightCount, "highlight")}, ${plural(book.insightCount, "insight")}`;
  const lift = lifted || item.featured;
  const [tip, setTip] = useState<{ left: number; top: number } | null>(null);

  // The tooltip is portaled with fixed position so no sticky header or
  // stacking context can cover it; it is kept inside the viewport.
  function showTip(target: HTMLElement) {
    const rect = target.getBoundingClientRect();
    const half = TIP_MAX_WIDTH / 2;
    const left = Math.min(
      Math.max(rect.left + rect.width / 2, half + 8),
      window.innerWidth - half - 8,
    );
    setTip({ left, top: rect.bottom + 8 });
  }

  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={lifted}
      onClick={() => onSelect(book.id)}
      onMouseEnter={(event) => showTip(event.currentTarget)}
      onMouseLeave={() => setTip(null)}
      onFocus={(event) => showTip(event.currentTarget)}
      onBlur={() => setTip(null)}
      style={{ width: item.width, height: item.height }}
      className={`focus-visible:outline-link relative shrink-0 rounded-none transition-transform duration-150 hover:-translate-y-1 focus-visible:outline-2 focus-visible:outline-offset-2 ${lift ? LIFT : ""}`}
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
      {tip
        ? createPortal(
            <span
              role="tooltip"
              style={{
                left: tip.left,
                top: tip.top,
                maxWidth: TIP_MAX_WIDTH,
              }}
              className="bg-ink text-paper pointer-events-none fixed z-50 w-max -translate-x-1/2 px-2 py-1 text-left text-xs"
            >
              <span className="block font-semibold">{book.title}</span>
              {book.author ? (
                <span className="block">{book.author}</span>
              ) : null}
              <span className="block opacity-80">{stats}</span>
            </span>,
            document.body,
          )
        : null}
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
  selectedBookIds,
  onSelectBook,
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

  if (books.length === 0) return null;

  // Until the band is measured nothing is laid out: hold the band's height so
  // the page doesn't jump.
  const measured = width > 0;

  return (
    <section aria-label="Bookshelf" className="pt-5">
      <div ref={bandRef} style={measured ? undefined : { minHeight: 114 }}>
        {shelf.rows.map((row, index) => (
          <div key={index} className="mt-3 first:mt-0">
            <div
              className="flex items-end"
              style={{ gap: BOOK_GAP, minHeight: 0 }}
            >
              {row.map((item) => (
                <ShelfBook
                  key={item.book.id}
                  item={item}
                  lifted={selectedBookIds.includes(item.book.id)}
                  onSelect={onSelectBook}
                />
              ))}
            </div>
            <div className="bg-border-strong h-1.5 w-full" />
          </div>
        ))}
      </div>
    </section>
  );
}
