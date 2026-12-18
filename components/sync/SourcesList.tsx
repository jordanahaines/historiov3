import { Chip } from "@heroui/react";
import { LuCheck } from "react-icons/lu";

import { SourceIcon } from "@/components/sync/SourceIcon";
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
        <div className="flex items-center gap-3">
          <SourceIcon source="kindle_scribe" />
          <div>
            <div>Kindle Scribe by email</div>
            <div className="text-ink-secondary text-sm">
              {lastImportAt
                ? `Last import ${formatDate(lastImportAt.toISOString())}`
                : "No imports yet"}
            </div>
          </div>
        </div>
        <Chip color="success" variant="soft" size="sm">
          <LuCheck aria-hidden="true" className="size-3.5" />
          <Chip.Label>Active</Chip.Label>
        </Chip>
      </li>
      <li className="flex items-center justify-between gap-4 py-3">
        <div className="flex items-center gap-3">
          <SourceIcon source="readwise" />
          <div>
            <div>Readwise</div>
            <div className="text-ink-muted text-sm">Not connected</div>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Chip color="default" variant="soft" size="sm">
            <Chip.Label>Coming soon</Chip.Label>
          </Chip>
          <button
            type="button"
            disabled
            className="border-border-strong text-ink-muted border px-4 py-1.5 text-sm"
          >
            Connect
          </button>
        </div>
      </li>
    </ul>
  );
}
