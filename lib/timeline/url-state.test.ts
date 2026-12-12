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
});
