import { FatalError, RetryableError } from "workflow";

import { countHighlightsForEvent } from "@/lib/authz/highlights";
import {
  getReadwiseConnectionForSync,
  markReadwiseNeedsReconnect,
  markReadwiseSynced,
} from "@/lib/authz/import-connections";
import { updateIngestionEvent } from "@/lib/authz/ingestion-events";
import { importReadwiseSource } from "@/lib/authz/readwise-import";
import {
  createReadwiseClient,
  mapExportSource,
  ReadwiseAuthError,
  ReadwiseRateLimitError,
  selectMostRecent,
  type ExportPage,
  type RecentCandidate,
} from "@/lib/ingestion/readwise";

export type BeginSyncResult = {
  /** Only fetch what changed after this (null on the first sync). */
  updatedAfter: string | null;
  /** When this sync began; becomes the next sync's `updatedAfter` on success. */
  startedAt: string;
};

export type ExportPageResult = {
  nextCursor: string | null;
  /** Running totals for the whole sync, so a retried page can't double count. */
  found: number;
};

/** Marks the event processing and reads where the last successful sync left off. */
export async function beginReadwiseSync(input: {
  ingestionEventId: string;
  userId: string;
  /** Fetch everything, not just what changed since the last sync (manual runs). */
  ignoreCursor?: boolean;
}): Promise<BeginSyncResult> {
  "use step";

  const connection = await getReadwiseConnectionForSync(input.userId);
  if (!connection || connection.status !== "active") {
    throw new FatalError("Readwise isn't connected");
  }
  await updateIngestionEvent(input.ingestionEventId, { status: "processing" });
  return {
    updatedAfter: input.ignoreCursor
      ? null
      : (connection.lastSyncedAt?.toISOString() ?? null),
    startedAt: new Date().toISOString(),
  };
}

/**
 * One export page from Readwise. A rate limit retries after the delay Readwise
 * states; a rejected token pauses the connection and ends the sync.
 */
async function fetchPage(input: {
  userId: string;
  cursor: string | null;
  updatedAfter: string | null;
}): Promise<ExportPage> {
  const connection = await getReadwiseConnectionForSync(input.userId);
  if (!connection) throw new FatalError("Readwise isn't connected");

  const client = createReadwiseClient(connection.token);
  try {
    return await client.fetchExportPage({
      updatedAfter: input.updatedAfter ? new Date(input.updatedAfter) : null,
      cursor: input.cursor,
    });
  } catch (error) {
    if (error instanceof ReadwiseRateLimitError) {
      throw new RetryableError(error.message, {
        retryAfter: error.retryAfterSeconds * 1000,
      });
    }
    if (error instanceof ReadwiseAuthError) {
      await markReadwiseNeedsReconnect(
        input.userId,
        "Readwise rejected your access token. Reconnect to resume syncing.",
      );
      throw new FatalError("Readwise rejected the access token");
    }
    throw error;
  }
}

export type ScanPageResult = {
  nextCursor: string | null;
  /** The most recent highlights seen so far (at most `limit`): ids and dates only. */
  recent: RecentCandidate[];
};

/**
 * Pass 1: reads one export page and folds its highlights into the running
 * list of the `limit` most recent. Writes nothing and returns only ids and
 * dates, so a long history costs API reads, not database writes or model calls.
 */
export async function scanReadwiseExportPage(input: {
  userId: string;
  cursor: string | null;
  updatedAfter: string | null;
  book?: string;
  limit: number;
  recent: RecentCandidate[];
}): Promise<ScanPageResult> {
  "use step";

  const page = await fetchPage(input);
  const seen = page.sources.flatMap((source) => {
    const mapped = mapExportSource(source, { book: input.book });
    return (mapped?.highlights ?? []).map((h) => ({
      id: h.externalId,
      at: h.annotatedAt?.toISOString() ?? null,
    }));
  });
  return {
    nextCursor: page.nextCursor,
    recent: selectMostRecent(input.recent, seen, input.limit),
  };
}
scanReadwiseExportPage.maxRetries = 30;

/**
 * Pass 2: reads one export page and writes the books, refs and new highlights
 * for the selected ids only (the most recent, from the scan). Returns only a
 * cursor and counts, never highlight text (step results are persisted).
 * Highlights already in the library are skipped, never reprocessed.
 */
export async function importReadwiseExportPage(input: {
  ingestionEventId: string;
  userId: string;
  cursor: string | null;
  updatedAfter: string | null;
  foundSoFar: number;
  book?: string;
  highlightIds: string[];
}): Promise<ExportPageResult> {
  "use step";

  const page = await fetchPage(input);
  const highlightIds = new Set(input.highlightIds);

  let found = input.foundSoFar;
  for (const source of page.sources) {
    const mapped = mapExportSource(source, { book: input.book, highlightIds });
    if (!mapped) continue;
    const summary = await importReadwiseSource(
      input.userId,
      input.ingestionEventId,
      mapped,
    );
    found += summary.found;
  }

  // Absolute values (not increments), so a retried page is harmless.
  await updateIngestionEvent(input.ingestionEventId, {
    highlightsFound: found,
    highlightsNew: await countHighlightsForEvent(input.ingestionEventId),
  });
  return { nextCursor: page.nextCursor, found };
}
// Rate limits can repeat on a long first import: keep retrying.
importReadwiseExportPage.maxRetries = 30;

export async function completeReadwiseSync(input: {
  ingestionEventId: string;
  userId: string;
  startedAt: string;
  found: number;
  /** False for manual runs: they must not move the scheduled sync's cursor. */
  advanceCursor?: boolean;
}): Promise<void> {
  "use step";

  await updateIngestionEvent(input.ingestionEventId, {
    status: "completed",
    bookId: null,
    highlightsFound: input.found,
    highlightsNew: await countHighlightsForEvent(input.ingestionEventId),
    completedAt: new Date(),
  });
  if (input.advanceCursor !== false) {
    await markReadwiseSynced(input.userId, new Date(input.startedAt));
  }
}

export async function failReadwiseSync(input: {
  ingestionEventId: string;
  message: string;
}): Promise<void> {
  "use step";

  await updateIngestionEvent(input.ingestionEventId, {
    status: "failed",
    error: input.message.slice(0, 2000),
    completedAt: new Date(),
  });
}
