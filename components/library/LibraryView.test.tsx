// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LibraryView } from "@/components/library/LibraryView";
import type { LibraryActions } from "@/components/library/library-actions";
import { makeLibrary } from "@/lib/library/fixtures";

function makeActions(over: Partial<LibraryActions> = {}): LibraryActions {
  return {
    hideInsight: vi.fn().mockResolvedValue({ ok: true }),
    restoreInsight: vi.fn().mockResolvedValue({ ok: true }),
    getNoteImageUrl: vi
      .fn()
      .mockResolvedValue({ ok: true, url: "https://signed/x.png" }),
    retryHighlight: vi.fn().mockResolvedValue({
      ok: true,
      status: "pending",
      updatedAt: new Date().toISOString(),
    }),
    getHighlightStatus: vi.fn().mockResolvedValue({
      ok: true,
      status: "pending",
      updatedAt: new Date().toISOString(),
    }),
    refreshLibrary: vi
      .fn()
      .mockResolvedValue({ ok: true, data: makeLibrary() }),
    ...over,
  };
}

function setup(search = "", actions = makeActions(), data = makeLibrary()) {
  window.history.replaceState(
    null,
    "",
    search ? `/library?${search}` : "/library",
  );
  render(<LibraryView data={data} initialSearch={search} actions={actions} />);
  return actions;
}

beforeEach(() => {
  window.history.replaceState(null, "", "/library");
  // jsdom has no layout; give the bookshelf band a width.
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
  vi.unstubAllGlobals();
});

