// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { MiniMap } from "@/components/map/MiniMap";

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

describe("MiniMap", () => {
  it("is labelled while loading, and renders nothing if the map can't start", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <MiniMap
        location={{ lng: 2.35, lat: 48.85 }}
        color="#B4482E"
        label="Paris"
      />,
    );
    expect(screen.getByRole("group", { name: "Map of Paris" })).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole("group")).toBeNull());
  });
});
