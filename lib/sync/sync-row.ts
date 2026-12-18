import type { RecentSync } from "@/lib/authz/ingestion-events";
import {
  DEFAULT_VIEW_STATE,
  serializeViewState,
} from "@/lib/library/url-state";

export type SyncStatusLabel = "Completed" | "Processing" | "Failed";

/** What the Recent syncs table shows for one sync; all decisions live here. */
export type SyncRowModel = {
  status: SyncStatusLabel;
  /** Counts are still changing, so they are marked "so far". */
  processing: boolean;
  /** Highlights and insights columns show "—" (the run produced no highlights). */
  hasHighlights: boolean;
  /** Retry applies to a failed run (the link itself ships with the Retry story). */
  canRetry: boolean;
  highlightsHref: string | null;
  insightsHref: string | null;
};

function libraryHref(lens: "highlights" | "insights", syncId: string): string {
  const query = serializeViewState({ ...DEFAULT_VIEW_STATE, lens, syncId });
  return `/library?${query}`;
}

export function describeSync(sync: RecentSync): SyncRowModel {
  const hasHighlights = sync.highlightCount > 0;
  const failed = sync.status === "failed";
  const processing =
    !failed &&
    (sync.status === "received" ||
      sync.status === "processing" ||
      sync.inProgressCount > 0);
  return {
    status: failed ? "Failed" : processing ? "Processing" : "Completed",
    processing,
    hasHighlights,
    canRetry: failed,
    highlightsHref: hasHighlights ? libraryHref("highlights", sync.id) : null,
    insightsHref: hasHighlights ? libraryHref("insights", sync.id) : null,
  };
}
