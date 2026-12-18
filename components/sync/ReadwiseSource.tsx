"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import {
  disconnectReadwiseAction,
  syncReadwiseNowAction,
} from "@/app/(app)/sync/readwise-actions";
import {
  linkButton,
  primaryButton,
  secondaryButton,
} from "@/components/sync/button-styles";
import { ReadwiseProgressDialog } from "@/components/sync/ReadwiseProgressDialog";
import { ReadwiseSettingsDialog } from "@/components/sync/ReadwiseSettingsDialog";
import { ReadwiseWizard } from "@/components/sync/ReadwiseWizard";
import { SourceIcon } from "@/components/sync/SourceIcon";
import type { ConnectionSummary } from "@/lib/authz/import-connections";
import { formatSyncDateTime } from "@/lib/library/format-date";

/** The viewer's most recent Readwise sync, as the row shows it (no token, no highlight text). */
export type ReadwiseLastSync = {
  /** ISO timestamp the sync started. */
  at: string;
  status: "received" | "processing" | "completed" | "failed";
  error: string | null;
  imported: number;
  alreadyInLibrary: number;
};

type ReadwiseSourceProps = {
  connection: ConnectionSummary | null;
  lastSync: ReadwiseLastSync | null;
};

function lastSyncText(sync: ReadwiseLastSync | null): string {
  if (!sync) return "no sync yet";
  if (sync.status === "received" || sync.status === "processing") {
    return `syncing since ${formatSyncDateTime(sync.at)}`;
  }
  return `last sync ${formatSyncDateTime(sync.at)} · ${sync.imported} new, ${sync.alreadyInLibrary} already in library`;
}

/** The Readwise row of Sources: connect, status, Sync now, Settings, Disconnect or Reconnect. */
export function ReadwiseSource({ connection, lastSync }: ReadwiseSourceProps) {
  const router = useRouter();
  const [wizardOpen, setWizardOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [progressEventId, setProgressEventId] = useState<string | null>(null);
  const [confirmingDisconnect, setConfirmingDisconnect] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function syncNow() {
    setError(null);
    startTransition(async () => {
      const result = await syncReadwiseNowAction();
      if (result.ok) setProgressEventId(result.ingestionEventId);
      else setError(result.error);
    });
  }

  function disconnect() {
    setError(null);
    startTransition(async () => {
      const result = await disconnectReadwiseAction();
      if (result.ok) {
        setConfirmingDisconnect(false);
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  }

  const needsReconnect = connection?.status === "needs_reconnect";
  const syncFailed = lastSync?.status === "failed";

  let subline: React.ReactNode;
  if (!connection) {
    subline = <span className="text-ink-muted">Not connected</span>;
  } else if (needsReconnect) {
    subline = (
      <span className="text-type-event">
        {connection.statusReason ?? "Readwise needs to be reconnected."}
      </span>
    );
  } else {
    subline = (
      <>
        <span className="text-ink-secondary">
          {`Active · synced ${connection.dailySync ? "daily" : "manually"} · ${lastSyncText(lastSync)}`}
        </span>
        {syncFailed && lastSync?.error ? (
          <span className="text-type-event block">
            Last sync failed: {lastSync.error}
          </span>
        ) : null}
      </>
    );
  }

  return (
    <li className="py-3">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <SourceIcon source="readwise" />
          <div>
            <div>Readwise</div>
            <div className="text-sm">{subline}</div>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          {!connection ? (
            <button
              type="button"
              onClick={() => setWizardOpen(true)}
              className={primaryButton}
            >
              Connect
            </button>
          ) : needsReconnect ? (
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className={linkButton}
            >
              Reconnect
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={pending}
                onClick={syncNow}
                className={secondaryButton}
              >
                Sync now
              </button>
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className={linkButton}
              >
                Settings
              </button>
            </>
          )}
          {connection && !confirmingDisconnect ? (
            <button
              type="button"
              onClick={() => setConfirmingDisconnect(true)}
              className={`${linkButton} text-ink-secondary`}
            >
              Disconnect
            </button>
          ) : null}
        </div>
      </div>

      {confirmingDisconnect ? (
        <div
          role="alertdialog"
          aria-label="Disconnect Readwise"
          className="mt-3 text-sm"
        >
          <p>
            Disconnect Readwise? Your stored token is deleted and syncing stops.
            Highlights, books and insights already imported stay.
          </p>
          <div className="mt-2 flex gap-4">
            <button
              type="button"
              disabled={pending}
              onClick={disconnect}
              className="text-link underline-offset-2 hover:underline disabled:opacity-50"
            >
              {pending ? "Disconnecting…" : "Yes, disconnect"}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => setConfirmingDisconnect(false)}
              className="text-ink-secondary underline-offset-2 hover:underline"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="text-type-event mt-2 text-sm">
          {error}
        </p>
      ) : null}

      <ReadwiseWizard
        open={wizardOpen}
        onClose={() => setWizardOpen(false)}
        onImportStarted={(eventId) => {
          setProgressEventId(eventId);
          router.refresh();
        }}
      />
      {connection && settingsOpen ? (
        <ReadwiseSettingsDialog
          open
          onClose={() => setSettingsOpen(false)}
          kinds={connection.kinds}
          dailySync={connection.dailySync}
          reconnectReason={
            needsReconnect
              ? (connection.statusReason ?? "Readwise needs to be reconnected.")
              : null
          }
        />
      ) : null}
      <ReadwiseProgressDialog
        ingestionEventId={progressEventId}
        onClose={() => setProgressEventId(null)}
      />
    </li>
  );
}
