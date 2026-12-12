import { z } from "zod";

export type LngLat = { lng: number; lat: number };

/** A map box. `west > east` means the box crosses the antimeridian. */
export type Bounds = {
  west: number;
  south: number;
  east: number;
  north: number;
};

const pointSchema = z.object({
  type: z.literal("Point"),
  coordinates: z.tuple([
    z.number().min(-180).max(180),
    z.number().min(-90).max(90),
  ]),
});

/** Digits kept on coordinates sent to the browser: about a metre. */
const COORDINATE_DIGITS = 5;

function round(value: number): number {
  const factor = 10 ** COORDINATE_DIGITS;
  return Math.round(value * factor) / factor;
}

/**
 * Reads an `ST_AsGeoJSON` value (already-parsed object or a JSON string). Only
 * points are drawn; null, malformed, polygon or any other geometry is "no
 * location".
 */
export function parsePointLocation(value: unknown): LngLat | null {
  let raw = value;
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  const parsed = pointSchema.safeParse(raw);
  if (!parsed.success) return null;
  const [lng, lat] = parsed.data.coordinates;
  return { lng: round(lng), lat: round(lat) };
}

/** The smallest box around the points, or null for none. Ignores the antimeridian. */
export function boundsOf(points: LngLat[]): Bounds | null {
  if (points.length === 0) return null;
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  for (const { lng, lat } of points) {
    west = Math.min(west, lng);
    east = Math.max(east, lng);
    south = Math.min(south, lat);
    north = Math.max(north, lat);
  }
  return { west, south, east, north };
}

/** Whether a point is inside the box (edges included), including boxes that cross the antimeridian. */
export function inBounds(point: LngLat, bounds: Bounds): boolean {
  if (point.lat < bounds.south || point.lat > bounds.north) return false;
  return bounds.west <= bounds.east
    ? point.lng >= bounds.west && point.lng <= bounds.east
    : point.lng >= bounds.west || point.lng <= bounds.east;
}

function wrapLng(lng: number): number {
  if (lng >= -180 && lng <= 180) return lng;
  return ((((lng + 180) % 360) + 360) % 360) - 180;
}

/**
 * MapLibre reports longitudes beyond ±180 once the world has been panned
 * around. Brings a box back into range, so it compares with stored points.
 */
export function normalizeBounds(bounds: Bounds): Bounds {
  if (bounds.east - bounds.west >= 360) {
    return { ...bounds, west: -180, east: 180 };
  }
  return { ...bounds, west: wrapLng(bounds.west), east: wrapLng(bounds.east) };
}
