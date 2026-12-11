// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { LibraryMap } from "@/components/map/LibraryMap";

afterEach(cleanup);

describe("LibraryMap", () => {
  it("shows an inline error, not a crash, when the map can't start (no Stadia key or no WebGL)", () => {
    render(
      <LibraryMap
        pins={{ type: "FeatureCollection", features: [] }}
        fitPoints={[]}
        selected={null}
        initialCamera={null}
        onSelect={() => {}}
      />,
    );
    expect(screen.getByRole("alert").textContent).toBe(
      "Couldn't load the map.",
    );
  });
});
