"use client";

import { Switch } from "@heroui/react";
import { useState, useTransition } from "react";

import {
  checkReadwiseTokenAction,
  connectReadwiseAction,
} from "@/app/(app)/sync/readwise-actions";
import {
  fieldInput,
  linkButton,
  primaryButton,
  secondaryButton,
} from "@/components/sync/button-styles";
import { ReadwiseDialog } from "@/components/sync/ReadwiseDialog";
import { ReadwiseKindList } from "@/components/sync/ReadwiseKindList";
import {
  READWISE_CATEGORIES,
  totalsForKinds,
  type CategoryCounts,
  type ReadwiseCategory,
} from "@/lib/ingestion/readwise";

type ReadwiseWizardProps = {
  open: boolean;
  onClose: () => void;
  /** The import started; the caller shows progress for this sync. */
  onImportStarted: (ingestionEventId: string) => void;
};

const number = (n: number) => n.toLocaleString("en-US");

/**
 * The Readwise setup wizard: token, kinds, then confirm and import. Nothing is
 * saved until the token has been validated, and the token only ever lives in
 * this component's state (cleared on close).
 */
export function ReadwiseWizard({
  open,
  onClose,
  onImportStarted,
}: ReadwiseWizardProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [token, setToken] = useState("");
  const [counts, setCounts] = useState<CategoryCounts | null>(null);
  const [kinds, setKinds] = useState<ReadwiseCategory[]>([
    ...READWISE_CATEGORIES,
  ]);
  const [dailySync, setDailySync] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function close() {
    setStep(1);
    setToken("");
    setCounts(null);
    setKinds([...READWISE_CATEGORIES]);
    setDailySync(true);
    setError(null);
    onClose();
  }

  function checkToken() {
    setError(null);
    startTransition(async () => {
      const result = await checkReadwiseTokenAction(token);
      if (result.ok) {
        setCounts(result.counts);
        setStep(2);
      } else {
        setError(result.error);
      }
    });
  }

  function startImport() {
    setError(null);
    startTransition(async () => {
      const result = await connectReadwiseAction({ token, kinds, dailySync });
      if (result.ok) {
        onImportStarted(result.ingestionEventId);
        close();
      } else {
        setError(result.error);
      }
    });
  }

  const totals = counts ? totalsForKinds(counts, kinds) : null;

  return (
    <ReadwiseDialog
      open={open}
      onClose={close}
      title={
        step === 1
          ? "Connect Readwise"
          : step === 2
            ? "What should we import?"
            : "Ready to import"
      }
      footer={
        <>
          <span className="text-ink-muted mr-auto text-sm">
            Step {step} of 3
          </span>
          {step > 1 ? (
            <button
              type="button"
              disabled={pending}
              onClick={() => setStep((step - 1) as 1 | 2)}
              className={secondaryButton}
            >
              Back
            </button>
          ) : null}
          {step === 1 ? (
            <button
              type="button"
              disabled={pending || token.trim().length === 0}
              onClick={checkToken}
              className={primaryButton}
            >
              {pending ? "Checking…" : "Check token"}
            </button>
          ) : step === 2 ? (
            <button
              type="button"
              disabled={kinds.length === 0}
              onClick={() => setStep(3)}
              className={primaryButton}
            >
              Continue
            </button>
          ) : (
            <button
              type="button"
              disabled={pending}
              onClick={startImport}
              className={primaryButton}
            >
              {pending ? "Starting…" : "Import highlights"}
            </button>
          )}
        </>
      }
    >
      {step === 1 ? (
        <div>
          <p className="text-ink-secondary text-sm">
            Paste your Readwise access token. We store it encrypted and use it
            only to read your highlights.
          </p>
          <label htmlFor="readwise-token" className="mt-4 block text-sm">
            Access token
          </label>
          <input
            id="readwise-token"
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={token}
            onChange={(event) => setToken(event.target.value)}
            className={fieldInput}
          />
          <a
            href="https://readwise.io/access_token"
            target="_blank"
            rel="noopener noreferrer"
            className={`${linkButton} mt-3 inline-block`}
          >
            Get your token from Readwise ↗
          </a>
        </div>
      ) : step === 2 ? (
        <div>
          <p className="text-ink-secondary mb-2 text-sm">
            Everything is selected by default. Pick at least one.
          </p>
          <ReadwiseKindList
            counts={counts}
            selected={kinds}
            onChange={setKinds}
          />
          {kinds.length === 0 ? (
            <p role="alert" className="text-type-event mt-2 text-sm">
              Select at least one kind to continue.
            </p>
          ) : null}
        </div>
      ) : (
        <div>
          <p>
            {totals
              ? `${number(totals.highlights)} ${totals.highlights === 1 ? "highlight" : "highlights"} from ${number(totals.sources)} ${totals.sources === 1 ? "source" : "sources"} will be considered.`
              : null}
          </p>
          <p className="text-ink-secondary mt-2 text-sm">
            New highlights are researched by AI and use credits. Highlights
            already in your library are skipped.
          </p>
          <Switch
            isSelected={dailySync}
            onChange={setDailySync}
            className="mt-4"
          >
            <Switch.Control>
              <Switch.Thumb />
            </Switch.Control>
            <Switch.Content>Keep in sync daily</Switch.Content>
          </Switch>
        </div>
      )}
      {error ? (
        <p role="alert" className="text-type-event mt-3 text-sm">
          {error}
        </p>
      ) : null}
    </ReadwiseDialog>
  );
}
