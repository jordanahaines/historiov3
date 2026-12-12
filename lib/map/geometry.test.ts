import { describe, expect, it } from "vitest";

import {
  boundsOf,
  inBounds,
  normalizeBounds,
  parsePointLocation,
} from "@/lib/map/geometry";

describe("parsePointLocation", () => {
  it("reads a point object or string, rounding to 5 digits", () => {
    const point = { type: "Point", coordinates: [28.9783589, 41.0082376] };
    expect(parsePointLocation(point)).toEqual({ lng: 28.97836, lat: 41.00824 });
    expect(parsePointLocation(JSON.stringify(point))).toEqual({
      lng: 28.97836,
      lat: 41.00824,
    });
  });

  it.each([
    null,
    undefined,
    "not json",
    {},
    { type: "Point", coordinates: [200, 0] },
    { type: "Point", coordinates: [0, 95] },
    { type: "Point", coordinates: [1] },
    {
      type: "Polygon",
      coordinates: [
        [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 0],
        ],
      ],
    },
  ])("treats %j as no location", (value) => {
    expect(parsePointLocation(value)).toBeNull();
  });
});

describe("boundsOf", () => {
  it("is null for no points", () => {
    expect(boundsOf([])).toBeNull();
  });

  it("is a zero-size box for one point or identical points", () => {
    const p = { lng: 10, lat: 20 };
    expect(boundsOf([p])).toEqual({ west: 10, south: 20, east: 10, north: 20 });
    expect(boundsOf([p, { ...p }])).toEqual({
      west: 10,
      south: 20,
      east: 10,
      north: 20,
    });
  });

  it("spans all the points", () => {
    expect(
      boundsOf([
        { lng: -10, lat: 5 },
        { lng: 30, lat: -4 },
        { lng: 12, lat: 40 },
      ]),
    ).toEqual({ west: -10, south: -4, east: 30, north: 40 });
  });
});

describe("inBounds", () => {
  const box = { west: -10, south: 0, east: 10, north: 10 };

  it("includes the edges", () => {
    expect(inBounds({ lng: -10, lat: 0 }, box)).toBe(true);
    expect(inBounds({ lng: 10, lat: 10 }, box)).toBe(true);
  });

  it("excludes points outside", () => {
    expect(inBounds({ lng: 11, lat: 5 }, box)).toBe(false);
    expect(inBounds({ lng: 0, lat: -1 }, box)).toBe(false);
  });

  it("handles a box crossing the antimeridian", () => {
    const wrap = { west: 170, south: 0, east: -170, north: 10 };
    expect(inBounds({ lng: 175, lat: 5 }, wrap)).toBe(true);
    expect(inBounds({ lng: -175, lat: 5 }, wrap)).toBe(true);
    expect(inBounds({ lng: 0, lat: 5 }, wrap)).toBe(false);
  });
});

describe("normalizeBounds", () => {
  const lat = { south: -10, north: 10 };

  it("leaves an in-range box alone", () => {
    const box = { west: -20, east: 30, ...lat };
    expect(normalizeBounds(box)).toEqual(box);
  });

  it("wraps a box panned once around the world", () => {
    expect(normalizeBounds({ west: 340, east: 390, ...lat })).toEqual({
      west: -20,
      east: 30,
      ...lat,
    });
  });

  it("marks a box over the date line as crossing it", () => {
    const box = normalizeBounds({ west: 170, east: 200, ...lat });
    expect(inBounds({ lng: -170, lat: 0 }, box)).toBe(true);
    expect(inBounds({ lng: 0, lat: 0 }, box)).toBe(false);
  });

  it("covers everything when the box is a world wide", () => {
    expect(normalizeBounds({ west: -250, east: 270, ...lat })).toEqual({
      west: -180,
      east: 180,
      ...lat,
    });
  });
});
