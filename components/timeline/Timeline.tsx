"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Timeline as VisTimeline } from "vis-timeline/standalone";
import "vis-timeline/styles/vis-timeline-graph2d.min.css";

import "./Timeline.css";
import { assignLanes } from "@/lib/timeline/lanes";
import {
  dateToYear,
  formatAxisYear,
  itemColor,
  yearToDate,
  type ColorBy,
  type TimelineItem,
} from "@/lib/timeline/items";

export type VisibleRange = { startYear: number; endYear: number };

type TimelineProps = {
  items: TimelineItem[];
  colorBy: ColorBy;
  selectedId: string | null;
  /** Pixels at the right edge covered by a drawer; a selected bar is kept clear of it. */
  rightInset?: number;
  onSelect: (id: string | null) => void;
  /** Called after the user pans or zooms, and once after the first fit. */
  onRangeChange?: (range: VisibleRange) => void;
  /**
   * What "fit all", the panning limits and the first view frame. Defaults to
   * `items`; the split view passes the unfiltered set so that filtering by the
   * map never moves the timeline.
   */
  fitItems?: TimelineItem[];
  /** Changing this re-fits to everything (the split view's Reset). */
  resetKey?: number;
};

type VisItem = {
  id: string;
  start: Date;
  end: Date;
  className: string;
  style: string;
  /** The hover tooltip; vis renders it as HTML, so it is escaped. */
  title: string;
  /** vis requires `content`; the template renders the real markup. */
  content: string;
  label: string;
  /** Fixed row, so bars don't change rows as the view pans. */
  group: number;
  cover: { src: string | null; color: string } | null;
};

const ZOOM_MIN_MS = 1000 * 60 * 60 * 24 * 30;
const ZOOM_MAX_MS = 1000 * 60 * 60 * 24 * 365.25 * 12000;
const FIT_PADDING = 0.04;
// Extra room on the right of the fit so the last bars' labels are readable.
const FIT_LABEL_ROOM = 0.1;
/** Height of one lane: the bar plus the vertical margins around it. */
function laneHeight(colorBy: ColorBy): number {
  return (colorBy === "book" ? 24 : 16) + 8;
}

// A drag shorter than this (px) is a click, not a zoom selection.
const DRAG_MIN_PX = 6;

/** The padded extent of the items: the fit window, and the limit of panning/zooming. */
function itemBounds(list: TimelineItem[]): { start: Date; end: Date } {
  const first = list.length ? Math.min(...list.map((i) => i.startYear)) : -3000;
  const last = list.length ? Math.max(...list.map((i) => i.endYear)) : 2000;
  const span = Math.max(last - first, 10);
  return {
    start: yearToDate(first - span * FIT_PADDING),
    end: yearToDate(last + span * (FIT_PADDING + FIT_LABEL_ROOM)),
  };
}

// vis passes a moment object (typed as Date) to the label functions.
type MomentLike = { year(): number; format(pattern: string): string };

const MINOR_FORMATS: Record<string, string> = {
  month: "MMM",
  week: "w",
  weekday: "ddd D",
  day: "D",
};

function minorLabel(date: Date, scale: string): string {
  const m = date as unknown as MomentLike;
  if (scale === "year") return formatAxisYear(m.year());
  return m.format(MINOR_FORMATS[scale] ?? "HH:mm");
}

