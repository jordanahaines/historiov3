import { describe, expect, it } from "vitest";

import { makeLibrary } from "@/lib/library/fixtures";
import { filterByBounds, filterByRange } from "@/lib/map/link-filter";

// Caesar: 43 BC (-43, March 15), Rome. Constantinople: 1453, Istanbul.
const [fall, caesar] = makeLibrary().insights;

describe("filterByRange", () => {
  const both = [fall, caesar];

  it("keeps insights whose period touches the range", () => {
    expect(
      filterByRange(both, { startYear: 1400, endYear: 1500 }, null).map(
        (i) => i.id,
      ),
    ).toEqual(["i-fall"]);
    expect(
      filterByRange(both, { startYear: -100, endYear: 0 }, null).map(
        (i) => i.id,
      ),
    ).toEqual(["i-ides"]);
  });

  it("includes an insight whose period ends exactly where the range starts", () => {
    // 1453 starts 1453.x and ends 1453.x+ (a day); a range starting at its end overlaps.
    expect(
      filterByRange([fall], { startYear: 1453.4, endYear: 1460 }, null),
    ).toHaveLength(1);
  });

  it("returns everything when the range is unknown, and nothing for an empty range elsewhere", () => {
    expect(filterByRange(both, null, null)).toBe(both);
    expect(
      filterByRange(both, { startYear: 3000, endYear: 3001 }, null),
    ).toEqual([]);
  });

  it("keeps the open insight even when out of range", () => {
    expect(
      filterByRange(both, { startYear: 3000, endYear: 3001 }, "i-fall").map(
        (i) => i.id,
      ),
    ).toEqual(["i-fall"]);
  });
});

describe("filterByBounds", () => {
  const europeEast = { west: 20, south: 30, east: 50, north: 50 };

  it("keeps insights located inside the box", () => {
    const result = filterByBounds([fall, caesar], europeEast, null);
    expect(result.insights.map((i) => i.id)).toEqual(["i-fall"]);
    expect(result.unlocated).toBe(0);
  });

  it("drops and counts insights with no location", () => {
    const nowhere = { ...caesar, id: "i-none", location: null };
    const result = filterByBounds([fall, caesar, nowhere], europeEast, null);
    expect(result.insights.map((i) => i.id)).toEqual(["i-fall"]);
    expect(result.unlocated).toBe(1);
  });

  it("filters nothing when the box already holds every located insight", () => {
    const nowhere = { ...caesar, id: "i-none", location: null };
    const list = [fall, nowhere];
    const result = filterByBounds(list, europeEast, null);
    expect(result.insights).toBe(list);
    expect(result.unlocated).toBe(0);
  });

  it("keeps a point on the edge and the open insight", () => {
    const edge = { west: 28.97836, south: 41.00824, east: 40, north: 50 };
    expect(filterByBounds([fall], edge, null).insights).toHaveLength(1);
    expect(
      filterByBounds(
        [caesar],
        { west: 100, south: 0, east: 110, north: 10 },
        "i-ides",
      ).insights,
    ).toHaveLength(1);
  });

  it("returns everything when the box is unknown", () => {
    const list = [fall, caesar];
    expect(filterByBounds(list, null, null).insights).toBe(list);
  });
});
