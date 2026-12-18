"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { Bookshelf } from "@/components/library/Bookshelf";
import { BooksTable } from "@/components/library/BooksTable";
import { FilterPopover } from "@/components/library/filter/FilterPopover";
import { HighlightDrawer } from "@/components/library/HighlightDrawer";
import { HighlightsTable } from "@/components/library/HighlightsTable";
import { InsightDrawer } from "@/components/library/InsightDrawer";
import { InsightsTable } from "@/components/library/InsightsTable";
import type { LibraryActions } from "@/components/library/library-actions";
import { ScopeBar, type ScopeChip } from "@/components/library/ScopeBar";
import { SearchField } from "@/components/library/SearchField";
import { SectionMenu } from "@/components/library/SectionMenu";
import { useHighlightRetries } from "@/components/library/use-highlight-retries";
import { useInsightStatus } from "@/components/library/use-insight-status";
import { PAGE_WIDTH_CLASS } from "@/components/layout/page-width";
import { formatDateTime } from "@/lib/library/format-date";
import { applyInsightStatus } from "@/lib/library/apply-insight-status";
import {
  activeCountFor,
  type Condition,
  EMPTY_FILTER,
  type FilterState,
} from "@/lib/library/filter-conditions";
import {
  filterBooks,
  filterHighlights,
  filterInsights,
  hiddenCount,
  sectionCounts,
  syncHighlightIds,
  type SortDirection,
} from "@/lib/library/filter";
import { applyHighlightStatus } from "@/lib/library/retry";
import type { LibraryData, LibraryHighlight, Lens } from "@/lib/library/types";
import { parseViewState, serializeViewState } from "@/lib/library/url-state";

type LibraryViewProps = {
  data: LibraryData;
  /** The URL's query string at load, so a shared link restores the view. */
  initialSearch: string;
  actions: LibraryActions;
};

const PLACEHOLDERS: Record<Lens, string> = {
  books: "Search books",
  highlights: "Search highlights",
  insights: "Search insights",
};

/** Removes book ids that aren't in this library from Book conditions; a condition left empty is dropped. */
function dropUnknownBooks(filter: FilterState, bookIds: Set<string>) {
  const conditions = filter.conditions.flatMap((condition) => {
    if (condition.field !== "book" || !Array.isArray(condition.value)) {
      return [condition];
    }
    const value = condition.value.filter(
      (id) => typeof id === "string" && bookIds.has(id),
    );
    return value.length > 0 ? [{ ...condition, value }] : [];
  });
  return { ...filter, conditions };
}

/** Parses the URL, dropping scope ids that aren't in this library (stale or foreign links). */
function restoreView(search: string, data: LibraryData) {
  const parsed = parseViewState(search);
  const bookIds = new Set(data.books.map((b) => b.id));
  return {
    ...parsed,
    filter: dropUnknownBooks(parsed.filter, bookIds),
    bookId: data.books.some((b) => b.id === parsed.bookId)
      ? parsed.bookId
      : null,
    highlightId: data.highlights.some((h) => h.id === parsed.highlightId)
      ? parsed.highlightId
      : null,
    insightId: data.insights.some((i) => i.id === parsed.insightId)
      ? parsed.insightId
      : null,
    syncId: data.syncs.some((s) => s.id === parsed.syncId)
      ? parsed.syncId
      : null,
    // The id of an insight (Insights lens, hidden ones included) or of a
    // highlight (Highlights lens); the Books lens has no drawer.
    drawerId:
      (parsed.lens === "insights" &&
        data.insights.some((i) => i.id === parsed.drawerId)) ||
      (parsed.lens === "highlights" &&
        data.highlights.some((h) => h.id === parsed.drawerId))
        ? parsed.drawerId
        : null,
  };
}

/** The same Book condition the filter popover builds, so the shelf and the popover agree. */
function bookCondition(bookId: string): Condition {
  return { field: "book", op: "in", value: [bookId] };
}

