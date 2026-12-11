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

export type MapViewState = {
  q: string;
  filter: FilterState;
  colorBy: ColorBy;
  /** Types switched off with the legend toggles. */
  hiddenTypes: InsightType[];
  /** The insight open in the drawer. */
  insightId: string | null;
};

export const DEFAULT_MAP_VIEW: MapViewState = {
  q: "",
  filter: EMPTY_FILTER,
  colorBy: "type",
  hiddenTypes: [],
  insightId: null,
};

/** Restores a view from `?q=&filter=&color=&off=&insight=`. Unknown input is ignored. */
export function parseMapView(search: string): MapViewState {
  const params = new URLSearchParams(search);
  const off = (params.get("off") ?? "")
    .split(",")
    .filter((t): t is InsightType => INSIGHT_TYPES.includes(t as InsightType));
  return {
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
  if (state.q) params.set("q", state.q);
  const filter = serializeFilter("insights", state.filter);
  if (filter) params.set("filter", filter);
  if (state.colorBy === "book") params.set("color", "book");
  if (state.hiddenTypes.length > 0)
    params.set("off", state.hiddenTypes.join(","));
  if (state.insightId) params.set("insight", state.insightId);
  return params.toString();
}
