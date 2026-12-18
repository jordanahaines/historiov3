/**
 * Test-only variants of readwiseSyncWorkflow with fake steps (see
 * process-highlight-fixtures.ts for why).
 */
import {
  orchestrateReadwiseSync,
  type ReadwiseSyncSteps,
} from "../readwise-sync";

async function begin() {
  "use step";
  return {
    updatedAfter: "2026-01-01T00:00:00.000Z",
    startedAt: "2026-02-01T00:00:00.000Z",
  };
}
async function startHighlightWorkflows(): Promise<number> {
  "use step";
  return 5;
}
async function complete(): Promise<void> {
  "use step";
}
async function fail(): Promise<void> {
  "use step";
}

// The scan finds two recent highlights over two pages (cursor chain 1 -> end).
async function scanTwoPages(input: {
  cursor: string | null;
  recent: Array<{ id: string; at: string | null }>;
}) {
  "use step";
  return input.cursor === null
    ? { nextCursor: "1", recent: [{ id: "1", at: "2026-01-02T00:00:00Z" }] }
    : {
        nextCursor: null,
        recent: [...input.recent, { id: "2", at: "2026-01-01T00:00:00Z" }],
      };
}

// Nothing to import: no highlights in the export.
async function scanNothing() {
  "use step";
  return { nextCursor: null, recent: [] };
}

// Three pages of 2 highlights each; the cursor chain is 1 -> 2 -> end.
async function importThreePages(input: {
  cursor: string | null;
  foundSoFar: number;
}) {
  "use step";
  const next = input.cursor === null ? "1" : input.cursor === "1" ? "2" : null;
  return { nextCursor: next, found: input.foundSoFar + 2 };
}

// The second page is rate limited once: the runtime must retry the step.
async function importRateLimitedOnce(input: {
  cursor: string | null;
  foundSoFar: number;
}) {
  "use step";
  const { RetryableError, getStepMetadata } = await import("workflow");
  if (input.cursor === "1" && getStepMetadata().attempt === 1) {
    throw new RetryableError("Readwise rate limit; retry in 0s", {
      retryAfter: 10,
    });
  }
  const next = input.cursor === null ? "1" : null;
  return { nextCursor: next, found: input.foundSoFar + 2 };
}

// The token was revoked: fatal, no retries.
async function importRevoked(): Promise<{
  nextCursor: string | null;
  found: number;
}> {
  "use step";
  const { FatalError } = await import("workflow");
  throw new FatalError("Readwise rejected the access token");
}

const base: Omit<ReadwiseSyncSteps, "importPage"> = {
  begin,
  scanPage: scanTwoPages,
  startHighlightWorkflows,
  complete,
  fail,
};
const input = (id: string) => ({ ingestionEventId: id, userId: "u1" });

export async function paginatedSyncWorkflow(id: string) {
  "use workflow";
  return orchestrateReadwiseSync(input(id), {
    ...base,
    importPage: importThreePages,
  });
}

export async function rateLimitedSyncWorkflow(id: string) {
  "use workflow";
  return orchestrateReadwiseSync(input(id), {
    ...base,
    importPage: importRateLimitedOnce,
  });
}

export async function revokedTokenSyncWorkflow(id: string) {
  "use workflow";
  return orchestrateReadwiseSync(input(id), {
    ...base,
    importPage: importRevoked,
  });
}

export async function emptyExportSyncWorkflow(id: string) {
  "use workflow";
  return orchestrateReadwiseSync(input(id), {
    ...base,
    scanPage: scanNothing,
    importPage: importThreePages,
  });
}
