"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { ColorByToggle } from "@/components/map/ColorByToggle";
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
import { formatVisibleRange, toTimelineItems } from "@/lib/timeline/items";
import {
  parseMapView,
  serializeMapView,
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
 * Map & Timeline, Timeline view. The server loads the library once; search,
 * filter, colour, type toggles and the open insight are all state here, so
 * changing them never re-renders on the server. The URL mirrors that state with
 * `history.replaceState`.
 */
export function MapView({
  data: initialData,
  initialSearch,
  actions,
}: MapViewProps) {
  const [data, setData] = useState(initialData);
  const [view, setView] = useState(() =>
    restoreView(initialSearch, initialData),
  );
  const [range, setRange] = useState<VisibleRange | null>(null);
  const { errors, changeStatus } = useInsightStatus(actions, data, setData);

  useEffect(() => {
    const query = serializeMapView(view);
    const url = `${window.location.pathname}${query ? `?${query}` : ""}`;
    if (url !== `${window.location.pathname}${window.location.search}`) {
      window.history.replaceState(window.history.state, "", url);
    }
  }, [view]);

  const { q, filter, colorBy, hiddenTypes, insightId } = view;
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
  const items = useMemo(
    () => toTimelineItems(visible, booksById),
    [visible, booksById],
  );
  const total = useMemo(
    () => data.insights.filter((i) => i.status === "published").length,
    [data.insights],
  );

  // Read live from data (not filtered), so hiding the open insight keeps its drawer open.
  const drawerInsight =
    data.insights.find((insight) => insight.id === insightId) ?? null;
  const drawerHighlights = useMemo(() => {
    if (!drawerInsight) return [];
    const byId = new Map(data.highlights.map((h) => [h.id, h]));
    return drawerInsight.highlightIds.flatMap((id) => byId.get(id) ?? []);
  }, [drawerInsight, data.highlights]);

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
      setView((current) => ({ ...current, insightId: null }));
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [drawerInsight]);

  const filterCount = activeCountFor("insights", filter);
  const canClear = filterCount > 0 || q !== "";
  const countText =
    items.length === total
      ? `${total} insights`
      : `${items.length} of ${total} insights`;

  function toggleType(type: InsightType) {
    setView((current) => ({
      ...current,
      hiddenTypes: current.hiddenTypes.includes(type)
        ? current.hiddenTypes.filter((t) => t !== type)
        : [...current.hiddenTypes, type],
    }));
  }

  return (
    <div
      className="flex flex-col"
      style={{ height: "calc(100dvh - var(--nav-h))" }}
    >
      <div className="border-border bg-panel flex h-12 shrink-0 items-center justify-between border-b px-5">
        <ViewToggle />
        <div className="flex items-center gap-5">
          <ColorByToggle
            value={colorBy}
            onChange={(next) =>
              setView((current) => ({ ...current, colorBy: next }))
            }
          />
          {colorBy === "type" ? (
            <TypeToggles hidden={hiddenTypes} onToggle={toggleType} />
          ) : null}
          <span className="text-ink-muted text-[13px]">{countText}</span>
        </div>
      </div>
      <div className="border-border relative flex h-11 shrink-0 items-center gap-4 border-b px-5">
        <SearchField
          value={q}
          placeholder="Search insights"
          onChange={(value) => setView((current) => ({ ...current, q: value }))}
        />
        <FilterPopover
          lens="insights"
          filter={filter}
          activeCount={filterCount}
          books={data.books}
          onChange={(next) =>
            setView((current) => ({ ...current, filter: next }))
          }
        />
        {canClear ? (
          <button
            type="button"
            onClick={() =>
              setView((current) => ({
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
      <div className="relative min-h-0 flex-1">
        <Timeline
          items={items}
          colorBy={colorBy}
          selectedId={insightId}
          rightInset={drawerInsight ? DRAWER_WIDTH : 0}
          onSelect={(id) =>
            setView((current) => ({ ...current, insightId: id }))
          }
          onRangeChange={setRange}
        />
        {items.length === 0 ? (
          <p className="text-ink-secondary pointer-events-none absolute inset-x-0 top-24 text-center">
            {total === 0 ? (
              <>No insights yet. Send a notebook from your Kindle Scribe.</>
            ) : (
              <>Nothing matches.</>
            )}
          </p>
        ) : null}
      </div>
      <div className="border-border bg-panel text-ink-secondary flex h-9 shrink-0 items-center justify-between border-t px-5 text-xs">
        <span>
          {range ? formatVisibleRange(range.startYear, range.endYear) : ""}
        </span>
        <span className="text-ink-muted">
          Ctrl + scroll or +/− to zoom · drag to pan · click a bar to open it
        </span>
      </div>
      {drawerInsight ? (
        <InsightDrawer
          insight={drawerInsight}
          highlights={drawerHighlights}
          books={booksById}
          error={errors[drawerInsight.id]}
          onClose={() =>
            setView((current) => ({ ...current, insightId: null }))
          }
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
