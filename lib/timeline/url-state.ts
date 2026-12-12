import {
  EMPTY_FILTER,
  parseFilter,
  serializeFilter,
  type FilterState,
} from "@/lib/library/filter-conditions";
import type { InsightType } from "@/lib/library/types";
import type { ColorBy } from "@/lib/timeline/items";

export const INSIGHT_TYPES: readonly InsightType[] = [
  "event",
  "person",
  "place",
  "concept",
];

/** Which of the Map | Split | Timeline views is showing. */
export type MapViewMode = "map" | "split" | "timeline";

export const VIEW_MODES: readonly MapViewMode[] = ["map", "split", "timeline"];

/** The map camera kept in the URL so a shared link restores it. */
export type MapCamera = { lat: number; lng: number; zoom: number };

export type MapViewState = {
  view: MapViewMode;
  /** Split view: each view filters the other by what it shows. */
  link: boolean;
  /** The map's own camera; null until the user has moved it. */
  camera: MapCamera | null;
  q: string;
  filter: FilterState;
  colorBy: ColorBy;
  /** Types switched off with the legend toggles. */
  hiddenTypes: InsightType[];
  /** The insight open in the drawer. */
  insightId: string | null;
};

export const DEFAULT_MAP_VIEW: MapViewState = {
  view: "timeline",
  link: true,
  camera: null,
  q: "",
  filter: EMPTY_FILTER,
  colorBy: "type",
  hiddenTypes: [],
  insightId: null,
};

function parseCamera(value: string | null): MapCamera | null {
  if (!value) return null;
  const parts = value.split(",").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  const [lat, lng, zoom] = parts as [number, number, number];
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180 || zoom < 0 || zoom > 24) {
    return null;
  }
  return { lat, lng, zoom };
}

/** Restores a view from `?view=&link=&map=&q=&filter=&color=&off=&insight=`. Unknown input is ignored. */
export function parseMapView(search: string): MapViewState {
  const params = new URLSearchParams(search);
  const off = (params.get("off") ?? "")
    .split(",")
    .filter((t): t is InsightType => INSIGHT_TYPES.includes(t as InsightType));
  const view = params.get("view");
  return {
    view: VIEW_MODES.find((mode) => mode === view) ?? DEFAULT_MAP_VIEW.view,
    link: params.get("link") !== "0",
    camera: parseCamera(params.get("map")),
    q: params.get("q") ?? "",
    filter: parseFilter(params.get("filter"), "insights"),
    colorBy: params.get("color") === "book" ? "book" : "type",
    hiddenTypes: INSIGHT_TYPES.filter((t) => off.includes(t)),
    insightId: params.get("insight") || null,
  };
}

/** The query string (no leading "?"); defaults are omitted. */
export function serializeMapView(state: MapViewState): string {
  const params = new URLSearchParams();
  if (state.view !== DEFAULT_MAP_VIEW.view) params.set("view", state.view);
  if (!state.link) params.set("link", "0");
  if (state.camera) {
    const { lat, lng, zoom } = state.camera;
    params.set("map", `${lat.toFixed(4)},${lng.toFixed(4)},${zoom.toFixed(2)}`);
  }
  if (state.q) params.set("q", state.q);
  const filter = serializeFilter("insights", state.filter);
  if (filter) params.set("filter", filter);
  if (state.colorBy === "book") params.set("color", "book");
  if (state.hiddenTypes.length > 0)
    params.set("off", state.hiddenTypes.join(","));
  if (state.insightId) params.set("insight", state.insightId);
  return params.toString();
}
