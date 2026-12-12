"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";

import { ColorByToggle } from "@/components/map/ColorByToggle";
import { LibraryMap, type SelectedPin } from "@/components/map/LibraryMap";
import { LinkViewsToggle } from "@/components/map/LinkViewsToggle";
import { PanelFooter } from "@/components/map/PanelFooter";
import { SplitDivider } from "@/components/map/SplitDivider";
import { TypeToggles } from "@/components/map/TypeToggles";
import { ViewToggle } from "@/components/map/ViewToggle";
import { FilterPopover } from "@/components/library/filter/FilterPopover";
import { InsightDrawer } from "@/components/library/InsightDrawer";
import type { LibraryActions } from "@/components/library/library-actions";
import { SearchField } from "@/components/library/SearchField";
import { useInsightStatus } from "@/components/library/use-insight-status";
import { Timeline, type VisibleRange } from "@/components/timeline/Timeline";
import { activeCountFor, EMPTY_FILTER } from "@/lib/library/filter-conditions";
import { filterInsights } from "@/lib/library/filter";
import type { InsightType, LibraryData } from "@/lib/library/types";
import {
  isLocated,
  pinColor,
  spreadDuplicates,
  toPinFeatures,
} from "@/lib/map/features";
import { inBounds, type Bounds } from "@/lib/map/geometry";
import { filterByBounds, filterByRange } from "@/lib/map/link-filter";
import { formatVisibleRange, toTimelineItems } from "@/lib/timeline/items";
import {
  parseMapView,
  serializeMapView,
  type MapCamera,
  type MapViewMode,
  type MapViewState,
} from "@/lib/timeline/url-state";

type MapActions = Pick<
  LibraryActions,
  "hideInsight" | "restoreInsight" | "getNoteImageUrl"
>;

type MapViewProps = {
  data: LibraryData;
  /** The URL's query string at load, so a shared link restores the view. */
  initialSearch: string;
  actions: MapActions;
};

const DRAWER_WIDTH = 400;
const NO_TYPES: InsightType[] = [];
const SPLIT_TIMELINE_DEFAULT = 0.4;
const SPLIT_TIMELINE_MIN = 0.2;
const SPLIT_TIMELINE_MAX = 0.8;

/** Parses the URL, dropping ids that aren't in this library (stale or foreign links). */
function restoreView(search: string, data: LibraryData): MapViewState {
  const parsed = parseMapView(search);
  const bookIds = new Set(data.books.map((b) => b.id));
  const conditions = parsed.filter.conditions.flatMap((condition) => {
    if (condition.field !== "book" || !Array.isArray(condition.value)) {
      return [condition];
    }
    const value = condition.value.filter(
      (id) => typeof id === "string" && bookIds.has(id),
    );
    return value.length > 0 ? [{ ...condition, value }] : [];
  });
  return {
    ...parsed,
    filter: { ...parsed.filter, conditions },
    insightId: data.insights.some((i) => i.id === parsed.insightId)
      ? parsed.insightId
      : null,
  };
}

/**
 * Map & Timeline: the Map, Split and Timeline views. The server loads the
 * library once; search, filter, colour, type toggles, the view and the open
 * insight are all state here, so changing them never re-renders on the server.
 * The URL mirrors that state with `history.replaceState`.
 */
