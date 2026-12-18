"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { getSyncProgressAction } from "@/app/(app)/sync/readwise-actions";
import { primaryButton } from "@/components/sync/button-styles";
import { ReadwiseDialog } from "@/components/sync/ReadwiseDialog";
import type { SyncProgress } from "@/lib/authz/ingestion-events";

type ReadwiseProgressDialogProps = {
  /** The sync to follow; null keeps the dialog closed. */
  ingestionEventId: string | null;
  onClose: () => void;
  /** How often to ask for progress while the sync runs. */
  pollIntervalMs?: number;
};

const DEFAULT_POLL_MS = 2000;
const number = (n: number) => n.toLocaleString("en-US");

function Count({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <div className="font-serif text-3xl font-bold">{number(value)}</div>
      <div className="text-ink-secondary text-sm">{label}</div>
    </div>
  );
}

/**
 * Live counts for one Readwise sync (the first import or "Sync now"). Polls
 * until the sync ends; closing the dialog doesn't stop the import.
 */
export function ReadwiseProgressDialog({
  ingestionEventId,
  onClose,
  pollIntervalMs = DEFAULT_POLL_MS,
}: ReadwiseProgressDialogProps) {
  const router = useRouter();
  const [progress, setProgress] = useState<SyncProgress | null>(null);

  useEffect(() => {
    if (!ingestionEventId) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function tick() {
      let next: SyncProgress | null = null;
      try {
        next = await getSyncProgressAction(ingestionEventId!);
      } catch {
        // A blip on one poll must not freeze the counts: try again next tick.
      }
      if (cancelled) return;
      if (next) setProgress(next);
      const ended = next?.status === "completed" || next?.status === "failed";
      if (ended) {
        // The Readwise row and Recent syncs now have a finished sync to show.
        router.refresh();
        return;
      }
      timer = setTimeout(() => void tick(), pollIntervalMs);
    }
    void tick();

    return () => {
      cancelled = true;
      clearTimeout(timer);
      setProgress(null);
    };
  }, [ingestionEventId, router, pollIntervalMs]);

  const failedSync = progress?.status === "failed";
  const finished = progress?.status === "completed";

  return (
    <ReadwiseDialog
      open={ingestionEventId !== null}
      onClose={onClose}
      title={
        failedSync
          ? "Import failed"
          : finished
            ? "Import complete"
            : "Importing from Readwise"
      }
      footer={
        <button type="button" onClick={onClose} className={primaryButton}>
          {finished || failedSync ? "Done" : "Close"}
        </button>
      }
    >
      <div className="flex gap-8" aria-live="polite">
        <Count label="Imported" value={progress?.imported ?? 0} />
        <Count
          label="Already in library"
          value={progress?.alreadyInLibrary ?? 0}
        />
        {progress && progress.failed > 0 ? (
          <Count label="Failed" value={progress.failed} />
        ) : null}
      </div>
      {failedSync ? (
        <p role="alert" className="text-type-event mt-4 text-sm">
          {progress?.error ?? "The sync failed."} What was already imported
          stays; the next sync picks up where this one stopped.
        </p>
      ) : (
        <p className="text-ink-secondary mt-4 text-sm">
          {finished
            ? "New highlights are now being researched. You can follow them in Recent syncs."
            : "You can close this. The import keeps running and shows up in Recent syncs."}
        </p>
      )}
    </ReadwiseDialog>
  );
}
