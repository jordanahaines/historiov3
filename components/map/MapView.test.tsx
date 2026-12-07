// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MapView } from "@/components/map/MapView";
import { makeLibrary } from "@/lib/library/fixtures";

// vis-timeline needs a real layout engine; here the Timeline is a stand-in
// that lists the bars it was given, so MapView's own behaviour is tested.
vi.mock("@/components/timeline/Timeline", () => ({
  Timeline: (props: {
    items: { id: string; title: string }[];
    colorBy: string;
    selectedId: string | null;
    rightInset?: number;
    onSelect: (id: string | null) => void;
    onRangeChange?: (r: { startYear: number; endYear: number }) => void;
  }) => (
    <div
      data-testid="timeline"
      data-color={props.colorBy}
      data-inset={props.rightInset}
    >
      <button
        type="button"
        onClick={() =>
          props.onRangeChange?.({ startYear: -3000, endYear: 2000 })
        }
      >
        report range
      </button>
      <button type="button" onClick={() => props.onSelect(null)}>
        blank click
      </button>
      <ul>
        {props.items.map((item) => (
          <li key={item.id}>
            <button type="button" onClick={() => props.onSelect(item.id)}>
              {item.title}
            </button>
          </li>
        ))}
      </ul>
    </div>
  ),
}));

function makeActions() {
  return {
    hideInsight: vi.fn().mockResolvedValue({ ok: true }),
    restoreInsight: vi.fn().mockResolvedValue({ ok: true }),
    getNoteImageUrl: vi
      .fn()
      .mockResolvedValue({ ok: true, url: "https://x/y" }),
  };
}

function setup(search = "", actions = makeActions()) {
  window.history.replaceState(null, "", search ? `/map?${search}` : "/map");
  render(
    <MapView data={makeLibrary()} initialSearch={search} actions={actions} />,
  );
  return actions;
}

const bars = () =>
  within(screen.getByTestId("timeline"))
    .queryAllByRole("listitem")
    .map((li) => li.textContent);

beforeEach(() => window.history.replaceState(null, "", "/map"));
afterEach(cleanup);

describe("MapView", () => {
  it("shows published insights only, with a count", () => {
    setup();
    expect(bars()).toEqual([
      "Assassination of Caesar",
      "Fall of Constantinople",
    ]);
    expect(screen.getByText("2 insights")).toBeTruthy();
  });

  it("only Timeline is live in the view toggle", () => {
    setup();
    const group = screen.getByRole("group", { name: "View" });
    expect(
      (
        within(group).getByRole("button", {
          name: "Timeline",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false);
    for (const name of ["Map", "Split"]) {
      expect(
        (within(group).getByRole("button", { name }) as HTMLButtonElement)
          .disabled,
      ).toBe(true);
    }
  });

  it("hides and shows a type with its toggle, mirrored to the URL", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Event" }));
    expect(bars()).toEqual([]);
    expect(window.location.search).toBe("?off=event");
    fireEvent.click(screen.getByRole("button", { name: "Event" }));
    expect(bars()).toHaveLength(2);
    expect(window.location.search).toBe("");
  });

  it("searches without leaving the page", () => {
    setup();
    fireEvent.change(screen.getByLabelText("Search insights"), {
      target: { value: "caesar" },
    });
    expect(bars()).toEqual(["Assassination of Caesar"]);
    expect(screen.getByText("1 of 2 insights")).toBeTruthy();
    expect(window.location.search).toBe("?q=caesar");
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(bars()).toHaveLength(2);
  });

  it("applies the Library filter builder", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    const dialog = screen.getByRole("dialog", { name: "Filter insights" });
    const [field] = within(dialog).getAllByRole("combobox");
    fireEvent.change(field!, { target: { value: "content" } });
    const text = within(dialog).getByRole("textbox");
    fireEvent.change(text, { target: { value: "stabbed" } });
    expect(bars()).toEqual(["Assassination of Caesar"]);
    expect(screen.getByRole("button", { name: "Filter (1)" })).toBeTruthy();
  });

  it("colours by type or by book; book mode drops the type toggles", () => {
    setup();
    const timeline = screen.getByTestId("timeline");
    expect(timeline.dataset.color).toBe("type");
    fireEvent.click(screen.getByRole("button", { name: "Book" }));
    expect(timeline.dataset.color).toBe("book");
    expect(screen.queryByRole("button", { name: "Event" })).toBeNull();
  });

  it("applies type toggles only in Type mode", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Event" }));
    expect(bars()).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Book" }));
    expect(bars()).toHaveLength(2);
    expect(window.location.search).toBe("?color=book&off=event");
  });

  it("opens the insight drawer from a bar and closes it with Escape", () => {
    setup();
    fireEvent.click(
      screen.getByRole("button", { name: "Fall of Constantinople" }),
    );
    const drawer = screen.getByRole("dialog");
    expect(
      within(drawer).getByRole("heading", { name: "Fall of Constantinople" }),
    ).toBeTruthy();
    expect(window.location.search).toBe("?insight=i-fall");
    expect(screen.getByTestId("timeline").dataset.inset).toBe("400");
    expect(
      within(drawer)
        .getByRole("link", { name: "Open in Library" })
        .getAttribute("href"),
    ).toBe("/library?drawer=i-fall");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(window.location.search).toBe("");
  });

  it("closes the drawer on a blank click and restores one from the URL", () => {
    setup("insight=i-ides");
    expect(
      screen.getByRole("heading", { name: "Assassination of Caesar" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "blank click" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("ignores an insight id that isn't in the library", () => {
    setup("insight=nope");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("hides an insight from the drawer and drops its bar", async () => {
    const actions = setup("insight=i-ides");
    fireEvent.click(screen.getByRole("switch"));
    await waitFor(() =>
      expect(actions.hideInsight).toHaveBeenCalledWith("i-ides"),
    );
    expect(bars()).toEqual(["Fall of Constantinople"]);
    // The open drawer stays, now marked Hidden.
    expect(screen.getByText("Hidden")).toBeTruthy();
  });

  it("shows the visible range in the footer", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "report range" }));
    expect(screen.getByText("Showing 3000 BC to 2000 CE")).toBeTruthy();
  });

  it("says so when there are no insights, or none match", () => {
    window.history.replaceState(null, "", "/map");
    render(
      <MapView
        data={{ books: [], highlights: [], insights: [] }}
        initialSearch=""
        actions={makeActions()}
      />,
    );
    expect(screen.getByText(/No insights yet/)).toBeTruthy();
    cleanup();
    setup("q=zzz");
    expect(screen.getByText("Nothing matches.")).toBeTruthy();
  });
});
