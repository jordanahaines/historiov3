import Link from "next/link";

import { SourceIcon } from "@/components/sync/SourceIcon";
import type { RecentSync } from "@/lib/authz/ingestion-events";
import { formatSyncDateTime } from "@/lib/library/format-date";
import { describeSync } from "@/lib/sync/sync-row";

const SOURCE_LABELS: Record<RecentSync["source"], string> = {
  kindle_scribe: "Kindle Scribe by email",
  readwise: "Readwise",
};

const linkClass =
  "text-link focus-visible:outline-link underline-offset-2 hover:underline focus-visible:outline-2";

/** One row of the Recent syncs log. */
export function RecentSyncRow({ sync }: { sync: RecentSync }) {
  const row = describeSync(sync);
  const soFar = row.processing ? " so far" : "";

  return (
    <tr className="border-border border-b align-top">
      <td className="py-3 pr-4">
        <div className="flex items-center gap-2">
          <span title={SOURCE_LABELS[sync.source]}>
            <SourceIcon source={sync.source} />
          </span>
          <span className="sr-only">{SOURCE_LABELS[sync.source]}</span>
          <span className="whitespace-nowrap">
            {formatSyncDateTime(sync.at)}
          </span>
        </div>
      </td>
      <td className="py-3 pr-4">{sync.bookTitle ?? "—"}</td>
      <td className="py-3 pr-4 whitespace-nowrap">
        <span>
          {sync.highlightCount}
          {soFar}
        </span>
        {sync.failedCount > 0 ? (
          <span className="text-type-event ml-2 bg-[#F3DDD5] px-1.5 py-0.5 text-xs">
            {sync.failedCount} failed
          </span>
        ) : null}
      </td>
      <td className="py-3 pr-4">
        {row.hasHighlights ? (
          <>
            <div>
              {sync.newInsightCount} new{soFar}
            </div>
            {sync.dedupedInsightCount > 0 ? (
              <div className="text-ink-muted text-sm">
                {sync.dedupedInsightCount} de-duplicated
              </div>
            ) : null}
          </>
        ) : (
          "—"
        )}
      </td>
      <td className="py-3 pr-4">{row.status}</td>
      <td className="py-3 whitespace-nowrap">
        {row.highlightsHref && row.insightsHref ? (
          <div className="flex flex-col gap-0.5">
            <Link href={row.highlightsHref} className={linkClass}>
              Highlights ↗
            </Link>
            <Link href={row.insightsHref} className={linkClass}>
              Insights ↗
            </Link>
          </div>
        ) : (
          "—"
        )}
      </td>
    </tr>
  );
}
