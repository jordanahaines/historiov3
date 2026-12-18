import {
  READWISE_SYNC_LIMIT,
  type RecentCandidate,
} from "@/lib/ingestion/readwise";

import {
  completeReadwiseSync,
  beginReadwiseSync,
  failReadwiseSync,
  importReadwiseExportPage,
  scanReadwiseExportPage,
  type BeginSyncResult,
  type ExportPageResult,
  type ScanPageResult,
} from "./steps/readwise-sync-steps";
import { startHighlightWorkflows } from "./steps/ingest-steps";

export type ReadwiseSyncInput = {
  ingestionEventId: string;
  userId: string;
  /** Consider only this many of the most recent highlights (default 100). */
  limit?: number;
  /** Only this book: a Readwise book id or part of its title. */
  book?: string;
  /**
   * Manual runs (the CLI): fetch everything instead of what changed since the
   * last sync, and leave that sync cursor where it is.
   */
  ignoreCursor?: boolean;
};

export type ReadwiseSyncResult = {
  ingestionEventId: string;
  highlightsFound: number;
  highlightWorkflowsStarted: number;
};

export type ReadwiseSyncSteps = {
  begin: (input: ReadwiseSyncInput) => Promise<BeginSyncResult>;
  scanPage: (input: {
    userId: string;
    cursor: string | null;
    updatedAfter: string | null;
    book?: string;
    limit: number;
    recent: RecentCandidate[];
  }) => Promise<ScanPageResult>;
  importPage: (input: {
    ingestionEventId: string;
    userId: string;
    cursor: string | null;
    updatedAfter: string | null;
    foundSoFar: number;
    book?: string;
    highlightIds: string[];
  }) => Promise<ExportPageResult>;
  startHighlightWorkflows: (ingestionEventId: string) => Promise<number>;
  complete: (
    input: ReadwiseSyncInput & {
      startedAt: string;
      found: number;
      advanceCursor: boolean;
    },
  ) => Promise<void>;
  fail: (input: { ingestionEventId: string; message: string }) => Promise<void>;
};

export const defaultReadwiseSteps: ReadwiseSyncSteps = {
  begin: beginReadwiseSync,
  scanPage: scanReadwiseExportPage,
  importPage: importReadwiseExportPage,
  startHighlightWorkflows,
  complete: completeReadwiseSync,
  fail: failReadwiseSync,
};

/**
 * Durable Readwise sync for one user, books only, capped to the most recent
 * highlights. Pass 1 scans the export for the `limit` most recent highlights
 * (ids and dates only, nothing written); pass 2 imports just those, page by
 * page (each step writes rows and returns only a cursor and counts), skipping
 * any already in the library, so nothing is researched twice. Then start a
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

    const limit = input.limit ?? READWISE_SYNC_LIMIT;

    let scanCursor: string | null = null;
    let recent: RecentCandidate[] = [];
    do {
      const scanned: ScanPageResult = await steps.scanPage({
        userId: input.userId,
        cursor: scanCursor,
        updatedAfter,
        book: input.book,
        limit,
        recent,
      });
      recent = scanned.recent;
      scanCursor = scanned.nextCursor;
    } while (scanCursor);

    let cursor: string | null = null;
    let found = 0;
    if (recent.length > 0) {
      const highlightIds = recent.map((candidate) => candidate.id);
      do {
        const page: ExportPageResult = await steps.importPage({
          ingestionEventId: input.ingestionEventId,
          userId: input.userId,
          cursor,
          updatedAfter,
          foundSoFar: found,
          book: input.book,
          highlightIds,
        });
        found = page.found;
        cursor = page.nextCursor;
      } while (cursor);
    }

    const started = await steps.startHighlightWorkflows(input.ingestionEventId);
    await steps.complete({
      ...input,
      startedAt,
      found,
      advanceCursor: !input.ignoreCursor,
    });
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
