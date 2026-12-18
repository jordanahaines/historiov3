import { and, desc, eq, inArray, lt, sql } from "drizzle-orm";

import { db } from "@/lib/db";
import { importConnections, ingestionEvents } from "@/lib/db/schema";

export type IngestionEvent = typeof ingestionEvents.$inferSelect;

export type NewIngestionEventInput = {
  userId: string;
  resendEmailId: string;
  fromAddress: string | null;
  subject: string | null;
};

/**
 * Records an inbound email once. A redelivered webhook (same Resend email id)
 * returns `created: false` and the caller must not start a second workflow.
 */
export async function createIngestionEventIfNew(
  input: NewIngestionEventInput,
): Promise<{ event: IngestionEvent; created: boolean }> {
  const [inserted] = await db
    .insert(ingestionEvents)
    .values({ ...input, source: "kindle_scribe" })
    .onConflictDoNothing({ target: ingestionEvents.resendEmailId })
    .returning();
  if (inserted) return { event: inserted, created: true };

  const [existing] = await db
    .select()
    .from(ingestionEvents)
    .where(eq(ingestionEvents.resendEmailId, input.resendEmailId))
    .limit(1);
  if (!existing) throw new Error("Ingestion event vanished after conflict");
  return { event: existing, created: false };
}

/** For CLIs that import a local PDF with no email behind it. */
export async function createManualIngestionEvent(
  userId: string,
  subject: string,
): Promise<IngestionEvent> {
  const [event] = await db
    .insert(ingestionEvents)
    .values({ userId, source: "kindle_scribe", subject })
    .returning();
  return event;
}

export async function getIngestionEvent(
  id: string,
): Promise<IngestionEvent | null> {
  const [event] = await db
    .select()
    .from(ingestionEvents)
    .where(eq(ingestionEvents.id, id))
    .limit(1);
  return event ?? null;
}

export type IngestionEventPatch = Partial<
  Pick<
    IngestionEvent,
    | "status"
    | "attachmentPath"
    | "bookId"
    | "highlightsFound"
    | "highlightsNew"
    | "error"
    | "completedAt"
  >
>;

export async function updateIngestionEvent(
  id: string,
  patch: IngestionEventPatch,
): Promise<void> {
  await db.update(ingestionEvents).set(patch).where(eq(ingestionEvents.id, id));
}

/**
 * Removes an event whose workflow never started, so a webhook retry is treated
 * as a fresh delivery. Only ever called before any highlight references it.
 */
export async function deleteIngestionEvent(id: string): Promise<void> {
  await db.delete(ingestionEvents).where(eq(ingestionEvents.id, id));
}

export const RECENT_SYNCS_LIMIT = 50;

export type RecentSync = {
  id: string;
  /** ISO timestamp the email arrived. */
  at: string;
  source: IngestionEvent["source"];
  status: IngestionEvent["status"];
  bookTitle: string | null;
  highlightCount: number;
  failedCount: number;
  /** Highlights still pending or contextualized, i.e. not yet researched, discarded or failed. */
  inProgressCount: number;
  /** Insights first created from this sync's highlights. */
  newInsightCount: number;
  /** Other insights this sync's highlights matched, counted once per insight. */
  dedupedInsightCount: number;
};

/**
 * The viewer's most recent syncs, newest first, with per-sync counts derived
 * from the highlights each sync imported (no stored counters, no dependence on
 * `user_books.status`). An insight is "new" for a sync when its earliest
 * `insight_highlights` row belongs to one of that sync's highlights; every
 * other insight those highlights link to is "de-duplicated". Insights are
 * counted once each, whatever their status.
 */
export async function listRecentSyncs(
  viewerId: string,
  limit: number = RECENT_SYNCS_LIMIT,
): Promise<RecentSync[]> {
  const rows = await db.execute<{
    id: string;
    at: string;
    source: IngestionEvent["source"];
    status: IngestionEvent["status"];
    book_title: string | null;
    highlight_count: number;
    failed_count: number;
    in_progress_count: number;
    new_count: number;
    deduped_count: number;
  }>(sql`
    with ev as (
      select * from v3.ingestion_events
      where user_id = ${viewerId}
      order by created_at desc, id desc
      limit ${limit}
    ),
    links as (
      select h.ingestion_event_id as event_id, ih.insight_id
      from v3.highlights h
      join v3.insight_highlights ih on ih.highlight_id = h.id
      join v3.insights i on i.id = ih.insight_id and i.user_id = ${viewerId}
      where h.user_id = ${viewerId}
        and h.ingestion_event_id in (select id from ev)
      group by h.ingestion_event_id, ih.insight_id
    ),
    first_link as (
      select distinct on (ih.insight_id)
        ih.insight_id, h.ingestion_event_id as event_id
      from v3.insight_highlights ih
      join v3.highlights h on h.id = ih.highlight_id
      where ih.insight_id in (select insight_id from links)
      order by ih.insight_id, ih.created_at, ih.id
    )
    select ev.id,
      to_char(ev.created_at at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as at,
      ev.source, ev.status, b.title as book_title,
      (select count(*)::int from v3.highlights h
         where h.ingestion_event_id = ev.id and h.user_id = ${viewerId}) as highlight_count,
      (select count(*)::int from v3.highlights h
         where h.ingestion_event_id = ev.id and h.user_id = ${viewerId}
           and h.status = 'failed') as failed_count,
      (select count(*)::int from v3.highlights h
         where h.ingestion_event_id = ev.id and h.user_id = ${viewerId}
           and h.status in ('pending', 'contextualized')) as in_progress_count,
      (select count(*)::int from links l
         join first_link f on f.insight_id = l.insight_id
         where l.event_id = ev.id and f.event_id = ev.id) as new_count,
      (select count(*)::int from links l
         join first_link f on f.insight_id = l.insight_id
         where l.event_id = ev.id and f.event_id is distinct from ev.id) as deduped_count
    from ev
    left join v3.books b on b.id = ev.book_id
    order by ev.created_at desc, ev.id desc
  `);
  return Array.from(rows).map((row) => ({
    id: row.id,
    at: row.at,
    source: row.source,
    status: row.status,
    bookTitle: row.book_title,
    highlightCount: row.highlight_count,
    failedCount: row.failed_count,
    inProgressCount: row.in_progress_count,
    newInsightCount: row.new_count,
    dedupedInsightCount: row.deduped_count,
  }));
}