export function MapView({
  data: initialData,
  initialSearch,
  actions,
}: MapViewProps) {
  const [data, setData] = useState(initialData);
  const [state, setState] = useState(() =>
    restoreView(initialSearch, initialData),
  );
  const [range, setRange] = useState<VisibleRange | null>(null);
  const [bounds, setBounds] = useState<Bounds | null>(null);
  const [resetKey, setResetKey] = useState(0);
  const [timelineShare, setTimelineShare] = useState(SPLIT_TIMELINE_DEFAULT);
  const splitRef = useRef<HTMLDivElement>(null);
  const { errors, changeStatus } = useInsightStatus(actions, data, setData);

  useEffect(() => {
    const query = serializeMapView(state);
    const url = `${window.location.pathname}${query ? `?${query}` : ""}`;
    if (url !== `${window.location.pathname}${window.location.search}`) {
      window.history.replaceState(window.history.state, "", url);
    }
  }, [state]);

  const { view, link, camera, q, filter, colorBy, hiddenTypes, insightId } =
    state;
  const booksById = useMemo(
    () => Object.fromEntries(data.books.map((book) => [book.id, book])),
    [data.books],
  );
  // The type toggles only show in Type mode, so they only apply there.
  const typesOff = colorBy === "type" ? hiddenTypes : NO_TYPES;
  const visible = useMemo(
    () =>
      filterInsights(
        data.insights,
        q,
        {},
        { showHidden: false, direction: "asc", filter },
      ).filter((insight) => !typesOff.includes(insight.type)),
    [data.insights, q, filter, typesOff],
  );
  const total = useMemo(
    () => data.insights.filter((i) => i.status === "published").length,
    [data.insights],
  );

  const showMap = view !== "timeline";
  const showTimeline = view !== "map";
  const linked = view === "split" && link;

  // Linked, each view shows what the other is looking at.
  const onMap = useMemo(
    () => (linked ? filterByRange(visible, range, insightId) : visible),
    [linked, visible, range, insightId],
  );
  const onTimeline = useMemo(
    () =>
      linked
        ? filterByBounds(visible, bounds, insightId)
        : { insights: visible, unlocated: 0 },
    [linked, visible, bounds, insightId],
  );
  // What the filters leave frames each view, so linking never moves a camera.
  const fitItems = useMemo(
    () => toTimelineItems(visible, booksById),
    [visible, booksById],
  );
  const items = useMemo(
    () => (linked ? toTimelineItems(onTimeline.insights, booksById) : fitItems),
    [linked, onTimeline.insights, booksById, fitItems],
  );
  const pins = useMemo(
    () => spreadDuplicates(toPinFeatures(onMap, booksById, colorBy)),
    [onMap, booksById, colorBy],
  );
  const fitPoints = useMemo(
    () => visible.filter(isLocated).map((insight) => insight.location),
    [visible],
  );
  const unlocatedCount = visible.length - fitPoints.length;
  const narrowed =
    linked &&
    (onMap.length < visible.length ||
      onTimeline.insights.length < visible.length);

  // Read live from data (not filtered), so hiding the open insight keeps its drawer open.
  const drawerInsight =
    data.insights.find((insight) => insight.id === insightId) ?? null;
  const drawerHighlights = useMemo(() => {
    if (!drawerInsight) return [];
    const byId = new Map(data.highlights.map((h) => [h.id, h]));
    return drawerInsight.highlightIds.flatMap((id) => byId.get(id) ?? []);
  }, [drawerInsight, data.highlights]);
  const selectedPin = useMemo<SelectedPin | null>(() => {
    if (
      !drawerInsight ||
      !isLocated(drawerInsight) ||
      drawerInsight.status !== "published"
    ) {
      return null;
    }
    // Sit on the drawn pin, which is nudged when several share a coordinate.
    const drawn = pins.features.find(
      (feature) => feature.properties.id === drawerInsight.id,
    )?.geometry.coordinates;
    const position = drawn
      ? { lng: drawn[0]!, lat: drawn[1]! }
      : drawerInsight.location;
    return {
      id: drawerInsight.id,
      ...position,
      color: pinColor(drawerInsight, booksById, colorBy),
    };
  }, [drawerInsight, pins, booksById, colorBy]);

  useEffect(() => {
    if (!drawerInsight) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const target = event.target;
      if (
        target instanceof Element &&
        target.closest("input, textarea, select, [contenteditable]")
      )
        return;
      setState((current) => ({ ...current, insightId: null }));
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [drawerInsight]);

  const filterCount = activeCountFor("insights", filter);
  const canClear = filterCount > 0 || q !== "";
  const countText =
    visible.length === total
      ? `${total} insights`
      : `${visible.length} of ${total} insights`;
  const rightInset = drawerInsight ? DRAWER_WIDTH : 0;

  function toggleType(type: InsightType) {
    setState((current) => ({
      ...current,
      hiddenTypes: current.hiddenTypes.includes(type)
        ? current.hiddenTypes.filter((t) => t !== type)
        : [...current.hiddenTypes, type],
    }));
  }

  function changeView(next: MapViewMode) {
    if (next === view) return;
    // Forget only what the unmounting view was looking at: a view that stays
    // mounted doesn't report again.
    if (next === "map") setRange(null);
    if (next === "timeline") setBounds(null);
    setState((current) => ({ ...current, view: next }));
  }

  function selectInsight(id: string | null) {
    setState((current) => ({ ...current, insightId: id }));
  }

  function changeCamera(next: MapCamera) {
    setState((current) => ({ ...current, camera: next }));
  }

  const emptyMessage =
    total === 0 ? (
      <>No insights yet. Send a notebook from your Kindle Scribe.</>
    ) : (
      <>Nothing matches.</>
    );
  const timelineRange = range
    ? formatVisibleRange(range.startYear, range.endYear)
    : "";
  // Linked, "in view" counts what the map is looking at after the timeline's range.
  const inMapView = bounds
    ? onMap.filter((i) => i.location && inBounds(i.location, bounds)).length
    : onMap.length;
  const mapStatus = linked
    ? `${inMapView} of ${visible.length} insights in view · Filtered by timeline range`
    : `${fitPoints.length} on the map${
        unlocatedCount > 0 ? ` · ${unlocatedCount} without a location` : ""
      }`;
  const hiddenNote =
    onTimeline.unlocated > 0
      ? ` · ${onTimeline.unlocated} without a location hidden`
      : "";
  const timelineStatus = linked
    ? `${timelineRange} · ${onTimeline.insights.length} of ${visible.length} insights · Filtered by map view${hiddenNote}`
    : timelineRange;

  const mapPanel = showMap ? (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="relative min-h-0 flex-1">
        <LibraryMap
          pins={pins}
          fitPoints={fitPoints}
          selected={selectedPin}
          rightInset={view === "map" ? rightInset : 0}
          initialCamera={camera}
          resetKey={resetKey}
          onSelect={selectInsight}
          onBoundsChange={setBounds}
          onCameraChange={changeCamera}
        />
        {visible.length === 0 ? (
          <p className="text-ink-secondary pointer-events-none absolute inset-x-0 top-24 text-center">
            {emptyMessage}
          </p>
        ) : null}
      </div>
      <PanelFooter
        hint={
          view === "map"
            ? "Scroll or +/− to zoom · drag to pan · click a pin to open it"
            : undefined
        }
      >
        {mapStatus}
      </PanelFooter>
    </div>
  ) : null;

  const timelinePanel = showTimeline ? (
    <div
      className={`flex min-h-0 min-w-0 flex-col ${
        view === "split" ? "" : "flex-1"
      }`}
      style={
        view === "split" ? { width: `${timelineShare * 100}%` } : undefined
      }
    >
      <div className="relative min-h-0 flex-1">
        <Timeline
          items={items}
          fitItems={fitItems}
          colorBy={colorBy}
          selectedId={insightId}
          rightInset={rightInset}
          resetKey={resetKey}
          onSelect={selectInsight}
          onRangeChange={setRange}
        />
        {visible.length === 0 ? (
          <p className="text-ink-secondary pointer-events-none absolute inset-x-0 top-24 text-center">
            {emptyMessage}
          </p>
        ) : null}
      </div>
      <PanelFooter
        hint={
          view === "timeline"
            ? "Ctrl + scroll or +/− to zoom · drag to pan · click a bar to open it"
            : undefined
        }
      >
        {timelineStatus}
      </PanelFooter>
    </div>
  ) : null;

  return (
    <div
      className="flex flex-col"
      style={{ height: "calc(100dvh - var(--nav-h))" }}
    >
      <div className="border-border bg-panel flex h-12 shrink-0 items-center justify-between border-b px-5">
        <div className="flex items-center gap-5">
          <ViewToggle value={view} onChange={changeView} />
          {view === "split" ? (
            <LinkViewsToggle
              linked={link}
              onChange={(next) =>
                setState((current) => ({ ...current, link: next }))
              }
              canReset={narrowed}
              onReset={() => setResetKey((key) => key + 1)}
            />
          ) : null}
        </div>
        <div className="flex items-center gap-5">
          <ColorByToggle
            value={colorBy}
            onChange={(next) =>
              setState((current) => ({ ...current, colorBy: next }))
            }
          />
          {colorBy === "type" ? (
            <TypeToggles hidden={hiddenTypes} onToggle={toggleType} />
          ) : null}
          <span className="text-ink-muted text-[13px] whitespace-nowrap">
            {countText}
          </span>
        </div>
      </div>
      <div className="border-border relative flex h-11 shrink-0 items-center gap-4 border-b px-5">
        <SearchField
          value={q}
          placeholder="Search insights"
          onChange={(value) =>
            setState((current) => ({ ...current, q: value }))
          }
        />
        <FilterPopover
          lens="insights"
          filter={filter}
          activeCount={filterCount}
          books={data.books}
          onChange={(next) =>
            setState((current) => ({ ...current, filter: next }))
          }
        />
        {canClear ? (
          <button
            type="button"
            onClick={() =>
              setState((current) => ({
                ...current,
                q: "",
                filter: EMPTY_FILTER,
              }))
            }
            className="text-link focus-visible:outline-link text-sm underline-offset-2 hover:underline focus-visible:outline-2"
          >
            Clear
          </button>
        ) : null}
      </div>
      <div ref={splitRef} className="flex min-h-0 flex-1">
        {mapPanel}
        {view === "split" ? (
          <SplitDivider
            value={timelineShare}
            min={SPLIT_TIMELINE_MIN}
            max={SPLIT_TIMELINE_MAX}
            containerRef={splitRef}
            onChange={setTimelineShare}
          />
        ) : null}
        {timelinePanel}
      </div>
      {drawerInsight ? (
        <InsightDrawer
          insight={drawerInsight}
          highlights={drawerHighlights}
          books={booksById}
          error={errors[drawerInsight.id]}
          onClose={() => selectInsight(null)}
          onHide={(id) => void changeStatus(id, "hidden")}
          onRestore={(id) => void changeStatus(id, "published")}
          getNoteImageUrl={actions.getNoteImageUrl}
          actions={
            <Link
              href={`/library?drawer=${drawerInsight.id}`}
              className="bg-ink text-paper focus-visible:outline-link inline-flex h-9 items-center px-4 text-sm font-medium hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              Open in Library
            </Link>
          }
        />
      ) : null}
    </div>
  );
}