describe("LibraryView", () => {
  it("opens on Insights by default with counts for every section", () => {
    setup();
    expect(
      screen
        .getByRole("button", { name: /Insights/ })
        .getAttribute("aria-current"),
    ).toBe("true");
    expect(screen.getByText("Fall of Constantinople")).toBeTruthy();
    // i-silk is hidden, so only two published insights count and show.
    expect(screen.queryByText("Silk trade")).toBeNull();
  });

  it("filters client-side by search and mirrors it to the URL", () => {
    setup();
    fireEvent.change(screen.getByPlaceholderText("Search insights"), {
      target: { value: "caesar" },
    });
    expect(screen.queryByText("Fall of Constantinople")).toBeNull();
    expect(screen.getByText("Assassination of Caesar")).toBeTruthy();
    expect(window.location.search).toContain("q=caesar");
  });

  it("restores the view from the URL", () => {
    setup("lens=books");
    expect(screen.getByPlaceholderText("Search books")).toBeTruthy();
    expect(screen.getAllByText("SPQR").length).toBeGreaterThan(0);
  });

  it("a book's highlight tile scopes Highlights to that book, and the chip clears it", () => {
    setup("lens=books");
    fireEvent.click(
      screen.getByRole("button", {
        name: /The Silk Roads.*2 highlights|Highlights.*2 highlights/,
      }),
    );
    expect(screen.getByPlaceholderText("Search highlights")).toBeTruthy();
    expect(screen.queryByText(/Ides of March/)).toBeNull();
    expect(window.location.search).toContain("book=book-silk");
    fireEvent.click(screen.getByRole("button", { name: /Remove scope/ }));
    expect(screen.getByText(/Ides of March/)).toBeTruthy();
    expect(window.location.search).not.toContain("book=");
  });

  it("a bookshelf book filters Insights by Book, like the filter popover, with no scope chip", () => {
    setup("lens=books");
    fireEvent.click(screen.getByRole("button", { name: "SPQR, Mary Beard" }));
    expect(screen.getByPlaceholderText("Search insights")).toBeTruthy();
    expect(screen.queryByText("Fall of Constantinople")).toBeNull();
    expect(screen.getByText("Assassination of Caesar")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Remove scope/ })).toBeNull();
    expect(window.location.search).not.toContain("book=");
    expect(window.location.search).toContain("book-rome");
    expect(
      screen
        .getByRole("button", { name: "SPQR, Mary Beard" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it("shows no bookshelf for an empty library", () => {
    setup("", makeActions(), {
      books: [],
      highlights: [],
      insights: [],
      syncs: [],
    });
    expect(screen.queryByRole("region", { name: "Bookshelf" })).toBeNull();
  });

  it("an insight's highlight badge opens Highlights scoped to it", () => {
    setup();
    fireEvent.click(
      screen.getByRole("button", {
        name: "Show highlights for Fall of Constantinople: 1",
      }),
    );
    expect(screen.getByPlaceholderText("Search highlights")).toBeTruthy();
    expect(screen.queryByText(/Ides of March/)).toBeNull();
    expect(screen.getByText(/Constantinople fell/)).toBeTruthy();
    expect(window.location.search).toContain("insight=i-fall");
  });

  it("toggles hidden insights with a switch", () => {
    setup();
    const toggle = screen.getByRole("switch");
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    expect(window.location.search).toContain("hidden=1");
  });

  it("pushes a history entry per section change and restores it on Back", () => {
    setup();
    const start = window.history.length;
    fireEvent.click(screen.getByRole("button", { name: /^Books/ }));
    expect(window.history.length).toBe(start + 1);
    fireEvent.change(screen.getByPlaceholderText("Search books"), {
      target: { value: "spqr" },
    });
    // Typing replaces the entry instead of adding one.
    expect(window.history.length).toBe(start + 1);
    act(() => {
      window.history.replaceState(null, "", "/library");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(screen.getByPlaceholderText("Search insights")).toBeTruthy();
  });

  it("shows the period as mm/dd/yyyy and the highlight badge tooltip", () => {
    setup();
    expect(screen.getByText("05/29/1453")).toBeTruthy();
    const badge = screen.getByRole("button", {
      name: "Show highlights for Fall of Constantinople: 1",
    });
    expect(badge.getAttribute("title")).toBe("1 highlight");
  });

  it("shows an empty state for no matches and for an empty library", () => {
    setup();
    fireEvent.change(screen.getByPlaceholderText("Search insights"), {
      target: { value: "zzzz" },
    });
    expect(screen.getByText("Nothing matches.")).toBeTruthy();
    cleanup();
    setup("", makeActions(), {
      books: [],
      highlights: [],
      insights: [],
      syncs: [],
    });
    expect(screen.getByText(/No books yet/)).toBeTruthy();
  });

  it("hides an insight optimistically and calls the action", async () => {
    const actions = setup();
    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", { name: "Hide Fall of Constantinople" }),
      );
    });
    expect(actions.hideInsight).toHaveBeenCalledWith("i-fall");
    expect(screen.queryByText("Fall of Constantinople")).toBeNull();
  });

  it("rolls a failed hide back and shows the error", async () => {
    setup(
      "",
      makeActions({
        hideInsight: vi
          .fn()
          .mockResolvedValue({ ok: false, error: "Insight not found." }),
      }),
    );
    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", { name: "Hide Fall of Constantinople" }),
      );
    });
    expect(screen.getByText("Fall of Constantinople")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain(
      "Insight not found.",
    );
  });

  it("rolls back when the action rejects", async () => {
    setup(
      "",
      makeActions({
        hideInsight: vi.fn().mockRejectedValue(new Error("network")),
      }),
    );
    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", { name: "Hide Fall of Constantinople" }),
      );
    });
    expect(screen.getByText("Fall of Constantinople")).toBeTruthy();
    expect(screen.getByRole("alert")).toBeTruthy();
  });

  it("shows hidden insights on request and restores one", async () => {
    const actions = setup("hidden=1");
    const restore = screen.getByRole("button", { name: /Restore/ });
    await act(async () => {
      fireEvent.click(restore);
    });
    expect(actions.restoreInsight).toHaveBeenCalled();
  });

  it("requests the note image only when the popover opens", async () => {
    const actions = setup("lens=highlights");
    expect(actions.getNoteImageUrl).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", { name: "Show handwritten note" }),
      );
    });
    expect(actions.getNoteImageUrl).toHaveBeenCalledWith("h-1");
    await waitFor(() =>
      expect(
        screen.getByRole("img", { name: "Handwritten note" }),
      ).toBeTruthy(),
    );
  });

  it("shows an error in the popover when the url can't be loaded", async () => {
    setup(
      "lens=highlights",
      makeActions({
        getNoteImageUrl: vi.fn().mockResolvedValue({ ok: false, error: "x" }),
      }),
    );
    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", { name: "Show handwritten note" }),
      );
    });
    expect(screen.getByText("Couldn't load the note image.")).toBeTruthy();
  });
});

