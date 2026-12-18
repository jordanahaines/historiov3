/**
 * A user's third-party import connections (Readwise). The access token is
 * stored encrypted and only decrypted here, for server-side syncs: nothing in
 * this file returns it to a caller that renders UI, and callers never log it.
 */
import { and, eq } from "drizzle-orm";

import { decryptSecret, encryptSecret } from "@/lib/crypto/secret-box";
import { db } from "@/lib/db";
import { importConnections } from "@/lib/db/schema";

const SOURCE = "readwise" as const;

/** What the UI may know about a connection: never the token. */
export type ConnectionSummary = {
  status: "active" | "needs_reconnect";
  statusReason: string | null;
  kinds: string[];
  dailySync: boolean;
  lastSyncedAt: Date | null;
};

export async function getReadwiseConnectionForViewer(
  viewerId: string,
): Promise<ConnectionSummary | null> {
  const [row] = await db
    .select({
      status: importConnections.status,
      statusReason: importConnections.statusReason,
      kinds: importConnections.kinds,
      dailySync: importConnections.dailySync,
      lastSyncedAt: importConnections.lastSyncedAt,
    })
    .from(importConnections)
    .where(
      and(
        eq(importConnections.userId, viewerId),
        eq(importConnections.source, SOURCE),
      ),
    )
    .limit(1);
  return row ?? null;
}

/** Saves (or replaces) the viewer's Readwise connection. Replacing a token keeps the sync cursor. */
export async function saveReadwiseConnection(
  userId: string,
  input: { token: string; kinds: string[]; dailySync: boolean },
): Promise<void> {
  const encryptedToken = encryptSecret(input.token);
  await db
    .insert(importConnections)
    .values({
      userId,
      source: SOURCE,
      encryptedToken,
      kinds: input.kinds,
      dailySync: input.dailySync,
    })
    .onConflictDoUpdate({
      target: [importConnections.userId, importConnections.source],
      set: {
        encryptedToken,
        kinds: input.kinds,
        dailySync: input.dailySync,
        status: "active",
        statusReason: null,
        // Possibly a different Readwise account: start over (re-fetching is
        // idempotent, nothing already imported is duplicated or re-researched).
        lastSyncedAt: null,
      },
    });
}

export async function updateReadwiseSettings(
  userId: string,
  input: { kinds: string[]; dailySync: boolean },
): Promise<boolean> {
  const [current] = await db
    .select({ kinds: importConnections.kinds })
    .from(importConnections)
    .where(
      and(
        eq(importConnections.userId, userId),
        eq(importConnections.source, SOURCE),
      ),
    )
    .limit(1);
  if (!current) return false;
  // Newly selected kinds have history before the cursor, so fetch from the
  // start again; removing kinds changes nothing.
  const addedKind = input.kinds.some((kind) => !current.kinds.includes(kind));
  const updated = await db
    .update(importConnections)
    .set(addedKind ? { ...input, lastSyncedAt: null } : input)
    .where(
      and(
        eq(importConnections.userId, userId),
        eq(importConnections.source, SOURCE),
      ),
    )
    .returning({ id: importConnections.id });
  return updated.length > 0;
}

/** Replaces only the token (after a revoked-token "Reconnect"), re-activating the connection. */
export async function replaceReadwiseToken(
  userId: string,
  token: string,
): Promise<boolean> {
  const updated = await db
    .update(importConnections)
    .set({
      encryptedToken: encryptSecret(token),
      status: "active",
      statusReason: null,
      // Possibly a different Readwise account: start over (idempotent).
      lastSyncedAt: null,
    })
    .where(
      and(
        eq(importConnections.userId, userId),
        eq(importConnections.source, SOURCE),
      ),
    )
    .returning({ id: importConnections.id });
  return updated.length > 0;
}

/** Deletes the stored token and stops syncing. Imported highlights, books and insights stay. */
export async function deleteReadwiseConnection(userId: string): Promise<void> {
  await db
    .delete(importConnections)
    .where(
      and(
        eq(importConnections.userId, userId),
        eq(importConnections.source, SOURCE),
      ),
    );
}

export type SyncConnection = {
  token: string;
  kinds: string[];
  lastSyncedAt: Date | null;
  status: "active" | "needs_reconnect";
};

/** For sync steps only: the decrypted token plus what to import. */
export async function getReadwiseConnectionForSync(
  userId: string,
): Promise<SyncConnection | null> {
  const [row] = await db
    .select()
    .from(importConnections)
    .where(
      and(
        eq(importConnections.userId, userId),
        eq(importConnections.source, SOURCE),
      ),
    )
    .limit(1);
  if (!row) return null;
  return {
    token: decryptSecret(row.encryptedToken),
    kinds: row.kinds,
    lastSyncedAt: row.lastSyncedAt,
    status: row.status,
  };
}

/** The token was revoked or failed: pause syncing until the user reconnects. */
export async function markReadwiseNeedsReconnect(
  userId: string,
  reason: string,
): Promise<void> {
  await db
    .update(importConnections)
    .set({ status: "needs_reconnect", statusReason: reason })
    .where(
      and(
        eq(importConnections.userId, userId),
        eq(importConnections.source, SOURCE),
      ),
    );
}

/** Next sync asks Readwise only for what changed after `syncedAt`. */
export async function markReadwiseSynced(
  userId: string,
  syncedAt: Date,
): Promise<void> {
  await db
    .update(importConnections)
    .set({ lastSyncedAt: syncedAt })
    .where(
      and(
        eq(importConnections.userId, userId),
        eq(importConnections.source, SOURCE),
      ),
    );
}

/** Users whose connection is healthy and has daily sync on: the scheduler's list. */
export async function listDailyReadwiseUserIds(): Promise<string[]> {
  const rows = await db
    .select({ userId: importConnections.userId })
    .from(importConnections)
    .where(
      and(
        eq(importConnections.source, SOURCE),
        eq(importConnections.dailySync, true),
        eq(importConnections.status, "active"),
      ),
    );
  return rows.map((row) => row.userId);
}
