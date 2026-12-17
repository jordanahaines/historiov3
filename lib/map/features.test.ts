import { describe, expect, it } from "vitest";

import { makeLibrary } from "@/lib/library/fixtures";
import { bookColor } from "@/lib/timeline/items";
import {
  NO_BOOK_HEX,
  showsMiniMap,
  spreadDuplicates,
  TYPE_HEX,
  toPinFeatures,
} from "@/lib/map/features";

const data = makeLibrary();
const booksById = Object.fromEntries(data.books.map((b) => [b.id, b]));
const [fall, caesar, silk] = data.insights;

describe("toPinFeatures", () => {
  it("makes one [lng, lat] point per located insight, coloured by type", () => {
    const { features } = toPinFeatures([fall, caesar], booksById, "type");
    expect(features).toHaveLength(2);
    expect(features[0].geometry.coordinates).toEqual([28.97836, 41.00824]);
    expect(features[0].properties).toEqual({
      id: "i-fall",
      title: "Fall of Constantinople",
      color: TYPE_HEX.event,
    });
  });

  it("skips insights without a location or with none drawable", () => {
    expect(toPinFeatures([silk], booksById, "type").features).toEqual([]);
    expect(toPinFeatures([], booksById, "type").features).toEqual([]);
  });

  it("colours by the first book in Book mode, with a fallback for none", () => {
    const [pin] = toPinFeatures([fall], booksById, "book").features;
    expect(pin.properties.color).toBe(bookColor("book-silk"));
    const orphan = { ...fall, bookIds: ["missing"] };
    expect(
      toPinFeatures([orphan], booksById, "book").features[0].properties.color,
    ).toBe(NO_BOOK_HEX);
  });
});

describe("spreadDuplicates", () => {
  it("leaves distinct points alone", () => {
    const pins = toPinFeatures([fall, caesar], booksById, "type");
    expect(spreadDuplicates(pins)).toEqual(pins);
  });

  it("moves insights sharing a coordinate onto a small ring, keeping them all", () => {
    const twin = { ...fall, id: "i-twin" };
    const pins = toPinFeatures([fall, twin], booksById, "type");
    const spread = spreadDuplicates(pins);
    const [a, b] = spread.features.map((f) => f.geometry.coordinates);
    expect(a).not.toEqual(b);
    expect(Math.abs(a[0] - 28.97836)).toBeLessThan(0.001);
    expect(Math.abs(b[1] - 41.00824)).toBeLessThan(0.001);
    expect(spread.features.map((f) => f.properties.id)).toEqual([
      "i-fall",
      "i-twin",
    ]);
  });
});

describe("showsMiniMap", () => {
  const at = { lng: 1, lat: 2 };
  it("shows for located events, places and concepts", () => {
    for (const type of ["event", "place", "concept"] as const) {
      expect(showsMiniMap({ type, location: at })).toBe(true);
    }
  });
  it("never shows for people", () => {
    expect(showsMiniMap({ type: "person", location: at })).toBe(false);
  });
  it("needs a point location", () => {
    expect(showsMiniMap({ type: "event", location: null })).toBe(false);
  });
});