function majorLabel(date: Date, scale: string): string {
  return scale === "year"
    ? ""
    : formatAxisYear((date as unknown as MomentLike).year());
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function toVisItem(
  item: TimelineItem,
  colorBy: ColorBy,
  lane: number,
): VisItem {
  const color = itemColor(item, colorBy);
  const tooltip = escapeHtml(
    item.book ? `${item.title} · ${item.book.title}` : item.title,
  );
  return {
    id: item.id,
    start: item.start,
    end: item.end,
    className: colorBy === "book" ? "tl-bar tl-book" : "tl-bar",
    style: `background-color: ${color}`,
    title: tooltip,
    content: item.title,
    label: item.title,
    group: lane,
    cover:
      colorBy === "book" && item.book
        ? { src: item.book.coverImageUrl, color }
        : null,
  };
}

/** Builds a bar's label (and, in book mode, its cover) without HTML strings, so titles can't inject markup. */
function renderContent(data?: VisItem): HTMLElement {
  const wrap = document.createElement("span");
  if (!data) return wrap;
  if (data.cover) {
    const cover = document.createElement(data.cover.src ? "img" : "span");
    cover.className = "tl-cover";
    if (cover instanceof HTMLImageElement && data.cover.src) {
      cover.src = data.cover.src;
      cover.alt = "";
    } else {
      cover.style.backgroundColor = "var(--color-wash)";
    }
    wrap.appendChild(cover);
  }
  const label = document.createElement("span");
  label.className = "tl-label";
  label.textContent = data.label;
  wrap.appendChild(label);
  return wrap;
}

/**
 * A thin wrapper around vis-timeline: one bar per item, spanning its period,
 * coloured by type or by book. It owns no data; the parent passes items and the
 * selected id and hears about selection and the visible range. Reusable for
 * saved timelines, Boards and embeds.
 */
export function Timeline({
  items,
  colorBy,
  selectedId,
  rightInset = 0,
  onSelect,
  onRangeChange,
  fitItems,
  resetKey = 0,
}: TimelineProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const selectionRef = useRef<HTMLDivElement>(null);
  const timelineRef = useRef<VisTimeline | null>(null);
  const fittedRef = useRef(false);
  const itemsRef = useRef(fitItems ?? items);
  const handlers = useRef({ onSelect, onRangeChange });
  useEffect(() => {
    itemsRef.current = fitItems ?? items;
    handlers.current = { onSelect, onRangeChange };
  });

  // True when the view already spans every item, so there is nothing to zoom out to.
  const [fullyZoomedOut, setFullyZoomedOut] = useState(true);

  const reportRange = useCallback(() => {
    const timeline = timelineRef.current;
    if (!timeline) return;
    const { start, end } = timeline.getWindow();
    const bounds = itemBounds(itemsRef.current);
    setFullyZoomedOut(
      end.getTime() - start.getTime() >=
        (bounds.end.getTime() - bounds.start.getTime()) * 0.999,
    );
    handlers.current.onRangeChange?.({
      startYear: dateToYear(start),
      endYear: dateToYear(end),
    });
  }, []);

  const fitAll = useCallback(
    (animation: boolean) => {
      const timeline = timelineRef.current;
      const list = itemsRef.current;
      if (!timeline) return;
      const { start, end } = itemBounds(list);
      timeline.setWindow(start, end, { animation }, reportRange);
    },
    [reportRange],
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const timeline = new VisTimeline(container, [], {
      height: "100%",
      orientation: { axis: "top", item: "top" },
      align: "left",
      stack: false,
      showCurrentTime: false,
      selectable: true,
      multiselect: false,
      verticalScroll: true,
      // Mostly-horizontal wheel/trackpad gestures pan the time range; vertical
      // ones still scroll the stacked bars (and ctrl+wheel/pinch zooms).
      horizontalScroll: true,
      zoomKey: "ctrlKey",
      zoomMin: ZOOM_MIN_MS,
      zoomMax: ZOOM_MAX_MS,
      margin: { item: { horizontal: 10, vertical: 8 }, axis: 12 },
      tooltip: { followMouse: true, overflowMethod: "flip" },
      format: { minorLabels: minorLabel, majorLabels: majorLabel },
      template: (item?: VisItem) => renderContent(item) as unknown as string,
    });
    timelineRef.current = timeline;
    timeline.on("select", (event: { items: (string | number)[] }) => {
      const id = event.items[0];
      handlers.current.onSelect(id === undefined ? null : String(id));
    });
    timeline.on("rangechanged", reportRange);

    // Dragging the background selects a span and zooms to it, instead of
    // panning. vis listens below the container, so swallowing the mouse-down
    // in the capture phase keeps it from starting a pan. Bars are left alone
    // so they stay clickable.
    const centerPanel = () =>
      container.querySelector<HTMLElement>(".vis-panel.vis-center");
    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType !== "mouse" || event.button !== 0) return;
      const target = event.target as Element;
      if (target.closest(".vis-item")) return;
      const panel = centerPanel();
      const wrapper = wrapperRef.current;
      const box = selectionRef.current;
      if (!panel || !wrapper || !box) return;
      event.stopPropagation();
      event.preventDefault();

      // Horizontal extent is the plot area; the band covers the axis too, and a
      // drag may start on the axis as well as on the background.
      const panelRect = panel.getBoundingClientRect();
      const containerRect = container.getBoundingClientRect();
      const wrapperRect = wrapper.getBoundingClientRect();
      const clampX = (x: number) =>
        Math.min(Math.max(x, panelRect.left), panelRect.right);
      const originX = clampX(event.clientX);
      let currentX = originX;

      const paint = () => {
        const left = Math.min(originX, currentX);
        box.style.display = "block";
        box.style.left = `${left - wrapperRect.left}px`;
        box.style.width = `${Math.abs(currentX - originX)}px`;
        box.style.top = `${containerRect.top - wrapperRect.top}px`;
        box.style.height = `${containerRect.height}px`;
      };
      const onMove = (e: PointerEvent) => {
        currentX = clampX(e.clientX);
        paint();
      };
      const stopDragging = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", finish);
        window.removeEventListener("pointercancel", cancel);
        window.removeEventListener("keydown", onKey, true);
        box.style.display = "none";
      };
      // Escape (or a cancelled pointer) abandons the drag without zooming.
      const cancel = () => stopDragging();
      const onKey = (e: KeyboardEvent) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        e.stopPropagation();
        cancel();
      };
      const finish = (e: PointerEvent) => {
        stopDragging();
        currentX = clampX(e.clientX);
        if (Math.abs(currentX - originX) < DRAG_MIN_PX) {
          // A plain click on the background clears the selection.
          timeline.setSelection([]);
          handlers.current.onSelect(null);
          return;
        }
        const { start, end } = timeline.getWindow();
        const msPerPx = (end.getTime() - start.getTime()) / panelRect.width;
        const toTime = (x: number) =>
          start.getTime() + (x - panelRect.left) * msPerPx;
        let from = toTime(Math.min(originX, currentX));
        let to = toTime(Math.max(originX, currentX));
        if (to - from < ZOOM_MIN_MS) {
          const mid = (from + to) / 2;
          from = mid - ZOOM_MIN_MS / 2;
          to = mid + ZOOM_MIN_MS / 2;
        }
        timeline.setWindow(
          new Date(from),
          new Date(to),
          { animation: true },
          reportRange,
        );
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", finish);
      window.addEventListener("pointercancel", cancel);
      window.addEventListener("keydown", onKey, true);
    };
    // vis may also listen for mouse events when pointer events are absent.
    const blockMouseDown = (event: MouseEvent) => {
      if ((event.target as Element).closest(".vis-item")) return;
      event.stopPropagation();
    };
    // A horizontal swipe pans the timeline; never let the browser read it as
    // back/forward navigation. The listener is on the window (vis still gets
    // the event first) and the root overscroll setting covers Chrome's
    // history gesture, which preventDefault can miss.
    const onWheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
        event.preventDefault();
      }
    };
    window.addEventListener("wheel", onWheel, { passive: false });
    const root = document.documentElement;
    const previousOverscroll = root.style.overscrollBehaviorX;
    root.style.overscrollBehaviorX = "none";
    container.addEventListener("pointerdown", onPointerDown, true);
    container.addEventListener("mousedown", blockMouseDown, true);
    // vis only polls for size changes; redraw right away so dragging the split
    // divider resizes the timeline smoothly.
    const resizeObserver = new ResizeObserver(() => timeline.redraw());
    resizeObserver.observe(container);
    return () => {
      resizeObserver.disconnect();
      window.removeEventListener("wheel", onWheel);
      root.style.overscrollBehaviorX = previousOverscroll;
      container.removeEventListener("pointerdown", onPointerDown, true);
      container.removeEventListener("mousedown", blockMouseDown, true);
      timeline.destroy();
      timelineRef.current = null;
      fittedRef.current = false;
    };
  }, [reportRange]);

  useEffect(() => {
    const timeline = timelineRef.current;
    if (!timeline) return;
    const basis = fitItems ?? items;
    const bounds = itemBounds(basis);
    const lanes = assignLanes(
      items,
      dateToYear(bounds.start),
      dateToYear(bounds.end),
      containerRef.current?.clientWidth || 1200,
    );
    const laneCount = Math.max(0, ...lanes.values()) + 1;
    // Replacing the groups and items makes vis jump back to the top, which a
    // click does when it changes the open insight (linked views re-filter around
    // it). vis has no public vertical-scroll API, so use its internal pair.
    const scrollable = timeline as unknown as {
      _getScrollTop: () => number;
      _setScrollTop: (top: number) => number;
    };
    const scrollTop = scrollable._getScrollTop();
    // vis collapses a group with no visible bars to its label's height, which
    // made rows shift while panning. Giving every group a label as tall as a
    // row (bar + margins, less the label's 10px padding) keeps them constant.
    timeline.setGroups(
      Array.from({ length: laneCount }, (_, id) => {
        const spacer = document.createElement("div");
        spacer.style.cssText = `width:1px;height:${laneHeight(colorBy) - 10}px`;
        return { id, content: spacer };
      }),
    );
    timeline.setItems(
      items.map((item) => toVisItem(item, colorBy, lanes.get(item.id) ?? 0)),
    );
    // Nothing to see before the first event or after the last: stop panning there.
    if (basis.length > 0) {
      const { start, end } = itemBounds(basis);
      timeline.setOptions({ min: start, max: end });
    }
    if (scrollTop !== 0) {
      // Lay out the new rows first so the restored offset isn't clamped to stale heights.
      timeline.redraw();
      scrollable._setScrollTop(scrollTop);
    }
    if (selectedId && items.some((i) => i.id === selectedId)) {
      timeline.setSelection([selectedId]);
    }
    if (!fittedRef.current && basis.length > 0) {
      fittedRef.current = true;
      fitAll(false);
    }
    // selectedId is applied by its own effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, fitItems, colorBy, fitAll]);

  // Keep the selection and the view in step with the open insight: select its
  // bar, and pan when the bar would sit under the drawer or off screen.
  useEffect(() => {
    const timeline = timelineRef.current;
    const container = containerRef.current;
    if (!timeline || !container) return;
    const item = selectedId
      ? items.find((i) => i.id === selectedId)
      : undefined;
    if (!item) {
      timeline.setSelection([]);
      return;
    }
    timeline.setSelection([item.id]);
    const { start, end } = timeline.getWindow();
    const width = container.clientWidth;
    if (width === 0) return;
    const usable = Math.max(width - rightInset, 120);
    const msPerPx = (end.getTime() - start.getTime()) / width;
    const startX = (item.start.getTime() - start.getTime()) / msPerPx;
    const endX = (item.end.getTime() - start.getTime()) / msPerPx;
    if (endX >= 0 && startX <= usable - 160) return;
    const shift = (startX - usable * 0.3) * msPerPx;
    timeline.setWindow(
      new Date(start.getTime() + shift),
      new Date(end.getTime() + shift),
      { animation: true },
      reportRange,
    );
    // Only re-pan when the selection or the drawer changes, not on every filter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, rightInset]);

  const lastResetKey = useRef(resetKey);
  useEffect(() => {
    if (resetKey === lastResetKey.current) return;
    lastResetKey.current = resetKey;
    fitAll(true);
  }, [resetKey, fitAll]);

  function zoom(factor: number) {
    // vis rejects a negative factor, so zooming out is its own call.
    const timeline = timelineRef.current;
    if (factor > 0) timeline?.zoomIn(factor, { animation: true }, reportRange);
    else timeline?.zoomOut(-factor, { animation: true }, reportRange);
  }

  const controlClass =
    "text-ink focus-visible:outline-link flex size-8 items-center justify-center hover:bg-wash/60 focus-visible:outline-2";

  return (
    <div ref={wrapperRef} className="relative h-full w-full">
      <div ref={containerRef} className="tl-timeline h-full w-full" />
      <div
        ref={selectionRef}
        aria-hidden
        className="bg-link/15 border-link pointer-events-none absolute z-10 hidden border-x"
      />
      <div className="absolute top-14 right-4 z-10 flex items-start gap-2">
        <button
          type="button"
          onClick={() => fitAll(true)}
          className="bg-panel border-border-strong text-ink focus-visible:outline-link h-8 border px-3 text-xs font-medium focus-visible:outline-2"
        >
          Fit all
        </button>
        <div className="bg-panel border-border-strong flex flex-col border">
          <button
            type="button"
            aria-label="Zoom in"
            onClick={() => zoom(0.5)}
            className={controlClass}
          >
            +
          </button>
          <button
            type="button"
            aria-label="Zoom out"
            onClick={() => zoom(-0.5)}
            disabled={fullyZoomedOut}
            className={`${controlClass} disabled:opacity-40 disabled:hover:bg-transparent`}
          >
            −
          </button>
        </div>
      </div>
    </div>
  );
}
