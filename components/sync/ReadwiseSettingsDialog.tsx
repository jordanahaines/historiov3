"use client";

import { Switch } from "@heroui/react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import {
  replaceReadwiseTokenAction,
  updateReadwiseSettingsAction,
} from "@/app/(app)/sync/readwise-actions";
import {
  fieldInput,
  primaryButton,
  secondaryButton,
} from "@/components/sync/button-styles";
import { READWISE_SYNC_LIMIT } from "@/lib/ingestion/readwise";
import { ReadwiseDialog } from "@/components/sync/ReadwiseDialog";

type ReadwiseSettingsDialogProps = {
  open: boolean;
  onClose: () => void;
  dailySync: boolean;
  /** Why the connection needs reconnecting, when it does. */
  reconnectReason?: string | null;
};

/**
 * Toggle daily sync, or replace the token (also the Reconnect
 * flow). Mount it only while open so its fields start from the saved settings.
 */
export function ReadwiseSettingsDialog({
  open,
  onClose,
  dailySync: savedDailySync,
  reconnectReason = null,
}: ReadwiseSettingsDialogProps) {
  const router = useRouter();
  const [dailySync, setDailySync] = useState(savedDailySync);
  const [token, setToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function close() {
    setToken("");
    onClose();
  }

  function save() {
    setError(null);
    setNotice(null);
    startTransition(async () => {
      const result = await updateReadwiseSettingsAction({ dailySync });
      if (result.ok) {
        router.refresh();
        close();
      } else {
        setError(result.error);
      }
    });
  }

  function replaceToken() {
    setError(null);
    setNotice(null);
    startTransition(async () => {
      const result = await replaceReadwiseTokenAction(token);
      if (result.ok) {
        setToken("");
        setNotice("Token replaced.");
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  }

  return (
    <ReadwiseDialog
      open={open}
      onClose={close}
      title={reconnectReason ? "Reconnect Readwise" : "Readwise settings"}
      footer={
        <>
          <button
            type="button"
            disabled={pending}
            onClick={close}
            className={secondaryButton}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={save}
            className={primaryButton}
          >
            {pending ? "Saving…" : "Save"}
          </button>
        </>
      }
    >
      {reconnectReason ? (
        <p role="alert" className="text-type-event mb-4 text-sm">
          {reconnectReason}
        </p>
      ) : null}
      <h3 className="mb-1 text-sm font-bold">Import</h3>
      <p className="text-ink-secondary mb-3 text-sm">
        Books only: each sync takes your {READWISE_SYNC_LIMIT} most recent
        Readwise highlights and skips any already in your library.
      </p>
      <Switch isSelected={dailySync} onChange={setDailySync} className="mt-4">
        <Switch.Control>
          <Switch.Thumb />
        </Switch.Control>
        <Switch.Content>Keep in sync daily</Switch.Content>
      </Switch>

      <h3 className="mt-6 mb-1 text-sm font-bold">Access token</h3>
      <label htmlFor="readwise-new-token" className="sr-only">
        New access token
      </label>
      <div className="flex items-end gap-3">
        <input
          id="readwise-new-token"
          type="password"
          autoComplete="off"
          spellCheck={false}
          placeholder="Paste a new token"
          value={token}
          onChange={(event) => setToken(event.target.value)}
          className={fieldInput}
        />
        <button
          type="button"
          disabled={pending || token.trim().length === 0}
          onClick={replaceToken}
          className={`${secondaryButton} shrink-0`}
        >
          Replace token
        </button>
      </div>
      {notice ? (
        <p className="text-ink-secondary mt-2 text-sm">{notice}</p>
      ) : null}
      {error ? (
        <p role="alert" className="text-type-event mt-2 text-sm">
          {error}
        </p>
      ) : null}
    </ReadwiseDialog>
  );
}