/** When the viewer's most recent completed import finished, or null if none has. */
export async function getLastImportAt(viewerId: string): Promise<Date | null> {
  const rows = await db.execute<{ last: Date | string | null }>(sql`
    select max(completed_at) as last from v3.ingestion_events
    where user_id = ${viewerId} and status = 'completed'
  `);
  const last = Array.from(rows)[0]?.last;
  return last ? new Date(last) : null;
}

/**
 * A Readwise sync with no progress for this long is treated as dead (its
 * workflow was lost). Measured from the event's last update, which every
 * imported page bumps, so a long rate-limited first import is never mistaken
 * for a dead one.
 */
export const READWISE_SYNC_STALE_AFTER_MS = 3 * 60 * 60 * 1000;

export type ReadwiseSlot =
  | { ok: true; event: IngestionEvent }
  | {
      ok: false;
      reason: "not_connected" | "needs_reconnect" | "already_running";
      ingestionEventId?: string;
    };

/**
 * Claims the viewer's one Readwise sync slot: only one sync runs per user at a
 * time. Under a per-user advisory lock it fails a sync that has been "running"
 * far too long, refuses if another is really running, and otherwise records a
 * new `readwise` ingestion event (no email id) for the caller to start.
 */
export async function claimReadwiseSyncSlot(
  userId: string,
): Promise<ReadwiseSlot> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${`readwise-sync:${userId}`}, 0))`,
    );

    const [connection] = await tx
      .select({ status: importConnections.status })
      .from(importConnections)
      .where(
        and(
          eq(importConnections.userId, userId),
          eq(importConnections.source, "readwise"),
        ),
      )
      .limit(1);
    if (!connection) return { ok: false, reason: "not_connected" } as const;
    if (connection.status !== "active") {
      return { ok: false, reason: "needs_reconnect" } as const;
    }

    const cutoff = new Date(Date.now() - READWISE_SYNC_STALE_AFTER_MS);
    await tx
      .update(ingestionEvents)
      .set({
        status: "failed",
        error: "The sync did not finish and was abandoned.",
        completedAt: new Date(),
      })
      .where(
        and(
          eq(ingestionEvents.userId, userId),
          eq(ingestionEvents.source, "readwise"),
          inArray(ingestionEvents.status, ["received", "processing"]),
          lt(ingestionEvents.updatedAt, cutoff),
        ),
      );

    const [running] = await tx
      .select({ id: ingestionEvents.id })
      .from(ingestionEvents)
      .where(
        and(
          eq(ingestionEvents.userId, userId),
          eq(ingestionEvents.source, "readwise"),
          inArray(ingestionEvents.status, ["received", "processing"]),
        ),
      )
      .limit(1);
    if (running) {
      return {
        ok: false,
        reason: "already_running",
        ingestionEventId: running.id,
      } as const;
    }

    const [event] = await tx
      .insert(ingestionEvents)
      .values({ userId, source: "readwise", subject: "Readwise sync" })
      .returning();
    return { ok: true, event } as const;
  });
}

/** The viewer's most recent Readwise sync, for the Sources row. */
export async function getLatestReadwiseSync(
  viewerId: string,
): Promise<{ id: string; at: string } | null> {
  const [row] = await db
    .select({ id: ingestionEvents.id, createdAt: ingestionEvents.createdAt })
    .from(ingestionEvents)
    .where(
      and(
        eq(ingestionEvents.userId, viewerId),
        eq(ingestionEvents.source, "readwise"),
      ),
    )
    .orderBy(desc(ingestionEvents.createdAt), desc(ingestionEvents.id))
    .limit(1);
  return row ? { id: row.id, at: row.createdAt.toISOString() } : null;
}

/** Live progress of one of the viewer's syncs, for the import dialog. */
export type SyncProgress = {
  status: IngestionEvent["status"];
  error: string | null;
  found: number;
  imported: number;
  alreadyInLibrary: number;
  failed: number;
};

export async function getSyncProgressForViewer(
  viewerId: string,
  ingestionEventId: string,
): Promise<SyncProgress | null> {
  const [event] = await db
    .select()
    .from(ingestionEvents)
    .where(
      and(
        eq(ingestionEvents.id, ingestionEventId),
        eq(ingestionEvents.userId, viewerId),
      ),
    )
    .limit(1);
  if (!event) return null;
  const rows = await db.execute<{ total: number; failed: number }>(sql`
    select count(*)::int as total,
           count(*) filter (where status = 'failed')::int as failed
    from v3.highlights
    where ingestion_event_id = ${ingestionEventId} and user_id = ${viewerId}
  `);
  const { total, failed } = Array.from(rows)[0] ?? { total: 0, failed: 0 };
  return {
    status: event.status,
    error: event.error,
    found: event.highlightsFound,
    imported: total,
    alreadyInLibrary: Math.max(event.highlightsFound - total, 0),
    failed,
  };
}
