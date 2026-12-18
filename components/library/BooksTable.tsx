import { BookCover } from "@/components/library/BookCover";
import { RelationTile } from "@/components/library/RelationTile";
import { TableHeader } from "@/components/library/TableHeader";
import { formatDate } from "@/lib/library/format-date";
import type { BookKind, LibraryBook } from "@/lib/library/types";

const BOOK_KIND_LABELS: Record<Exclude<BookKind, "book">, string> = {
  article: "Article",
  tweet: "Tweet",
  podcast: "Podcast",
  other: "Other",
};

type BooksTableProps = {
  books: LibraryBook[];
  onShowHighlights: (bookId: string) => void;
  onShowInsights: (bookId: string) => void;
};

export function BooksTable({
  books,
  onShowHighlights,
  onShowInsights,
}: BooksTableProps) {
  return (
    <table className="w-full table-fixed border-collapse">
      <TableHeader
        columns={[
          { key: "book", label: "Book", className: "w-[44%]" },
          { key: "last", label: "Last highlight", className: "w-[18%]" },
          { key: "relations", label: "" },
        ]}
      />
      <tbody>
        {books.map((book) => (
          <tr key={book.id} className="border-border border-b align-middle">
            <td className="py-3 pr-4">
              <div className="flex items-center gap-3">
                <BookCover
                  bookId={book.id}
                  title={book.title}
                  src={book.coverImageUrl}
                />
                <div className="min-w-0">
                  <div className="font-serif text-base">
                    {book.title}
                    {book.kind !== "book" ? (
                      <span
                        data-testid="book-kind"
                        className="text-ink-secondary border-border-strong ml-2 inline-block border px-1.5 align-middle font-sans text-[11px] leading-4"
                      >
                        {BOOK_KIND_LABELS[book.kind]}
                      </span>
                    ) : null}
                  </div>
                  {book.author ? (
                    <div className="text-ink-secondary text-xs">
                      {book.author}
                    </div>
                  ) : null}
                </div>
              </div>
            </td>
            <td className="py-3 pr-4 text-sm">
              {formatDate(book.lastHighlightAt)}
            </td>
            <td className="py-3">
              <div className="flex justify-evenly">
                <RelationTile
                  kind="highlight"
                  count={book.highlightCount}
                  label={`Highlights in ${book.title}`}
                  onSelect={() => onShowHighlights(book.id)}
                />
                <RelationTile
                  kind="insight"
                  count={book.insightCount}
                  label={`Insights from ${book.title}`}
                  onSelect={() => onShowInsights(book.id)}
                />
              </div>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
