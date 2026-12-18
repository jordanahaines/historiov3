// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { BooksTable } from "@/components/library/BooksTable";
import { makeLibrary } from "@/lib/library/fixtures";
import type { LibraryBook } from "@/lib/library/types";

afterEach(cleanup);

const base = makeLibrary().books[0];
const show = (books: LibraryBook[]) =>
  render(
    <BooksTable
      books={books}
      onShowHighlights={vi.fn()}
      onShowInsights={vi.fn()}
    />,
  );

describe("BooksTable kind label", () => {
  it("shows nothing for a book", () => {
    show([base]);
    expect(screen.queryByTestId("book-kind")).toBeNull();
  });

  it.each([
    ["article", "Article"],
    ["tweet", "Tweet"],
    ["podcast", "Podcast"],
    ["other", "Other"],
  ] as const)("labels a %s entry", (kind, label) => {
    show([{ ...base, id: kind, title: `A ${kind}`, kind }]);
    expect(screen.getByTestId("book-kind").textContent).toBe(label);
  });

  it("keeps the placeholder cover for an entry with no cover", () => {
    show([{ ...base, kind: "article", coverImageUrl: null }]);
    expect(screen.getByTestId("book-kind")).toBeTruthy();
    expect(screen.queryByRole("img")).toBeNull();
  });
});
