import { describe, expect, it } from "vitest";

import {
  DEFAULT_MAP_VIEW,
  parseMapView,
  serializeMapView,
} from "@/lib/timeline/url-state";

describe("map view URL state", () => {
  it("omits defaults", () => {
    expect(serializeMapView(DEFAULT_MAP_VIEW)).toBe("");
    expect(parseMapView("")).toEqual(DEFAULT_MAP_VIEW);
  });

  it("round-trips search, colour, hidden types and the open insight", () => {
    const state = {
      ...DEFAULT_MAP_VIEW,
      q: "rome",
      colorBy: "book" as const,
      hiddenTypes: ["place" as const, "concept" as const],
      insightId: "i-fall",
    };
    expect(parseMapView(serializeMapView(state))).toEqual(state);
  });

  it("ignores unknown types and colour values", () => {
    const parsed = parseMapView("off=event,bogus&color=nope");
    expect(parsed.hiddenTypes).toEqual(["event"]);
    expect(parsed.colorBy).toBe("type");
  });

  it("round-trips a filter", () => {
    const filter = {
      join: "and" as const,
      conditions: [{ field: "type", op: "in", value: ["event"] }],
    };
    const parsed = parseMapView(
      serializeMapView({ ...DEFAULT_MAP_VIEW, filter }),
    );
    expect(parsed.filter.conditions).toHaveLength(1);
  });

  it("round-trips the view, link and map camera", () => {
    const state = {
      ...DEFAULT_MAP_VIEW,
      view: "split" as const,
      link: false,
      camera: { lat: 41.0082, lng: 28.9784, zoom: 4.5 },
    };
    const query = serializeMapView(state);
    expect(query).toContain("view=split");
    expect(query).toContain("link=0");
    expect(parseMapView(query)).toEqual(state);
  });

  it("omits the default view and link, and ignores a bad view or camera", () => {
    expect(serializeMapView({ ...DEFAULT_MAP_VIEW, view: "timeline" })).toBe(
      "",
    );
    const parsed = parseMapView("view=globe&map=abc&link=1");
    expect(parsed.view).toBe("timeline");
    expect(parsed.camera).toBeNull();
    expect(parsed.link).toBe(true);
    expect(parseMapView("map=95,0,3").camera).toBeNull();
    expect(parseMapView("map=10,20").camera).toBeNull();
  });
});
