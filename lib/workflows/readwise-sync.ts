import {
  completeReadwiseSync,
  beginReadwiseSync,
  failReadwiseSync,
  importReadwiseExportPage,
  type BeginSyncResult,
  type ExportPageResult,
} from "./steps/readwise-sync-steps";
import { startHighlightWorkflows } from "./steps/ingest-steps";

export type ReadwiseSyncInput = { ingestionEventId: string; userId: string };

export type ReadwiseSyncResult = {
  ingestionEventId: string;
  highlightsFound: number;
  highlightWorkflowsStarted: number;
};

export type ReadwiseSyncSteps = {
  begin: (input: ReadwiseSyncInput) => Promise<BeginSyncResult>;
  importPage: (
    input: ReadwiseSyncInput & {
      cursor: string | null;
      updatedAfter: string | null;
      foundSoFar: number;
    },
  ) => Promise<ExportPageResult>;
  startHighlightWorkflows: (ingestionEventId: string) => Promise<number>;
  complete: (
    input: ReadwiseSyncInput & { startedAt: string; found: number },
  ) => Promise<void>;
  fail: (input: { ingestionEventId: string; message: string }) => Promise<void>;
};

export const defaultReadwiseSteps: ReadwiseSyncSteps = {
  begin: beginReadwiseSync,
  importPage: importReadwiseExportPage,
  startHighlightWorkflows,
  complete: completeReadwiseSync,
  fail: failReadwiseSync,
};

/**
 * Durable Readwise sync for one user: import the export page by page (each
 * step writes rows and returns only a cursor and counts), then start a
 * per-highlight workflow for every new `pending` highlight, as the email
 * import does. A failure that survives the retries marks the event `failed`;
 * what was already imported stays, and the next sync resumes without
 * duplicates. Only one sync per user runs at a time (see
 * `claimReadwiseSyncSlot`).
 *
 * Start with `start(readwiseSyncWorkflow, [input])` from `workflow/api`.
 */
export async function readwiseSyncWorkflow(
  input: ReadwiseSyncInput,
): Promise<ReadwiseSyncResult> {
  "use workflow";

  return orchestrateReadwiseSync(input, defaultReadwiseSteps);
}

/** The sequencing, with steps injectable for tests. Pure orchestration. */
export async function orchestrateReadwiseSync(
  input: ReadwiseSyncInput,
  steps: ReadwiseSyncSteps,
): Promise<ReadwiseSyncResult> {
  try {
    const { updatedAfter, startedAt } = await steps.begin(input);

    let cursor: string | null = null;
    let found = 0;
    do {
      const page: ExportPageResult = await steps.importPage({
        ...input,
        cursor,
        updatedAfter,
        foundSoFar: found,
      });
      found = page.found;
      cursor = page.nextCursor;
    } while (cursor);

    const started = await steps.startHighlightWorkflows(input.ingestionEventId);
    await steps.complete({ ...input, startedAt, found });
    return {
      ingestionEventId: input.ingestionEventId,
      highlightsFound: found,
      highlightWorkflowsStarted: started,
    };
  } catch (error) {
    await steps.fail({
      ingestionEventId: input.ingestionEventId,
      message: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }
}
