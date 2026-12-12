import { describe, expect, it } from "vitest";

import { assignLanes } from "./lanes";

const item = (id: string, startYear: number, endYear: number) => ({
  id,
  title: "Title",
  startYear,
  endYear,
});

describe("assignLanes", () => {
  it("puts non-overlapping items in the same lane", () => {
    const lanes = assignLanes(
      [item("a", 0, 10), item("b", 500, 510)],
      0,
      1000,
      1000,
    );
    expect(lanes.get("a")).toBe(0);
    expect(lanes.get("b")).toBe(0);
  });

  it("moves an item whose predecessor's label would collide to a new lane", () => {
    const lanes = assignLanes(
      [item("a", 0, 10), item("b", 20, 30)],
      0,
      1000,
      1000,
    );
    expect(lanes.get("a")).toBe(0);
    expect(lanes.get("b")).toBe(1);
  });

  it("is independent of input order", () => {
    const a = assignLanes([item("a", 0, 10), item("b", 20, 30)], 0, 1000, 1000);
    const b = assignLanes([item("b", 20, 30), item("a", 0, 10)], 0, 1000, 1000);
    expect(a).toEqual(b);
  });
});