describe("Insight drawer", () => {
  function row(title: string) {
    const el = screen.getByText(title).closest("tr");
    if (!el) throw new Error(`no row for ${title}`);
    return el;
  }
  const dialog = () => screen.queryByRole("dialog", { name: /.+/ });
  const openFall = () => fireEvent.click(row("Fall of Constantinople"));

  it("opens on row click with the full content", () => {
    setup();
    expect(dialog()).toBeNull();
    openFall();
    const d = within(dialog()!);
    expect(
      d.getByRole("heading", { name: "Fall of Constantinople" }),
    ).toBeTruthy();
    expect(d.getByText("event")).toBeTruthy();
    expect(d.getByText("05/29/1453 · Istanbul")).toBeTruthy();
    expect(d.getByText("Also: Conquest of Constantinople")).toBeTruthy();
    expect(
      d.getByText("The Ottoman capture of the Byzantine capital."),
    ).toBeTruthy();
    expect(d.getByText("From your reading")).toBeTruthy();
    expect(
      d.getByText("Constantinople fell to the Ottomans in 1453."),
    ).toBeTruthy();
    expect(d.getByText("check the date")).toBeTruthy();
    expect(
      d.getByRole("button", { name: "Show handwritten note" }),
    ).toBeTruthy();
    expect(d.queryByRole("button", { name: /Show on map/ })).toBeNull();
    expect(window.location.search).toBe("?drawer=i-fall");
    expect(document.activeElement).toBe(dialog());
  });

  it("does not open from the badge, hide or restore buttons", async () => {
    setup("hidden=1");
    fireEvent.click(
      screen.getByRole("button", {
        name: "Show highlights for Assassination of Caesar: 1",
      }),
    );
    expect(dialog()).toBeNull();
    cleanup();
    setup("hidden=1");
    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", { name: "Hide Assassination of Caesar" }),
      );
    });
    expect(dialog()).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /^Restore Silk/ }));
    });
    expect(dialog()).toBeNull();
  });

  it("opens from the keyboard with Enter or Space on a focused row", () => {
    setup();
    const r = row("Fall of Constantinople");
    expect(r.tabIndex).toBe(0);
    fireEvent.keyDown(r, { key: "Enter" });
    expect(dialog()).toBeTruthy();
    cleanup();
    setup();
    fireEvent.keyDown(row("Fall of Constantinople"), { key: " " });
    expect(dialog()).toBeTruthy();
  });

  it("switches to another row without closing", () => {
    setup();
    openFall();
    fireEvent.click(row("Assassination of Caesar"));
    expect(
      within(dialog()!).getByRole("heading", {
        name: "Assassination of Caesar",
      }),
    ).toBeTruthy();
    expect(window.location.search).toBe("?drawer=i-ides");
  });

  it("closes with the close icon, Escape, an outside click and a lens switch", () => {
    setup();
    openFall();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(row("Fall of Constantinople"));
    expect(window.location.search).toBe("");

    openFall();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(row("Fall of Constantinople"));

    openFall();
    fireEvent.pointerDown(dialog()!);
    expect(dialog()).toBeTruthy();
    fireEvent.pointerDown(row("Assassination of Caesar"));
    expect(dialog()).toBeTruthy();
    fireEvent.pointerDown(document.body);
    expect(dialog()).toBeNull();

    openFall();
    fireEvent.click(screen.getByRole("button", { name: /^Books/ }));
    expect(dialog()).toBeNull();
    expect(window.location.search).not.toContain("drawer");
  });

  it("pushes on open, replaces on switch and close, and restores on popstate", () => {
    setup();
    const start = window.history.length;
    openFall();
    expect(window.history.length).toBe(start + 1);
    fireEvent.click(row("Assassination of Caesar"));
    expect(window.history.length).toBe(start + 1);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(window.history.length).toBe(start + 1);

    act(() => {
      window.history.replaceState(null, "", "/library?drawer=i-fall");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(dialog()).toBeTruthy();
    act(() => {
      window.history.replaceState(null, "", "/library");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(dialog()).toBeNull();
  });

  it("opens from the URL, including a hidden insight, and ignores bad ids and other lenses", () => {
    setup("drawer=i-silk");
    const d = within(dialog()!);
    expect(d.getByText("Hidden")).toBeTruthy();
    expect(
      d.getByRole("switch", { name: "Visible" }).getAttribute("aria-checked"),
    ).toBe("false");
    cleanup();
    setup("drawer=nope");
    expect(dialog()).toBeNull();
    cleanup();
    setup("lens=books&drawer=i-fall");
    expect(dialog()).toBeNull();
  });

  it("keeps the drawer through search and Show hidden changes", () => {
    setup("drawer=i-fall");
    fireEvent.change(screen.getByPlaceholderText("Search insights"), {
      target: { value: "fall" },
    });
    fireEvent.click(screen.getByRole("switch", { name: /Show hidden/ }));
    expect(dialog()).toBeTruthy();
    expect(window.location.search).toContain("drawer=i-fall");
    expect(window.location.search).toContain("q=fall");
    expect(window.location.search).toContain("hidden=1");
  });

  it("omits missing area, aliases and description", () => {
    setup("drawer=i-silk");
    const d = within(dialog()!);
    expect(d.queryByText(/Also:/)).toBeNull();
    expect(
      d.getByText("Silk travelled west along the oldest roads."),
    ).toBeTruthy();
    expect(d.queryByText("Istanbul")).toBeNull();
    expect(
      d.queryByRole("button", { name: "Show handwritten note" }),
    ).toBeNull();
  });

  it("lists every highlight in a scrollable area", () => {
    const data = makeLibrary();
    data.insights[0]!.highlightIds = ["h-1", "h-2", "h-3"];
    setup("drawer=i-fall", makeActions(), data);
    const d = within(dialog()!);
    expect(d.getAllByRole("listitem")).toHaveLength(3);
    expect(d.getByText(/Ides of March/)).toBeTruthy();
  });

  it("keeps the drawer open when Escape is pressed in the search field", () => {
    setup("drawer=i-fall");
    const search = screen.getByPlaceholderText("Search insights");
    search.focus();
    fireEvent.keyDown(search, { key: "Escape" });
    expect(dialog()).toBeTruthy();
  });

  it("closes only the note popover on Escape, not the drawer", async () => {
    setup("drawer=i-fall");
    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", { name: "Show handwritten note" }),
      );
    });
    expect(
      screen.getByRole("dialog", { name: "Handwritten note" }),
    ).toBeTruthy();
    fireEvent.keyDown(
      screen.getByRole("button", { name: "Show handwritten note" }),
      {
        key: "Escape",
      },
    );
    expect(
      screen.queryByRole("dialog", { name: "Handwritten note" }),
    ).toBeNull();
    expect(dialog()).toBeTruthy();
  });

  it("lists only highlights in the library", () => {
    const data = makeLibrary();
    data.insights[0]!.highlightIds = ["h-1", "h-gone"];
    setup("drawer=i-fall", makeActions(), data);
    expect(within(dialog()!).getAllByRole("listitem")).toHaveLength(1);
  });

  it("hides from the drawer with the Visible switch, keeping it open and removing the row", async () => {
    const actions = setup("drawer=i-fall");
    const toggle = () =>
      within(dialog()!).getByRole("switch", { name: "Visible" });
    expect(toggle().getAttribute("aria-checked")).toBe("true");
    await act(async () => {
      fireEvent.click(toggle());
    });
    expect(actions.hideInsight).toHaveBeenCalledTimes(1);
    expect(actions.hideInsight).toHaveBeenCalledWith("i-fall");
    expect(within(dialog()!).getByText("Hidden")).toBeTruthy();
    expect(toggle().getAttribute("aria-checked")).toBe("false");
    expect(screen.getAllByText("Fall of Constantinople")).toHaveLength(1);

    await act(async () => {
      fireEvent.click(toggle());
    });
    expect(actions.restoreInsight).toHaveBeenCalledWith("i-fall");
    expect(toggle().getAttribute("aria-checked")).toBe("true");
  });

  it("rolls back a failed hide and shows the error in the drawer", async () => {
    setup(
      "drawer=i-fall",
      makeActions({
        hideInsight: vi.fn().mockResolvedValue({ ok: false, error: "Nope." }),
      }),
    );
    await act(async () => {
      fireEvent.click(
        within(dialog()!).getByRole("switch", { name: "Visible" }),
      );
    });
    const d = within(dialog()!);
    expect(d.getByRole("alert").textContent).toBe("Nope.");
    expect(
      d.getByRole("switch", { name: "Visible" }).getAttribute("aria-checked"),
    ).toBe("true");
  });
});

