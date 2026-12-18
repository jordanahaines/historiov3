"use client";

import { Switch } from "@heroui/react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

import {
  getReadwiseCountsAction,
  replaceReadwiseTokenAction,
  updateReadwiseSettingsAction,
} from "@/app/(app)/sync/readwise-actions";
import {
  fieldInput,
  primaryButton,
  secondaryButton,
} from "@/components/sync/button-styles";
import { ReadwiseDialog } from "@/components/sync/ReadwiseDialog";
import { ReadwiseKindList } from "@/components/sync/ReadwiseKindList";
import {
  READWISE_CATEGORIES,
  type CategoryCounts,
  type ReadwiseCategory,
} from "@/lib/ingestion/readwise";

type ReadwiseSettingsDialogProps = {
  open: boolean;
  onClose: () => void;
  kinds: string[];
  dailySync: boolean;
  /** Why the connection needs reconnecting, when it does. */
  reconnectReason?: string | null;
};

function asCategories(kinds: string[]): ReadwiseCategory[] {
  return READWISE_CATEGORIES.filter((kind) => kinds.includes(kind));
}

/**
 * Change kinds, toggle daily sync, or replace the token (also the Reconnect
 * flow). Mount it only while open so its fields start from the saved settings.
 */
export function ReadwiseSettingsDialog({
  open,
  onClose,
  kinds: savedKinds,
  dailySync: savedDailySync,
  reconnectReason = null,
}: ReadwiseSettingsDialogProps) {
  const router = useRouter();
  const [counts, setCounts] = useState<CategoryCounts | null>(null);
  const [kinds, setKinds] = useState(() => asCategories(savedKinds));
  const [dailySync, setDailySync] = useState(savedDailySync);
  const [token, setToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void getReadwiseCountsAction().then((result) => {
      if (!cancelled && result.ok) setCounts(result.counts);
    });
    return () => {
      cancelled = true;
    };
  }, [open]);

  function close() {
    setToken("");
    onClose();
  }

  function save() {
    setError(null);
    setNotice(null);
    startTransition(async () => {
      const result = await updateReadwiseSettingsAction({ kinds, dailySync });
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
            disabled={pending || kinds.length === 0}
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
      <ReadwiseKindList counts={counts} selected={kinds} onChange={setKinds} />
      {kinds.length === 0 ? (
        <p role="alert" className="text-type-event mt-2 text-sm">
          Select at least one kind.
        </p>
      ) : null}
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
