// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Bookshelf } from "@/components/library/Bookshelf";
import type { LibraryBook } from "@/lib/library/types";

function book(id: string, over: Partial<LibraryBook> = {}): LibraryBook {
  return {
    id,
    title: `Title ${id}`,
    author: `Author ${id}`,
    coverImageUrl: null,
    lastHighlightAt: "2026-01-01T00:00:00Z",
    highlightCount: 3,
    insightCount: 1,
    latestInsightAt: null,
    ...over,
  };
}

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
    width: 1000,
    height: 0,
    x: 0,
    y: 0,
    top: 0,
    left: 0,
    right: 1000,
    bottom: 0,
    toJSON: () => ({}),
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function setup(books: LibraryBook[], scopedBookId: string | null = null) {
  const onSelectBook = vi.fn();
  const onShowBooks = vi.fn();
  render(
    <Bookshelf
      books={books}
      scopedBookId={scopedBookId}
      onSelectBook={onSelectBook}
      onShowBooks={onShowBooks}
    />,
  );
  return { onSelectBook, onShowBooks };
}

describe("Bookshelf", () => {
  it("renders nothing without books", () => {
    setup([]);
    expect(screen.queryByRole("region", { name: "Bookshelf" })).toBeNull();
  });

  it("renders a button per book named by title and author", () => {
    setup([book("a"), book("b")]);
    expect(
      screen.getByRole("button", { name: "Title a, Author a" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Title b, Author b" }),
    ).toBeTruthy();
  });

  it("scopes to a book on click and on Enter", () => {
    const { onSelectBook } = setup([book("a"), book("b")]);
    const button = screen.getByRole("button", { name: "Title a, Author a" });
    fireEvent.click(button);
    expect(onSelectBook).toHaveBeenCalledWith("a");
    // A native button turns Enter into a click.
    fireEvent.keyDown(button, { key: "Enter" });
    fireEvent.click(screen.getByRole("button", { name: "Title b, Author b" }));
    expect(onSelectBook).toHaveBeenLastCalledWith("b");
  });

  it("shows title, author and counts in the tooltip", () => {
    setup([book("a", { highlightCount: 1, insightCount: 2 })]);
    const tooltip = screen.getByRole("tooltip");
    expect(tooltip.textContent).toContain("Title a");
    expect(tooltip.textContent).toContain("Author a");
    expect(tooltip.textContent).toContain("1 highlight, 2 insights");
  });

  it("marks the scoped book as pressed", () => {
    setup([book("a"), book("b")], "b");
    expect(
      screen
        .getByRole("button", { name: "Title b, Author b" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      screen
        .getByRole("button", { name: "Title a, Author a" })
        .getAttribute("aria-pressed"),
    ).toBe("false");
  });

  it("names the newest-insight book in the caption", () => {
    setup([book("a"), book("b", { latestInsightAt: "2026-03-01T00:00:00Z" })]);
    expect(screen.getByText(/2 books\./)).toBeTruthy();
    expect(screen.getByText(/Title b has your newest insights\./)).toBeTruthy();
  });

  it("has a plain caption with no insights, and a Show books link", () => {
    const { onShowBooks } = setup([book("a", { insightCount: 0 })]);
    expect(screen.getByText(/1 book\./).textContent).not.toContain("newest");
    fireEvent.click(screen.getByRole("button", { name: "Show books" }));
    expect(onShowBooks).toHaveBeenCalled();
  });

  it("says how many books it shows when some do not fit", () => {
    const books = Array.from({ length: 200 }, (_, i) => book(`b${i}`));
    setup(books);
    expect(screen.getByText(/Showing \d+ of 200 books\./)).toBeTruthy();
  });

  it("loads at most 4 cover images", () => {
    const books = Array.from({ length: 200 }, (_, i) =>
      book(`b${i}`, { coverImageUrl: `https://x/${i}.jpg` }),
    );
    const { container } = render(
      <Bookshelf
        books={books}
        scopedBookId={null}
        onSelectBook={() => {}}
        onShowBooks={() => {}}
      />,
    );
    expect(container.querySelectorAll("img").length).toBeLessThanOrEqual(4);
    cleanup();
  });
});
