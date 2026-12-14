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
import type { PinCollection } from "@/lib/map/features";
import { makeLibrary } from "@/lib/library/fixtures";
import type { LibraryData } from "@/lib/library/types";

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
    fitItems?: { id: string }[];
    resetKey?: number;
  }) => (
    <div
      data-testid="timeline"
      data-color={props.colorBy}
      data-inset={props.rightInset}
      data-selected={props.selectedId ?? ""}
      data-fit={props.fitItems?.length}
      data-reset={props.resetKey}
    >
      <button
        type="button"
        onClick={() =>
          props.onRangeChange?.({ startYear: 1400, endYear: 1500 })
        }
      >
        report narrow range
      </button>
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

// MapLibre needs WebGL; here the map is a stand-in that lists the pins it was given.
vi.mock("@/components/map/LibraryMap", () => ({
  LibraryMap: (props: {
    pins: PinCollection;
    fitPoints: unknown[];
    selected: { id: string } | null;
    rightInset?: number;
    resetKey?: number;
    onSelect: (id: string | null) => void;
    onBoundsChange?: (b: {
      west: number;
      south: number;
      east: number;
      north: number;
    }) => void;
  }) => (
    <div
      data-testid="map"
      data-selected={props.selected?.id ?? ""}
      data-inset={props.rightInset}
      data-fit={props.fitPoints.length}
      data-reset={props.resetKey}
    >
      <button
        type="button"
        onClick={() =>
          props.onBoundsChange?.({ west: 20, south: 30, east: 50, north: 50 })
        }
      >
        report eastern bounds
      </button>
      <button type="button" onClick={() => props.onSelect(null)}>
        map blank click
      </button>
      <ul>
        {props.pins.features.map((pin) => (
          <li key={pin.properties.id}>
            <button
              type="button"
              onClick={() => props.onSelect(pin.properties.id)}
            >
              {pin.properties.title}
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

function setup(
  search = "",
  actions = makeActions(),
  data: LibraryData = makeLibrary(),
) {
  window.history.replaceState(null, "", search ? `/map?${search}` : "/map");
  render(<MapView data={data} initialSearch={search} actions={actions} />);
  return actions;
}

const pinTitles = () =>
  within(screen.getByTestId("map"))
    .queryAllByRole("listitem")
    .map((li) => li.textContent);

const viewButton = (name: string) =>
  within(screen.getByRole("group", { name: "View" })).getByRole("button", {
    name,
  }) as HTMLButtonElement;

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

  it("opens on the Timeline, with all three views live", () => {
    setup();
    for (const name of ["Map", "Split", "Timeline"]) {
      expect(viewButton(name).disabled).toBe(false);
    }
    expect(viewButton("Timeline").getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByTestId("timeline")).toBeTruthy();
    expect(screen.queryByTestId("map")).toBeNull();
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
        data={{ books: [], highlights: [], insights: [], syncs: [] }}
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

describe("MapView: Map view", () => {
  it("switches to the map, mirrored to the URL, keeping search and filters", () => {
    setup();
    fireEvent.change(screen.getByLabelText("Search insights"), {
      target: { value: "o" },
    });
    fireEvent.click(viewButton("Map"));
    expect(screen.getByTestId("map")).toBeTruthy();
    expect(screen.queryByTestId("timeline")).toBeNull();
    expect(window.location.search).toBe("?view=map&q=o");
    expect(
      screen.getByLabelText<HTMLInputElement>("Search insights").value,
    ).toBe("o");
    fireEvent.click(viewButton("Timeline"));
    expect(window.location.search).toBe("?q=o");
  });

  it("restores the map view from the URL", () => {
    setup("view=map");
    expect(screen.getByTestId("map")).toBeTruthy();
  });

  it("draws a pin for each located insight and counts the rest", () => {
    const data = makeLibrary();
    data.insights[1] = { ...data.insights[1]!, location: null };
    setup("view=map", makeActions(), data);
    expect(pinTitles()).toEqual(["Fall of Constantinople"]);
    expect(
      screen.getByText("1 on the map · 1 without a location"),
    ).toBeTruthy();
    expect(screen.getByTestId("map").dataset.fit).toBe("1");
  });

  it("applies type toggles and search to the pins", () => {
    setup("view=map");
    expect(pinTitles()).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Event" }));
    expect(pinTitles()).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Event" }));
    fireEvent.change(screen.getByLabelText("Search insights"), {
      target: { value: "caesar" },
    });
    expect(pinTitles()).toEqual(["Assassination of Caesar"]);
    expect(screen.getByText("1 of 2 insights")).toBeTruthy();
  });

  it("opens the drawer from a pin, marks it selected, and clears on a blank click", () => {
    setup("view=map");
    fireEvent.click(
      screen.getByRole("button", { name: "Assassination of Caesar" }),
    );
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(window.location.search).toBe("?view=map&insight=i-ides");
    const map = screen.getByTestId("map");
    expect(map.dataset.selected).toBe("i-ides");
    expect(map.dataset.inset).toBe("400");
    fireEvent.click(screen.getByRole("button", { name: "map blank click" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByTestId("map").dataset.selected).toBe("");
  });

  it("removes a hidden insight's pin and selection, keeping the drawer open", async () => {
    const actions = setup("view=map&insight=i-ides");
    fireEvent.click(screen.getByRole("switch"));
    await waitFor(() =>
      expect(actions.hideInsight).toHaveBeenCalledWith("i-ides"),
    );
    expect(pinTitles()).toEqual(["Fall of Constantinople"]);
    expect(screen.getByTestId("map").dataset.selected).toBe("");
    expect(screen.getByText("Hidden")).toBeTruthy();
  });

  it("says so when there is nothing to show", () => {
    setup("view=map&q=zzz");
    expect(screen.getByText("Nothing matches.")).toBeTruthy();
  });
});

describe("MapView: Split view", () => {
  it("shows both views from the same filtered insights", () => {
    setup("view=split&q=caesar");
    expect(pinTitles()).toEqual(["Assassination of Caesar"]);
    expect(bars()).toEqual(["Assassination of Caesar"]);
    expect(
      screen.getByRole("checkbox", { name: /Filter each view/ }),
    ).toBeTruthy();
  });

  it("filters the timeline by the map's area, and counts unlocated insights", () => {
    const data = makeLibrary();
    data.insights.push({
      ...data.insights[0]!,
      id: "i-nowhere",
      title: "Somewhere unknown",
      location: null,
    });
    setup("view=split", makeActions(), data);
    expect(bars()).toHaveLength(3);
    fireEvent.click(
      screen.getByRole("button", { name: "report eastern bounds" }),
    );
    expect(bars()).toEqual(["Fall of Constantinople"]);
    expect(
      screen.getByText(
        /1 of 3 insights · Filtered by map view · 1 without a location hidden/,
      ),
    ).toBeTruthy();
    // The map itself isn't narrowed by its own area.
    expect(pinTitles()).toHaveLength(2);
    // The frame for fitting stays the whole set.
    expect(screen.getByTestId("timeline").dataset.fit).toBe("3");
  });

  it("filters the map by the timeline's range", () => {
    setup("view=split");
    fireEvent.click(
      screen.getByRole("button", { name: "report narrow range" }),
    );
    expect(pinTitles()).toEqual(["Fall of Constantinople"]);
    expect(
      screen.getByText(/1 of 2 insights in view · Filtered by timeline range/),
    ).toBeTruthy();
    expect(bars()).toHaveLength(2);
    // The map's fit set is unaffected by the link.
    expect(screen.getByTestId("map").dataset.fit).toBe("2");
  });

  it("keeps the timeline's range when switching from Timeline to Split", () => {
    setup("");
    fireEvent.click(
      screen.getByRole("button", { name: "report narrow range" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Split" }));
    expect(pinTitles()).toEqual(["Fall of Constantinople"]);
  });

  it("stops cross-filtering when Link is off, and mirrors that in the URL", () => {
    setup("view=split");
    fireEvent.click(
      screen.getByRole("button", { name: "report narrow range" }),
    );
    expect(pinTitles()).toHaveLength(1);
    fireEvent.click(screen.getByRole("checkbox", { name: /Filter each view/ }));
    expect(pinTitles()).toHaveLength(2);
    expect(window.location.search).toBe("?view=split&link=0");
    expect(screen.queryByRole("button", { name: "Reset" })).toBeNull();
  });

  it("never cross-filters outside Split", () => {
    setup("view=map");
    expect(pinTitles()).toHaveLength(2);
    cleanup();
    setup("view=timeline");
    fireEvent.click(
      screen.getByRole("button", { name: "report narrow range" }),
    );
    expect(bars()).toHaveLength(2);
  });

  it("resets: enabled only while narrowed, and re-fits both views", () => {
    setup("view=split");
    const reset = screen.getByRole("button", {
      name: "Reset",
    }) as HTMLButtonElement;
    expect(reset.disabled).toBe(true);
    fireEvent.click(
      screen.getByRole("button", { name: "report narrow range" }),
    );
    expect(reset.disabled).toBe(false);
    fireEvent.click(reset);
    expect(screen.getByTestId("map").dataset.reset).toBe("1");
    expect(screen.getByTestId("timeline").dataset.reset).toBe("1");
  });

  it("shares one selection and keeps it visible when the link filters it out", () => {
    setup("view=split");
    fireEvent.click(
      screen.getByRole("button", { name: "report narrow range" }),
    );
    fireEvent.click(
      within(screen.getByTestId("map")).getByRole("button", {
        name: "Fall of Constantinople",
      }),
    );
    // Clicking the (only) pin selects it in both views.
    expect(screen.getByTestId("map").dataset.selected).toBe("i-fall");
    expect(screen.getByTestId("timeline").dataset.selected).toBe("i-fall");
    // Narrow to a range that excludes it: the open insight stays on both.
    fireEvent.click(screen.getByRole("button", { name: "report range" }));
    fireEvent.click(
      screen.getByRole("button", { name: "report eastern bounds" }),
    );
    expect(screen.getByTestId("map").dataset.selected).toBe("i-fall");
    expect(bars()).toContain("Fall of Constantinople");
  });

  it("keeps filters and the open insight when switching views", () => {
    setup("view=split&insight=i-ides&q=caesar");
    fireEvent.click(viewButton("Timeline"));
    expect(bars()).toEqual(["Assassination of Caesar"]);
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(window.location.search).toBe("?q=caesar&insight=i-ides");
  });
});
