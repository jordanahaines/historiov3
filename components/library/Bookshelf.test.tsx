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
    kind: "book",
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

function setup(books: LibraryBook[], selectedBookIds: string[] = []) {
  const onSelectBook = vi.fn();
  render(
    <Bookshelf
      books={books}
      selectedBookIds={selectedBookIds}
      onSelectBook={onSelectBook}
    />,
  );
  return { onSelectBook };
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

  it("scopes to a book on click", () => {
    const { onSelectBook } = setup([book("a"), book("b")]);
    const button = screen.getByRole("button", { name: "Title a, Author a" });
    fireEvent.click(button);
    expect(onSelectBook).toHaveBeenCalledWith("a");
    fireEvent.click(screen.getByRole("button", { name: "Title b, Author b" }));
    expect(onSelectBook).toHaveBeenLastCalledWith("b");
  });

  it("shows title, author and counts in a tooltip on hover, outside the shelf", () => {
    setup([book("a", { highlightCount: 1, insightCount: 2 })]);
    expect(screen.queryByRole("tooltip")).toBeNull();
    const button = screen.getByRole("button", { name: "Title a, Author a" });
    fireEvent.mouseEnter(button);
    const tooltip = screen.getByRole("tooltip");
    expect(tooltip.textContent).toContain("Title a");
    expect(tooltip.textContent).toContain("Author a");
    expect(tooltip.textContent).toContain("1 highlight, 2 insights");
    expect(tooltip.parentElement).toBe(document.body);
    fireEvent.mouseLeave(button);
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("marks the selected books as pressed", () => {
    setup([book("a"), book("b")], ["b"]);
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

  it("loads at most 4 cover images", () => {
    const books = Array.from({ length: 200 }, (_, i) =>
      book(`b${i}`, { coverImageUrl: `https://x/${i}.jpg` }),
    );
    const { container } = render(
      <Bookshelf books={books} selectedBookIds={[]} onSelectBook={() => {}} />,
    );
    expect(container.querySelectorAll("img").length).toBeLessThanOrEqual(4);
    cleanup();
  });
});
