/**
 * Runs a Readwise sync for one user, in-process: books only, the N most recent
 * highlights, skipping any already in the library, then (unless --no-process)
 * the insight pipeline on the new ones. Spends LLM credits on every new
 * highlight, so start small.
 *
 *   pnpm readwise:sync --user <profile-id> [--book <title or Readwise id>]
 *                      [--limit N] [--no-process] [--concurrency N]
 *
 * --book   only that book (a Readwise book id, or part of its title)
 * --limit  how many of the most recent highlights to consider (default 100;
 *          with --book, the most recent of that book)
 *
 * Unlike the daily sync it ignores and does not move the sync cursor, so it
 * can be run any time without changing what the scheduled sync fetches.
 * Uses the user's stored (encrypted) Readwise connection.
 */
import "dotenv/config";
import { parseArgs } from "node:util";

import { listPendingHighlightIdsForEvent } from "@/lib/authz/highlights";
import { claimReadwiseSyncSlot } from "@/lib/authz/ingestion-events";
import { getProfileById } from "@/lib/authz/profiles";
import { READWISE_SYNC_LIMIT } from "@/lib/ingestion/readwise";
import {
  defaultReadwiseSteps,
  orchestrateReadwiseSync,
  type ReadwiseSyncSteps,
} from "@/lib/workflows/readwise-sync";

import { log } from "./lib/log.mjs";
import {
  DEFAULT_CONCURRENCY,
  processHighlightsInline,
} from "./lib/process-inline.mjs";
import { failOnSignal } from "./lib/fail-on-signal.mjs";
import { withRateLimitRetry } from "./lib/retry-rate-limit.mjs";

const USAGE =
  "Usage: pnpm readwise:sync --user <profile-id> [--book <title or Readwise id>] [--limit N] [--no-process] [--concurrency N]";

async function main() {
  const { values } = parseArgs({
    options: {
      user: { type: "string" },
      book: { type: "string" },
      limit: { type: "string", default: String(READWISE_SYNC_LIMIT) },
      "no-process": { type: "boolean", default: false },
      concurrency: { type: "string", default: String(DEFAULT_CONCURRENCY) },
    },
  });
  if (!values.user) throw new Error(USAGE);
  const limit = Number(values.limit);
  if (!Number.isInteger(limit) || limit < 1) {
    throw new Error(`--limit must be a positive whole number. ${USAGE}`);
  }

  if (values.book !== undefined && values.book.trim() === "") {
    throw new Error(`--book needs a title or a Readwise book id. ${USAGE}`);
  }

  const profile = await getProfileById(values.user);
  if (!profile) throw new Error(`No v3 profile with id ${values.user}`);

  const slot = await claimReadwiseSyncSlot(profile.id);
  if (!slot.ok) {
    throw new Error(
      slot.reason === "already_running"
        ? "A Readwise sync is already running for this user."
        : slot.reason === "needs_reconnect"
          ? "The Readwise token was rejected; reconnect it on the Sync page."
          : "This user hasn't connected Readwise.",
    );
  }
  log(`Ingestion event ${slot.event.id}`);
  log(
    `Syncing ${limit} most recent highlight(s)${values.book ? ` from "${values.book}"` : ""}…`,
  );

  const onWait = (ms: number) =>
    log(`Readwise rate limit: waiting ${Math.ceil(ms / 1000)}s…`);
  const steps: ReadwiseSyncSteps = {
    ...defaultReadwiseSteps,
    scanPage: withRateLimitRetry(defaultReadwiseSteps.scanPage, { onWait }),
    importPage: withRateLimitRetry(defaultReadwiseSteps.importPage, { onWait }),
    // The workflow runtime isn't available here: the pipeline runs inline below.
    startHighlightWorkflows: async () => 0,
  };

  // An interrupt during the import must not leave the event "processing": that
  // would block every Readwise sync for this user until the stale window passes.
  const guard = failOnSignal((signal) =>
    steps.fail({
      ingestionEventId: slot.event.id,
      message: `The CLI run was interrupted (${signal}).`,
    }),
  );
  let result;
  try {
    result = await orchestrateReadwiseSync(
      {
        ingestionEventId: slot.event.id,
        userId: profile.id,
        limit,
        book: values.book,
        ignoreCursor: true,
      },
      steps,
    );
  } finally {
    guard.release();
  }
  const pending = await listPendingHighlightIdsForEvent(slot.event.id);
  log(
    `Import complete: ${result.highlightsFound} highlight(s) considered, ${pending.length} new and awaiting processing.`,
  );

  if (values["no-process"]) {
    log("--no-process set; skipping the insight pipeline.");
  } else {
    await processHighlightsInline(pending, Number(values.concurrency));
  }
}

main()
  .then(() => process.exit(process.exitCode ?? 0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
