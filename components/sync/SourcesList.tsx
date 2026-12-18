import { Chip } from "@heroui/react";
import { LuCheck } from "react-icons/lu";

import {
  ReadwiseSource,
  type ReadwiseLastSync,
} from "@/components/sync/ReadwiseSource";
import { SourceIcon } from "@/components/sync/SourceIcon";
import type { ConnectionSummary } from "@/lib/authz/import-connections";
import { formatDate } from "@/lib/library/format-date";

type SourcesListProps = {
  /** When the last import completed; null when there has been none. */
  lastImportAt: Date | null;
  /** Readwise connection state (never the token) and its most recent sync. */
  readwise: {
    connection: ConnectionSummary | null;
    lastSync: ReadwiseLastSync | null;
  };
};

/** The import sources: Scribe by email, and Readwise (connect, status and sync controls). */
export function SourcesList({ lastImportAt, readwise }: SourcesListProps) {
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
      <ReadwiseSource
        connection={readwise.connection}
        lastSync={readwise.lastSync}
      />
    </ul>
  );
}
