import { formatDate } from "@/lib/library/format-date";

type SourcesListProps = {
  /** When the last import completed; null when there has been none. */
  lastImportAt: Date | null;
};

/** The import sources: Scribe by email is live, Readwise arrives with E1.5. */
export function SourcesList({ lastImportAt }: SourcesListProps) {
  return (
    <ul className="divide-border divide-y">
      <li className="flex items-center justify-between gap-4 py-3">
        <div>
          <div>Kindle Scribe by email</div>
          <div className="text-ink-secondary text-sm">
            {lastImportAt
              ? `Last import ${formatDate(lastImportAt.toISOString())}`
              : "No imports yet"}
          </div>
        </div>
        <span className="text-sm">Active</span>
      </li>
      <li className="flex items-center justify-between gap-4 py-3">
        <div>
          <div>Readwise</div>
          <div className="text-ink-muted text-sm">Not connected</div>
        </div>
        <button
          type="button"
          disabled
          className="border-border-strong text-ink-muted border px-4 py-1.5 text-sm"
        >
          Connect
        </button>
      </li>
    </ul>
  );
}