describe("Highlight drawer", () => {
  const dialog = () => screen.queryByRole("dialog", { name: "Highlight" });
  const rowOf = (text: RegExp) => {
    const el = screen.getByText(text).closest("tr");
    if (!el) throw new Error("no row");
    return el;
  };
  const openFirst = () => fireEvent.click(rowOf(/Constantinople fell/));

  it("opens on row click with the full content", () => {
    setup("lens=highlights");
    expect(dialog()).toBeNull();
    openFirst();
    const d = within(dialog()!);
    expect(
      d.getByText("Constantinople fell to the Ottomans in 1453."),
    ).toBeTruthy();
    expect(d.getByText("Captured 11/09/2026 · Researched")).toBeTruthy();
    expect(d.getByText("Your note")).toBeTruthy();
    expect(d.getByText("check the date")).toBeTruthy();
    expect(
      d.getByRole("button", { name: "Handwritten note · page 12" }),
    ).toBeTruthy();
    expect(d.getAllByText("The Silk Roads").length).toBeGreaterThan(0);
    expect(d.getByText("Peter Frankopan · p. 12")).toBeTruthy();
    expect(d.getByText("Became 1 insight")).toBeTruthy();
    expect(d.getByText("Fall of Constantinople")).toBeTruthy();
    expect(d.getByText("05/29/1453")).toBeTruthy();
    expect(window.location.search).toBe("?lens=highlights&drawer=h-1");
    expect(document.activeElement).toBe(dialog());
  });

  it("does not open from the insight links or the note popover", async () => {
    setup("lens=highlights");
    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", { name: "Show handwritten note" }),
      );
    });
    expect(dialog()).toBeNull();
  });

  it("opens from the keyboard, closes with Escape and returns focus to the row", () => {
    setup("lens=highlights");
    const row = rowOf(/Constantinople fell/);
    fireEvent.keyDown(row, { key: "Enter" });
    expect(dialog()).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(row);
  });

  it("restores from the URL, ignores unknown ids and other lenses", () => {
    setup("lens=highlights&drawer=h-3");
    expect(within(dialog()!).getByText("Became 1 insight")).toBeTruthy();
    cleanup();
    setup("lens=highlights&drawer=nope");
    expect(dialog()).toBeNull();
    cleanup();
    setup("lens=highlights&drawer=i-fall");
    expect(dialog()).toBeNull();
  });

  it("shows no note section and an empty insights state when there is nothing", () => {
    setup("lens=highlights&drawer=h-2");
    const d = within(dialog()!);
    expect(d.queryByText("Your note")).toBeNull();
    expect(d.getByText("No insights yet")).toBeTruthy();
  });

  it("opens an insight's drawer from its row", () => {
    setup("lens=highlights&drawer=h-1");
    fireEvent.click(
      within(dialog()!).getByRole("button", { name: /Fall of Constantinople/ }),
    );
    expect(screen.getByPlaceholderText("Search insights")).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Fall of Constantinople" }),
    ).toBeTruthy();
    expect(window.location.search).toBe("?drawer=i-fall");
  });

  it("Open book scopes Highlights to the book and closes the drawer", () => {
    setup("lens=highlights&drawer=h-1");
    fireEvent.click(
      within(dialog()!).getByRole("button", { name: "Open book" }),
    );
    expect(dialog()).toBeNull();
    expect(window.location.search).toContain("book=book-silk");
    expect(screen.queryByText(/Ides of March/)).toBeNull();
  });

  it("copies the quote", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    setup("lens=highlights&drawer=h-1");
    await act(async () => {
      fireEvent.click(
        within(dialog()!).getByRole("button", { name: "Copy quote" }),
      );
    });
    expect(writeText).toHaveBeenCalledWith(
      "Constantinople fell to the Ottomans in 1453.",
    );
    expect(
      within(dialog()!).getByRole("button", { name: "Copied" }),
    ).toBeTruthy();
  });

  it("closes on a lens switch", () => {
    setup("lens=highlights&drawer=h-1");
    fireEvent.click(screen.getByRole("button", { name: /^Books/ }));
    expect(dialog()).toBeNull();
  });
});

