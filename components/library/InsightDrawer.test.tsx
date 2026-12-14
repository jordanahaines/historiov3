// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { InsightDrawer } from "@/components/library/InsightDrawer";
import { makeLibrary } from "@/lib/library/fixtures";
import type { LibraryInsight } from "@/lib/library/types";

vi.mock("maplibre-gl", () => ({
  setWorkerUrl: () => {},
  Map: class {
    constructor() {
      throw new Error("no WebGL");
    }
  },
}));

afterEach(cleanup);

function renderDrawer(overrides: Partial<LibraryInsight>) {
  const base = makeLibrary().insights[0]!;
  const insight: LibraryInsight = {
    ...base,
    description: "A description.",
    locationName: "Paris",
    ...overrides,
  };
  return render(
    <InsightDrawer
      insight={insight}
      highlights={[]}
      books={{}}
      onClose={() => {}}
      onHide={() => {}}
      onRestore={() => {}}
      getNoteImageUrl={async () => ({ ok: false, error: "n/a" }) as never}
    />,
  );
}

describe("InsightDrawer mini-map", () => {
  it("shows the map for a located event, after the description", () => {
    renderDrawer({ type: "event", location: { lng: 2.35, lat: 48.85 } });
    const map = screen.getByRole("group", { name: "Map of Paris" });
    const description = screen.getByText("A description.");
    expect(
      description.compareDocumentPosition(map) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("shows no map for a person", () => {
    renderDrawer({ type: "person", location: { lng: 2.35, lat: 48.85 } });
    expect(screen.queryByRole("group", { name: /^Map of/ })).toBeNull();
  });

  it("shows no map without a location", () => {
    renderDrawer({ type: "place", location: null });
    expect(screen.queryByRole("group", { name: /^Map of/ })).toBeNull();
  });
});
