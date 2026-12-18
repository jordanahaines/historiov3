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
}): Promise<BeginSyncResult> {
  "use step";

  const connection = await getReadwiseConnectionForSync(input.userId);
  if (!connection || connection.status !== "active") {
    throw new FatalError("Readwise isn't connected");
  }
  await updateIngestionEvent(input.ingestionEventId, { status: "processing" });
  return {
    updatedAfter: connection.lastSyncedAt?.toISOString() ?? null,
    startedAt: new Date().toISOString(),
  };
}

/**
 * Fetches one export page and writes its books, refs and new highlights.
 * Returns only a cursor and counts, never highlight text (step results are
 * persisted). A rate limit retries after the delay Readwise states; a rejected
 * token pauses the connection and ends the sync.
 */
export async function importReadwiseExportPage(input: {
  ingestionEventId: string;
  userId: string;
  cursor: string | null;
  updatedAfter: string | null;
  foundSoFar: number;
}): Promise<ExportPageResult> {
  "use step";

  const connection = await getReadwiseConnectionForSync(input.userId);
  if (!connection) throw new FatalError("Readwise isn't connected");

  const client = createReadwiseClient(connection.token);
  let page;
  try {
    page = await client.fetchExportPage({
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

  let found = input.foundSoFar;
  for (const source of page.sources) {
    const mapped = mapExportSource(source, connection.kinds);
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
}): Promise<void> {
  "use step";

  await updateIngestionEvent(input.ingestionEventId, {
    status: "completed",
    bookId: null,
    highlightsFound: input.found,
    highlightsNew: await countHighlightsForEvent(input.ingestionEventId),
    completedAt: new Date(),
  });
  await markReadwiseSynced(input.userId, new Date(input.startedAt));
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