describe("LibraryView filter builder", () => {
  function openFilter() {
    fireEvent.click(screen.getByRole("button", { name: /^Filter/ }));
    return screen.getByRole("dialog");
  }

  function setField(index: number, field: string) {
    fireEvent.change(screen.getAllByLabelText("Field")[index]!, {
      target: { value: field },
    });
  }

  const romeFilter = `filter=${encodeURIComponent(
    JSON.stringify({ c: [["area", "contains", "rome"]] }),
  )}`;

  it("has no Filter control on Books", () => {
    setup("lens=books");
    expect(screen.queryByRole("button", { name: /^Filter/ })).toBeNull();
  });

  it("narrows the table in the browser, with no server call, and mirrors it to the URL", () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const actions = setup();
    openFilter();
    setField(0, "area");
    fireEvent.change(screen.getByLabelText("Area value"), {
      target: { value: "rome" },
    });
    expect(screen.queryByText("Fall of Constantinople")).toBeNull();
    expect(screen.getByText("Assassination of Caesar")).toBeTruthy();
    expect(screen.getByText("1 of 2 insights")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Filter (1)" })).toBeTruthy();
    expect(window.location.search).toContain("filter=");
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(actions.hideInsight).not.toHaveBeenCalled();
  });

  it("converts a BC year to an astronomical year and keeps the era when a row is removed", () => {
    setup();
    openFilter();
    setField(0, "period");
    fireEvent.change(screen.getByLabelText("Period from era"), {
      target: { value: "BC" },
    });
    fireEvent.change(screen.getByLabelText("Period to era"), {
      target: { value: "BC" },
    });
    fireEvent.change(screen.getByLabelText("Period from"), {
      target: { value: "3500" },
    });
    fireEvent.change(screen.getByLabelText("Period to"), {
      target: { value: "3300" },
    });
    expect(decodeURIComponent(window.location.search)).toContain(
      "[-3499,-3299]",
    );
    fireEvent.click(screen.getByRole("button", { name: "+ Add condition" }));
    setField(1, "period");
    fireEvent.change(screen.getAllByLabelText("Period from")[1]!, {
      target: { value: "1300" },
    });
    fireEvent.click(
      screen.getAllByRole("button", { name: "Remove condition" })[0]!,
    );
    // The surviving row is CE 1300, not the removed row's BC.
    expect(
      (screen.getByLabelText("Period from era") as HTMLSelectElement).value,
    ).toBe("CE");
    expect(
      (screen.getByLabelText("Period from") as HTMLInputElement).value,
    ).toBe("1300");
  });

  function pick(box: string, option: string) {
    const input = screen.getByRole("combobox", { name: box });
    fireEvent.focus(input);
    fireEvent.click(screen.getByRole("option", { name: option }));
  }

  it("offers each insight type in an autocomplete multi-select and filters by it", () => {
    setup();
    openFilter();
    const input = screen.getByRole("combobox", { name: "Type search" });
    fireEvent.focus(input);
    for (const name of ["Event", "Person", "Place", "Concept"]) {
      expect(screen.getByRole("option", { name })).toBeTruthy();
    }
    fireEvent.click(screen.getByRole("option", { name: "Person" }));
    // The list stays open for more picks, and the pick shows as a tag.
    expect(screen.getByRole("listbox")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remove Person" })).toBeTruthy();
    expect(screen.getByText("Nothing matches.")).toBeTruthy();
    fireEvent.click(screen.getByRole("option", { name: "Event" }));
    expect(screen.getByText("Fall of Constantinople")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Remove Event" }));
    expect(screen.getByText("Nothing matches.")).toBeTruthy();
  });

  it("narrows the option list as you type and selects with the keyboard", () => {
    setup();
    openFilter();
    const input = screen.getByRole("combobox", { name: "Type search" });
    fireEvent.change(input, { target: { value: "con" } });
    expect(
      within(screen.getByRole("listbox")).getAllByRole("option"),
    ).toHaveLength(1);
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByRole("button", { name: "Remove Concept" })).toBeTruthy();
    // Escape closes the list first and leaves the popover open.
    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("filters insights by content in the title or description", () => {
    setup();
    openFilter();
    setField(0, "content");
    fireEvent.change(screen.getByLabelText("Content value"), {
      target: { value: "caesar" },
    });
    expect(screen.queryByText("Fall of Constantinople")).toBeNull();
    expect(screen.getByText("Assassination of Caesar")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Operator"), {
      target: { value: "notContains" },
    });
    expect(screen.getByText("Fall of Constantinople")).toBeTruthy();
    expect(screen.queryByText("Assassination of Caesar")).toBeNull();
  });

  it("joins conditions with the and/or select, which applies to every row", () => {
    setup();
    openFilter();
    setField(0, "area");
    fireEvent.change(screen.getByLabelText("Area value"), {
      target: { value: "rome" },
    });
    fireEvent.click(screen.getByRole("button", { name: "+ Add condition" }));
    setField(1, "area");
    fireEvent.change(screen.getAllByLabelText("Area value")[1]!, {
      target: { value: "istanbul" },
    });
    expect(screen.getByText("Nothing matches.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Join conditions with"), {
      target: { value: "or" },
    });
    expect(screen.getByText("Fall of Constantinople")).toBeTruthy();
    expect(screen.getByText("Assassination of Caesar")).toBeTruthy();
    expect(decodeURIComponent(window.location.search)).toContain('"j":"or"');
  });

  it("ignores incomplete conditions and removes or clears conditions", () => {
    setup();
    openFilter();
    setField(0, "area");
    expect(screen.getByText("Fall of Constantinople")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Filter" })).toBeTruthy();
    expect(window.location.search).not.toContain("filter=");
    fireEvent.change(screen.getByLabelText("Area value"), {
      target: { value: "rome" },
    });
    expect(screen.queryByText("Fall of Constantinople")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Remove condition" }));
    expect(screen.getByText("Fall of Constantinople")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "+ Add condition" }));
    fireEvent.click(screen.getByRole("button", { name: "Clear all" }));
    expect(screen.queryAllByLabelText("Field")).toHaveLength(0);
  });

  it("restores a filter from the URL and on Back/Forward", () => {
    setup(romeFilter);
    expect(screen.queryByText("Fall of Constantinople")).toBeNull();
    expect(screen.getByRole("button", { name: "Filter (1)" })).toBeTruthy();
    act(() => {
      window.history.replaceState(null, "", "/library");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(screen.getByText("Fall of Constantinople")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Filter" })).toBeTruthy();
  });

  it("ignores a malformed filter in the URL", () => {
    setup("filter=%7Bbroken");
    expect(screen.getByText("Fall of Constantinople")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Filter" })).toBeTruthy();
  });

  it("drops the filter when the section changes", () => {
    setup(romeFilter);
    fireEvent.click(screen.getByRole("button", { name: /^Highlights/ }));
    expect(window.location.search).not.toContain("filter=");
    expect(screen.getByRole("button", { name: "Filter" })).toBeTruthy();
    expect(screen.getByText(/Ides of March/)).toBeTruthy();
  });

  it("clears the filter along with scope from Clear", () => {
    setup(romeFilter);
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.getByText("Fall of Constantinople")).toBeTruthy();
    expect(window.location.search).not.toContain("filter=");
  });

  it("combines with the insight scope chip on Highlights", () => {
    setup("lens=highlights&insight=i-fall");
    openFilter();
    setField(0, "status");
    pick("Status search", "Pending");
    expect(screen.getByText("Nothing matches.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Remove Pending" }));
    pick("Status search", "Researched");
    expect(screen.getByText(/Constantinople fell/)).toBeTruthy();
    expect(screen.queryByText(/Ides of March/)).toBeNull();
    expect(screen.getByText(/In Fall of Constantinople/)).toBeTruthy();
  });

  it("offers only text operators for Linked insights, with no insight picker", () => {
    setup("lens=highlights");
    openFilter();
    setField(0, "insights");
    const options = Array.from(
      (screen.getByLabelText("Operator") as HTMLSelectElement).options,
    ).map((o) => o.textContent);
    expect(options).toEqual(["contains", "is empty", "is not empty"]);
    fireEvent.change(screen.getByLabelText("Linked insights value"), {
      target: { value: "caesar" },
    });
    expect(screen.getByText(/Ides of March/)).toBeTruthy();
    expect(screen.queryByText(/Constantinople fell/)).toBeNull();
  });

  it("closes on Escape and returns focus to the Filter button", () => {
    setup();
    const dialog = openFilter();
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: /^Filter/ }),
    );
  });

  it("closes on an outside click", () => {
    setup();
    openFilter();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("Retrying a highlight", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  /** h-1 failed, h-2 stalled pending, h-3 researched. */
  function stuckLibrary() {
    const data = makeLibrary();
    data.highlights[0] = {
      ...data.highlights[0],
      status: "failed",
      insights: [],
    };
    return data;
  }

  /** The same library once h-1 has been researched. */
  function finishedLibrary() {
    const data = stuckLibrary();
    data.highlights[0] = {
      ...data.highlights[0],
      status: "researched",
      insights: [{ id: "i-fall", title: "Fall of Constantinople" }],
    };
    return data;
  }

  const row = (id: string) =>
    within(document.querySelector<HTMLElement>(`tr[data-drawer-row="${id}"]`)!);
  const retryButton = (id: string) =>
    row(id).queryByRole("button", { name: "Retry" });
  const advance = (ms: number) =>
    act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
  const click = (element: HTMLElement) =>
    act(async () => {
      fireEvent.click(element);
    });
  const at = (status: "pending" | "contextualized" | "researched") =>
    vi.fn().mockResolvedValue({
      ok: true,
      status,
      updatedAt: new Date().toISOString(),
    });

  it("offers Retry only on failed and stalled highlights", () => {
    const data = stuckLibrary();
    data.highlights.push(
      {
        ...data.highlights[1],
        id: "h-fresh",
        updatedAt: new Date().toISOString(),
      },
      { ...data.highlights[1], id: "h-skip", status: "discarded" },
    );
    setup("lens=highlights", makeActions(), data);
    expect(retryButton("h-1")).toBeTruthy();
    expect(retryButton("h-2")).toBeTruthy();
    expect(retryButton("h-3")).toBeNull();
    expect(retryButton("h-fresh")).toBeNull();
    expect(retryButton("h-skip")).toBeNull();
  });

  it("retries once, polls, and refreshes the data when it finishes", async () => {
    vi.useFakeTimers();
    const actions = setup(
      "lens=highlights",
      makeActions({
        getHighlightStatus: at("researched"),
        refreshLibrary: vi
          .fn()
          .mockResolvedValue({ ok: true, data: finishedLibrary() }),
      }),
      stuckLibrary(),
    );
    const button = retryButton("h-1")!;
    button.focus();
    await click(button);
    expect(row("h-1").getByText("Retrying…")).toBeTruthy();
    expect(retryButton("h-1")).toBeNull();
    // The same button, still focused, now inert.
    expect(document.activeElement).toBe(button);
    expect(button.getAttribute("aria-disabled")).toBe("true");
    await click(button);
    // The click retried; it did not also open the drawer.
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(actions.retryHighlight).toHaveBeenCalledTimes(1);
    expect(actions.retryHighlight).toHaveBeenCalledWith("h-1");

    await advance(5_000);
    expect(actions.getHighlightStatus).toHaveBeenCalledWith("h-1");
    expect(actions.refreshLibrary).toHaveBeenCalledTimes(1);
    expect(row("h-1").queryByText("Retrying…")).toBeNull();
    expect(
      row("h-1").getByRole("button", { name: /Fall of Constantinople/ }),
    ).toBeTruthy();
    expect(window.location.search).toBe("?lens=highlights");

    await advance(20_000);
    expect(actions.getHighlightStatus).toHaveBeenCalledTimes(1);
  });

  it("gives up quietly after five minutes", async () => {
    vi.useFakeTimers();
    const actions = setup(
      "lens=highlights",
      makeActions({ getHighlightStatus: at("contextualized") }),
      stuckLibrary(),
    );
    await click(retryButton("h-1")!);
    await advance(5 * 60_000);
    expect(row("h-1").queryByText("Retrying…")).toBeNull();
    expect(retryButton("h-1")).toBeNull();
    expect(
      row("h-1").getByRole("img", { name: /Contextualized/ }),
    ).toBeTruthy();
    expect(actions.refreshLibrary).not.toHaveBeenCalled();
    const calls = vi.mocked(actions.getHighlightStatus).mock.calls.length;
    await advance(20_000);
    expect(actions.getHighlightStatus).toHaveBeenCalledTimes(calls);
  });

  it("shows a refusal inline and offers Retry again", async () => {
    setup(
      "lens=highlights",
      makeActions({
        retryHighlight: vi
          .fn()
          .mockResolvedValue({ ok: false, error: "Couldn't start it." }),
        refreshLibrary: vi
          .fn()
          .mockResolvedValue({ ok: true, data: stuckLibrary() }),
      }),
      stuckLibrary(),
    );
    await click(retryButton("h-1")!);
    expect(row("h-1").getByText("Couldn't start it.")).toBeTruthy();
    expect(retryButton("h-1")).toBeTruthy();
    expect(row("h-1").getByRole("img", { name: /Failed/ })).toBeTruthy();
  });

  it("drops the refusal once a reload shows the highlight moved on", async () => {
    setup(
      "lens=highlights",
      makeActions({
        retryHighlight: vi
          .fn()
          .mockResolvedValue({ ok: false, error: "Not retryable." }),
        refreshLibrary: vi
          .fn()
          .mockResolvedValue({ ok: true, data: finishedLibrary() }),
      }),
      stuckLibrary(),
    );
    await click(retryButton("h-1")!);
    expect(row("h-1").queryByText("Not retryable.")).toBeNull();
    expect(retryButton("h-1")).toBeNull();
  });

  it("recovers when the request throws", async () => {
    setup(
      "lens=highlights",
      makeActions({
        retryHighlight: vi.fn().mockRejectedValue(new Error("offline")),
      }),
      stuckLibrary(),
    );
    await click(retryButton("h-1")!);
    expect(row("h-1").getByText(/Couldn't start the retry/)).toBeTruthy();
    expect(retryButton("h-1")).toBeTruthy();
  });

  it("works from the drawer, which stays open", async () => {
    const actions = setup(
      "lens=highlights&drawer=h-1",
      makeActions(),
      stuckLibrary(),
    );
    const drawer = within(screen.getByRole("dialog"));
    expect(drawer.getByText(/Processing hit an error\./)).toBeTruthy();
    await click(drawer.getByRole("button", { name: "Retry processing" }));
    expect(drawer.getByText("Retrying…")).toBeTruthy();
    expect(actions.retryHighlight).toHaveBeenCalledWith("h-1");
  });

  describe("sync scope", () => {
    it("shows only that sync's highlights, with a removable chip and no navigation", () => {
      setup("lens=highlights&sync=sync-b");
      expect(screen.getByText(/Sync: 12 Nov, 08:30 · SPQR/)).toBeTruthy();
      expect(screen.queryByText(/Constantinople fell/)).toBeNull();

      const before = window.history.length;
      fireEvent.click(
        screen.getByRole("button", { name: /Remove scope Sync:/ }),
      );
      expect(screen.getByText(/Constantinople fell/)).toBeTruthy();
      expect(window.location.search).not.toContain("sync=");
      // Removing a chip narrows the view; it does not navigate away.
      expect(window.location.pathname).toBe("/library");
      expect(window.history.length).toBeGreaterThanOrEqual(before);
    });

    it("scopes insights through lineage and still honours Show hidden", () => {
      setup("sync=sync-a");
      expect(screen.getByText("Fall of Constantinople")).toBeTruthy();
      expect(screen.queryByText("Assassination of Caesar")).toBeNull();
      expect(screen.queryByText("Silk trade")).toBeNull();
      fireEvent.click(screen.getByRole("switch", { name: /Show hidden/ }));
      expect(screen.getByText("Silk trade")).toBeTruthy();
    });

    it("drops an unknown sync id from the view and URL", () => {
      setup("lens=highlights&sync=nope");
      expect(screen.queryByText(/Sync:/)).toBeNull();
      expect(screen.getByText(/Constantinople fell/)).toBeTruthy();
    });

    it("lets search narrow within the sync", () => {
      setup("lens=highlights&sync=sync-a");
      fireEvent.change(screen.getByPlaceholderText("Search highlights"), {
        target: { value: "zzzz" },
      });
      expect(screen.getByText("Nothing matches.")).toBeTruthy();
    });
  });
});
