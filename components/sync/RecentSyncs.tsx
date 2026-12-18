import { RecentSyncRow } from "@/components/sync/RecentSyncRow";
import type { RecentSync } from "@/lib/authz/ingestion-events";

type RecentSyncsProps = { syncs: RecentSync[] };

const headClass = "text-ink-secondary py-2 pr-4 text-left text-sm font-normal";

/** The Recent syncs log, or an empty state pointing at the inbound address. */
export function RecentSyncs({ syncs }: RecentSyncsProps) {
  if (syncs.length === 0) {
    return (
      <p className="text-ink-secondary">
        Nothing synced yet. Email a notebook from your Kindle Scribe to your
        inbound address above, or connect Readwise under Sources, and it will
        show up here.
      </p>
    );
  }

  return (
    <>
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-ink border-b">
            <th scope="col" className={headClass}>
              When
            </th>
            <th scope="col" className={headClass}>
              Book
            </th>
            <th scope="col" className={headClass}>
              Highlights
            </th>
            <th scope="col" className={headClass}>
              Insights
            </th>
            <th scope="col" className={headClass}>
              Status
            </th>
            <th scope="col" className={headClass}>
              Open
            </th>
          </tr>
        </thead>
        <tbody>
          {syncs.map((sync) => (
            <RecentSyncRow key={sync.id} sync={sync} />
          ))}
        </tbody>
      </table>
      <p className="text-ink-muted mt-3 text-sm">
        De-duplicated: insights from this sync that matched one already in your
        library, so none was added again.
      </p>
    </>
  );
}
