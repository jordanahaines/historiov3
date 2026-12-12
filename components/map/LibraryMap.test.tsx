// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { LibraryMap } from "@/components/map/LibraryMap";

// No WebGL in jsdom: the library fails to start.
vi.mock("maplibre-gl", () => ({
  setWorkerUrl: () => {},
  Map: class {
    constructor() {
      throw new Error("no WebGL");
    }
  },
}));

afterEach(cleanup);

describe("LibraryMap", () => {
  it("shows an inline error, not a crash, when the map can't start", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <LibraryMap
        pins={{ type: "FeatureCollection", features: [] }}
        fitPoints={[]}
        selected={null}
        initialCamera={null}
        onSelect={() => {}}
      />,
    );
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Couldn't load the map.",
    );
  });
});
