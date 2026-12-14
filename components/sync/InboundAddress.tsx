"use client";

import { useState, useTransition } from "react";

import type { RegenerateResult } from "@/app/(app)/sync/actions";

type InboundAddressProps = {
  address: string | null;
  regenerate: () => Promise<RegenerateResult>;
};

/** The viewer's inbound address with Copy and a confirmed Regenerate. */
export function InboundAddress({ address, regenerate }: InboundAddressProps) {
  const [current, setCurrent] = useState(address);
  const [copied, setCopied] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (!current) {
    return (
      <p className="text-ink-secondary">
        Your inbound address isn&apos;t available yet.
      </p>
    );
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(current ?? "");
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Couldn't copy. Select the address and copy it by hand.");
    }
  }

  function confirmRegenerate() {
    setError(null);
    startTransition(async () => {
      const result = await regenerate();
      if (result.ok) {
        setCurrent(result.address);
        setConfirming(false);
      } else {
        setError(result.error);
      }
    });
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-4">
        <code
          data-testid="inbound-address"
          className="border-ink min-w-0 flex-1 border-b py-1.5 font-mono text-sm break-all"
        >
          {current}
        </code>
        <button
          type="button"
          onClick={() => void copy()}
          className="bg-ink text-paper focus-visible:outline-link px-4 py-2 text-sm focus-visible:outline-2"
        >
          {copied ? "Copied" : "Copy address"}
        </button>
      </div>
      <p className="text-ink-secondary mt-2 text-sm">
        Email your Kindle Scribe notebook to this address.
      </p>
      {confirming ? (
        <div
          role="alertdialog"
          aria-label="Regenerate address"
          className="mt-3 text-sm"
        >
          <p>
            Regenerate your address? The old address stops working immediately.
          </p>
          <div className="mt-2 flex gap-4">
            <button
              type="button"
              disabled={pending}
              onClick={confirmRegenerate}
              className="text-link underline-offset-2 hover:underline disabled:opacity-50"
            >
              {pending ? "Regenerating…" : "Yes, regenerate"}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => setConfirming(false)}
              className="text-ink-secondary underline-offset-2 hover:underline"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="text-link mt-3 text-sm underline-offset-2 hover:underline"
        >
          Regenerate address
        </button>
      )}
      {error ? (
        <p role="alert" className="text-type-event mt-2 text-sm">
          {error}
        </p>
      ) : null}
    </div>
  );
}