function firstWords(text: string, count = 6): string {
  const words = text.trim().split(/\s+/);
  return words.length > count ? `${words.slice(0, count).join(" ")}…` : text;
}

/**
 * The Library. The server loads everything once; lens, search, scope, sort and
 * hidden-visibility and the open drawer are all state in this
 * component, so changing them never re-renders on the server. The URL mirrors
 * that state with the History API (see the effect below).
 */
export function LibraryView({
  data: initialData,
  initialSearch,
  actions,
}: LibraryViewProps) {
  const [data, setData] = useState(initialData);
  // The latest data, for the popstate listener (a retry can reload it).
  const dataRef = useRef(data);
  useEffect(() => {
    dataRef.current = data;
  }, [data]);
  const [view, setView] = useState(() =>
    restoreView(initialSearch, initialData),
  );
  const previousView = useRef(view);
  // The sticky mast's height, so the table header can stick just below it.
  const mastRef = useRef<HTMLDivElement>(null);
  const [mastHeight, setMastHeight] = useState(0);
  useEffect(() => {
    const mast = mastRef.current;
    if (!mast || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() =>
      setMastHeight(mast.getBoundingClientRect().height),
    );
    observer.observe(mast);
    return () => observer.disconnect();
  }, []);
  const [direction, setDirection] = useState<SortDirection>("asc");
  const { errors, inFlight, changeStatus } = useInsightStatus(
    actions,
    data,
    setData,
  );

  // Mirror state to the URL without navigating. Changing section or scope, or
  // opening the drawer from closed, pushes a history entry, so Back returns to
  // the previous view; typing a search, toggling hidden, switching the drawer
  // to another insight or closing it replaces the current one.
  useEffect(() => {
    const previous = previousView.current;
    previousView.current = view;
    const query = serializeViewState(view);
    const url = `${window.location.pathname}${query ? `?${query}` : ""}`;
    if (url === `${window.location.pathname}${window.location.search}`) return;
    const navigated =
      previous.lens !== view.lens ||
      previous.bookId !== view.bookId ||
      previous.highlightId !== view.highlightId ||
      previous.insightId !== view.insightId ||
      previous.syncId !== view.syncId ||
      (!previous.drawerId && !!view.drawerId);
    if (navigated) window.history.pushState(null, "", url);
    else window.history.replaceState(window.history.state, "", url);
  }, [view]);

  // Back / Forward: restore the view from the URL we landed on.
  useEffect(() => {
    function onPopState() {
      const restored = restoreView(window.location.search, dataRef.current);
      previousView.current = restored;
      setView(restored);
    }
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const { lens, q, showHidden } = view;
  const scopeBook = data.books.find((book) => book.id === view.bookId) ?? null;
  const scopeHighlight =
    data.highlights.find((highlight) => highlight.id === view.highlightId) ??
    null;
  const scopeInsight =
    data.insights.find((insight) => insight.id === view.insightId) ?? null;
  const scopeSync = data.syncs.find((sync) => sync.id === view.syncId) ?? null;
  const scope = useMemo(
    () => ({
      bookId: scopeBook?.id,
      syncId: lens === "highlights" ? scopeSync?.id : undefined,
      syncHighlightIds:
        lens === "insights" && scopeSync
          ? syncHighlightIds(data.highlights, scopeSync.id)
          : undefined,
      highlightId: lens === "insights" ? scopeHighlight?.id : undefined,
      insightHighlightIds:
        lens === "highlights" ? scopeInsight?.highlightIds : undefined,
    }),
    [scopeBook, scopeHighlight, scopeInsight, scopeSync, data.highlights, lens],
  );

  const filterCount = activeCountFor(lens, view.filter);
  // Read live from data (not a snapshot) so hide/restore updates it at once;
  // not filtered, so a hidden insight stays open while "Show hidden" is off.
  const drawerInsight =
    lens === "insights"
      ? (data.insights.find((insight) => insight.id === view.drawerId) ?? null)
      : null;
  const drawerHighlights = useMemo(() => {
    if (!drawerInsight) return [];
    const byId = new Map(data.highlights.map((h) => [h.id, h]));
    return drawerInsight.highlightIds.flatMap((id) => byId.get(id) ?? []);
  }, [drawerInsight, data.highlights]);
  const booksById = useMemo(
    () => Object.fromEntries(data.books.map((book) => [book.id, book])),
    [data.books],
  );
  const drawerHighlight =
    lens === "highlights"
      ? (data.highlights.find((h) => h.id === view.drawerId) ?? null)
      : null;
  const drawerHighlightInsights = useMemo(() => {
    if (!drawerHighlight) return [];
    const byId = new Map(data.insights.map((i) => [i.id, i]));
    return drawerHighlight.insights.flatMap(({ id }) => byId.get(id) ?? []);
  }, [drawerHighlight, data.insights]);
  const drawerId = drawerInsight?.id ?? drawerHighlight?.id ?? null;
  // The row to focus after Escape or the close icon (not after an outside click).
  const returnFocusTo = useRef<string | null>(null);

  function openDrawer(id: string) {
    setView((current) =>
      current.drawerId === id ? current : { ...current, drawerId: id },
    );
  }

  function closeDrawer(restoreFocus: boolean) {
    if (restoreFocus) returnFocusTo.current = drawerId;
    setView((current) => ({ ...current, drawerId: null }));
  }

  useEffect(() => {
    if (view.drawerId || !returnFocusTo.current) return;
    const id = returnFocusTo.current;
    returnFocusTo.current = null;
    document
      .querySelectorAll<HTMLElement>("[data-drawer-row]")
      .forEach((row) => {
        if (row.dataset.drawerRow === id) row.focus();
      });
  }, [view.drawerId]);

  // Escape, or a pointer-down outside the drawer that is not on an insight row
  // (rows open or switch the drawer themselves), closes it.
  useEffect(() => {
    if (!drawerId) return;
    const open = drawerId;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      // Escape in a field (the search box) belongs to that field.
      const target = event.target;
      if (
        target instanceof Element &&
        target.closest("input, textarea, select, [contenteditable]")
      )
        return;
      returnFocusTo.current = open;
      setView((current) => ({ ...current, drawerId: null }));
    }
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Element | null;
      if (target?.closest('[role="dialog"], [data-drawer-row]')) return;
      setView((current) => ({ ...current, drawerId: null }));
    }
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [drawerId]);

  const selectedBookIds = [
    ...(scopeBook ? [scopeBook.id] : []),
    ...view.filter.conditions.flatMap((condition) =>
      condition.field === "book" && Array.isArray(condition.value)
        ? condition.value.filter((id): id is string => typeof id === "string")
        : [],
    ),
  ];

  const counts = sectionCounts(data);
  const hidden = hiddenCount(data.insights);

  const books = useMemo(() => filterBooks(data.books, q), [data.books, q]);
  const highlights = useMemo(
    () => filterHighlights(data.highlights, q, scope, view.filter),
    [data.highlights, q, scope, view.filter],
  );
  const insights = useMemo(
    () =>
      filterInsights(data.insights, q, scope, {
        showHidden,
        direction,
        filter: view.filter,
      }),
    [data.insights, q, scope, showHidden, direction, view.filter],
  );
  const insightTotal = useMemo(
    () =>
      filterInsights(data.insights, "", {}, { showHidden, direction }).length,
    [data.insights, showHidden, direction],
  );

  const chips: ScopeChip[] = [];
  if (lens !== "books" && scopeBook) {
    chips.push({ key: "book", label: scopeBook.title });
  }
  if (lens === "insights" && scopeHighlight) {
    chips.push({
      key: "highlight",
      label: `Highlight: ${firstWords(scopeHighlight.text)}`,
    });
  }

  if (lens === "highlights" && scopeInsight) {
    chips.push({ key: "insight", label: scopeInsight.title });
  }

  if (lens !== "books" && scopeSync) {
    chips.push({
      key: "sync",
      label: `Sync: ${formatDateTime(scopeSync.at)}${scopeSync.bookTitle ? ` · ${scopeSync.bookTitle}` : ""}`,
      verbatim: true,
    });
  }

  const shownCount =
    lens === "books"
      ? books.length
      : lens === "highlights"
        ? highlights.length
        : insights.length;
  const totalCount =
    lens === "books"
      ? data.books.length
      : lens === "highlights"
        ? data.highlights.length
        : insightTotal;
  const narrowed = shownCount !== totalCount;
  const resultText = narrowed
    ? `${shownCount} of ${totalCount} ${lens}`
    : `${totalCount} ${lens}`;

  function selectLens(next: Lens) {
    setView((current) => ({
      ...current,
      lens: next,
      drawerId: null,
      bookId: null,
      highlightId: null,
      insightId: null,
      syncId: null,
      filter: EMPTY_FILTER,
    }));
  }

  function changeFilter(filter: FilterState) {
    setView((current) => ({ ...current, filter }));
  }

  function removeChip(key: string) {
    setView((current) =>
      key === "book"
        ? { ...current, bookId: null }
        : key === "insight"
          ? { ...current, insightId: null }
          : key === "sync"
            ? { ...current, syncId: null }
            : { ...current, highlightId: null },
    );
  }

  const retryStateFor = useHighlightRetries({
    actions,
    onStatus: (id, status, updatedAt) =>
      setData((current) =>
        applyHighlightStatus(current, id, status, updatedAt),
      ),
    // A reload can predate a hide/restore still being saved: keep that change.
    onRefresh: (fresh) =>
      setData(
        Array.from(inFlight.current).reduce(
          (next, [id, status]) => applyInsightStatus(next, id, status),
          fresh,
        ),
      ),
  });

  function showHighlightInsights(highlight: LibraryHighlight) {
    setView((current) => ({
      ...current,
      lens: "insights",
      drawerId: null,
      bookId: null,
      highlightId: highlight.id,
      insightId: null,
      syncId: null,
      filter: EMPTY_FILTER,
    }));
  }

  function openInsightDrawer(insightId: string) {
    setView((current) => ({
      ...current,
      lens: "insights",
      bookId: null,
      highlightId: null,
      insightId: null,
      syncId: null,
      drawerId: insightId,
    }));
  }

  function showBookHighlights(bookId: string) {
    setView((current) => ({
      ...current,
      lens: "highlights",
      bookId,
      highlightId: null,
      insightId: null,
      syncId: null,
      drawerId: null,
    }));
  }

  function showBookInsights(bookId: string) {
    setView((current) => ({
      ...current,
      lens: "insights",
      drawerId: null,
      bookId: null,
      highlightId: null,
      insightId: null,
      filter: { join: "and", conditions: [bookCondition(bookId)] },
    }));
  }

  function showInsightHighlights(insightId: string) {
    setView((current) => ({
      ...current,
      lens: "highlights",
      drawerId: null,
      bookId: null,
      highlightId: null,
      insightId,
      syncId: null,
      filter: EMPTY_FILTER,
    }));
  }

  const emptyLibrary =
    data.books.length === 0 &&
    data.highlights.length === 0 &&
    data.insights.length === 0;

  return (
    <div
      className={`${PAGE_WIDTH_CLASS} pb-6`}
      style={{ "--mast-h": `${mastHeight}px` } as React.CSSProperties}
    >
      {data.books.length > 0 ? (
        <Bookshelf
          books={data.books}
          selectedBookIds={selectedBookIds}
          onSelectBook={showBookInsights}
        />
      ) : null}
      <div
        ref={mastRef}
        className="bg-paper sticky top-[var(--nav-h)] z-20 -mx-6 px-6 pt-5 pb-0"
      >
        <SectionMenu lens={lens} counts={counts} onSelect={selectLens} />
        <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-1">
          <SearchField
            value={q}
            placeholder={PLACEHOLDERS[lens]}
            onChange={(value) =>
              setView((current) => ({ ...current, q: value }))
            }
          />
          <div className="min-w-0 flex-1">
            <ScopeBar
              chips={chips}
              onRemoveChip={removeChip}
              onClear={() =>
                setView((current) => ({
                  ...current,
                  bookId: null,
                  highlightId: null,
                  insightId: null,
                  syncId: null,
                  filter: EMPTY_FILTER,
                }))
              }
              canClear={filterCount > 0}
              filterControl={
                lens === "books" ? undefined : (
                  <FilterPopover
                    key={lens}
                    lens={lens}
                    filter={view.filter}
                    activeCount={filterCount}
                    books={data.books}
                    onChange={changeFilter}
                  />
                )
              }
              hidden={
                lens === "insights"
                  ? {
                      count: hidden,
                      checked: showHidden,
                      onChange: (next) =>
                        setView((current) => ({
                          ...current,
                          showHidden: next,
                        })),
                    }
                  : undefined
              }
              resultText={resultText}
            />
          </div>
        </div>
      </div>
      <div className="mt-3">
        {emptyLibrary ? (
          <p className="text-ink-secondary py-10">
            No books yet. Send a notebook from your Kindle Scribe.
          </p>
        ) : shownCount === 0 ? (
          <p className="text-ink-secondary py-10">Nothing matches.</p>
        ) : lens === "books" ? (
          <BooksTable
            books={books}
            onShowHighlights={(bookId) =>
              setView((current) => ({
                ...current,
                lens: "highlights",
                drawerId: null,
                bookId,
                highlightId: null,
                insightId: null,
                syncId: null,
                filter: EMPTY_FILTER,
              }))
            }
            onShowInsights={(bookId) =>
              setView((current) => ({
                ...current,
                lens: "insights",
                drawerId: null,
                bookId,
                highlightId: null,
                insightId: null,
                syncId: null,
                filter: EMPTY_FILTER,
              }))
            }
          />
        ) : lens === "highlights" ? (
          <HighlightsTable
            highlights={highlights}
            selectedId={drawerId}
            retryStateFor={retryStateFor}
            onOpen={openDrawer}
            onShowInsights={showHighlightInsights}
            getNoteImageUrl={actions.getNoteImageUrl}
          />
        ) : (
          <InsightsTable
            insights={insights}
            direction={direction}
            errors={errors}
            selectedId={drawerId}
            onOpen={openDrawer}
            onToggleSort={() =>
              setDirection((current) => (current === "asc" ? "desc" : "asc"))
            }
            onShowHighlights={showInsightHighlights}
            onHide={(id) => void changeStatus(id, "hidden")}
            onRestore={(id) => void changeStatus(id, "published")}
          />
        )}
      </div>
      {drawerHighlight ? (
        <HighlightDrawer
          highlight={drawerHighlight}
          book={booksById[drawerHighlight.bookId]}
          insights={drawerHighlightInsights}
          retry={retryStateFor(drawerHighlight)}
          onClose={() => closeDrawer(true)}
          onOpenInsight={openInsightDrawer}
          onOpenBook={showBookHighlights}
          getNoteImageUrl={actions.getNoteImageUrl}
        />
      ) : null}
      {drawerInsight ? (
        <InsightDrawer
          insight={drawerInsight}
          highlights={drawerHighlights}
          books={booksById}
          error={errors[drawerInsight.id]}
          onClose={() => closeDrawer(true)}
          onHide={(id) => void changeStatus(id, "hidden")}
          onRestore={(id) => void changeStatus(id, "published")}
          getNoteImageUrl={actions.getNoteImageUrl}
        />
      ) : null}
    </div>
  );
}
