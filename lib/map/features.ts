import type { FeatureCollection, Point } from "geojson";

import type {
  InsightType,
  LibraryBook,
  LibraryInsight,
} from "@/lib/library/types";
import { bookColor, type ColorBy } from "@/lib/timeline/items";

/** Literal hex values (design.md): MapLibre paint can't read CSS variables. */
export const TYPE_HEX: Record<InsightType, string> = {
  event: "#B4482E",
  person: "#2F5F8F",
  place: "#4F7A4A",
  concept: "#8A6A1F",
};

/** A pin with no book under Book colouring (`ink-muted`). */
export const NO_BOOK_HEX = "#9A917F";

export type PinProperties = { id: string; title: string; color: string };

export type PinCollection = FeatureCollection<Point, PinProperties>;

/** The pin colour under the chosen scheme. */
export function pinColor(
  insight: LibraryInsight,
  booksById: Record<string, LibraryBook>,
  colorBy: ColorBy,
): string {
  if (colorBy === "type") return TYPE_HEX[insight.type];
  const bookId = insight.bookIds.find((id) => booksById[id]);
  return bookId ? bookColor(bookId) : NO_BOOK_HEX;
}

/** Whether the insight can be drawn on the map. */
export function isLocated(
  insight: LibraryInsight,
): insight is LibraryInsight & {
  location: NonNullable<LibraryInsight["location"]>;
} {
  return insight.location !== null;
}

/** One point feature per located insight; insights without a point are skipped. */
export function toPinFeatures(
  insights: LibraryInsight[],
  booksById: Record<string, LibraryBook>,
  colorBy: ColorBy,
): PinCollection {
  return {
    type: "FeatureCollection",
    features: insights.filter(isLocated).map((insight) => ({
      type: "Feature",
      id: insight.id,
      geometry: {
        type: "Point",
        coordinates: [insight.location.lng, insight.location.lat],
      },
      properties: {
        id: insight.id,
        title: insight.title,
        color: pinColor(insight, booksById, colorBy),
      },
    })),
  };
}

/** Distance (degrees) of the first ring when several insights share a coordinate: a few metres. */
const SPREAD_STEP = 0.00015;

/**
 * Several insights at one coordinate (a city, a battlefield) would sit exactly
 * on top of each other even when fully zoomed in. Nudge them onto a small ring
 * around the shared point, so they separate once zoomed in far enough to read.
 */
export function spreadDuplicates(collection: PinCollection): PinCollection {
  const groups = new Map<string, number[]>();
  collection.features.forEach((feature, index) => {
    const [lng, lat] = feature.geometry.coordinates;
    const key = `${lng},${lat}`;
    groups.set(key, [...(groups.get(key) ?? []), index]);
  });
  const features = collection.features.slice();
  for (const indexes of groups.values()) {
    if (indexes.length < 2) continue;
    const radius = SPREAD_STEP * Math.sqrt(indexes.length);
    indexes.forEach((featureIndex, position) => {
      const feature = collection.features[featureIndex]!;
      const [lng, lat] = feature.geometry.coordinates;
      const angle = (position / indexes.length) * 2 * Math.PI;
      features[featureIndex] = {
        ...feature,
        geometry: {
          type: "Point",
          coordinates: [
            lng + radius * Math.cos(angle),
            lat + radius * Math.sin(angle),
          ],
        },
      };
    });
  }
  return { ...collection, features };
}

/** Whether the drawer shows a mini-map: a point location, and not a person. */
export function showsMiniMap(
  insight: Pick<LibraryInsight, "type" | "location">,
): boolean {
  return insight.type !== "person" && insight.location !== null;
}
