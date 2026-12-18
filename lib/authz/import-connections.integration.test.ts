import "dotenv/config";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

const { db } = await import("@/lib/db");
const { importConnections, ingestionEvents } = await import("@/lib/db/schema");
const {
  saveReadwiseConnection,
  getReadwiseConnectionForViewer,
  getReadwiseConnectionForSync,
  deleteReadwiseConnection,
  markReadwiseNeedsReconnect,
  replaceReadwiseToken,
  listDailyReadwiseUserIds,
  updateReadwiseSettings,
  markReadwiseSynced,
} = await import("@/lib/authz/import-connections");
const {
  claimReadwiseSyncSlot,
  READWISE_SYNC_STALE_AFTER_MS,
  getLatestReadwiseSync,
  createManualIngestionEvent,
} = await import("@/lib/authz/ingestion-events");
const { createTestUser, deleteTestUsers } = await import("@/lib/test-utils/db");

const users: string[] = [];
afterAll(() => deleteTestUsers(users));
async function newUser() {
  const id = await createTestUser();
  users.push(id);
  return id;
}

describe("Readwise connection storage", () => {
  it("stores the token encrypted and never returns it to the viewer", async () => {
    const user = await newUser();
    await saveReadwiseConnection(user, {
      token: "plain-token-123",
      kinds: ["books"],
      dailySync: true,
    });

    const [row] = await db
      .select()
      .from(importConnections)
      .where(eq(importConnections.userId, user));
    expect(row.encryptedToken).not.toContain("plain-token-123");

    const summary = await getReadwiseConnectionForViewer(user);
    expect(JSON.stringify(summary)).not.toContain("plain-token-123");
    expect(summary).toMatchObject({
      status: "active",
      kinds: ["books"],
      dailySync: true,
      lastSyncedAt: null,
    });
    expect(Object.keys(summary!)).not.toContain("token");
    expect(Object.keys(summary!)).not.toContain("encryptedToken");

    // Server-side sync code can still read it.
    expect((await getReadwiseConnectionForSync(user))?.token).toBe(
      "plain-token-123",
    );
  });

  it("is scoped to the viewer", async () => {
    const a = await newUser();
    const b = await newUser();
    await saveReadwiseConnection(a, {
      token: "a-token",
      kinds: ["books"],
      dailySync: true,
    });
    expect(await getReadwiseConnectionForViewer(b)).toBeNull();
    expect(await getReadwiseConnectionForSync(b)).toBeNull();
  });

  it("disconnect deletes the token; a revoked token pauses daily sync until a new token", async () => {
    const user = await newUser();
    await saveReadwiseConnection(user, {
      token: "t1",
      kinds: ["books"],
      dailySync: true,
    });
    expect(await listDailyReadwiseUserIds()).toContain(user);

    await markReadwiseNeedsReconnect(user, "revoked");
    expect(await listDailyReadwiseUserIds()).not.toContain(user);
    expect(await getReadwiseConnectionForViewer(user)).toMatchObject({
      status: "needs_reconnect",
      statusReason: "revoked",
    });

    await replaceReadwiseToken(user, "t2");
    expect(await getReadwiseConnectionForViewer(user)).toMatchObject({
      status: "active",
      statusReason: null,
    });
    expect((await getReadwiseConnectionForSync(user))?.token).toBe("t2");

    await updateReadwiseSettings(user, {
      kinds: ["articles"],
      dailySync: false,
    });
    expect(await listDailyReadwiseUserIds()).not.toContain(user);

    await deleteReadwiseConnection(user);
    expect(await getReadwiseConnectionForViewer(user)).toBeNull();
    const rows = await db
      .select()
      .from(importConnections)
      .where(eq(importConnections.userId, user));
    expect(rows).toHaveLength(0);
  });
});

describe("claimReadwiseSyncSlot (one sync per user at a time)", () => {
  it("refuses without a connection or when it needs reconnecting", async () => {
    const user = await newUser();
    expect(await claimReadwiseSyncSlot(user)).toMatchObject({
      ok: false,
      reason: "not_connected",
    });
    await saveReadwiseConnection(user, {
      token: "t",
      kinds: ["books"],
      dailySync: true,
    });
    await markReadwiseNeedsReconnect(user, "revoked");
    expect(await claimReadwiseSyncSlot(user)).toMatchObject({
      ok: false,
      reason: "needs_reconnect",
    });
  });

  it("lets only one of several simultaneous claims through", async () => {
    const user = await newUser();
    await saveReadwiseConnection(user, {
      token: "t",
      kinds: ["books"],
      dailySync: true,
    });
    const results = await Promise.all(
      [1, 2, 3, 4].map(() => claimReadwiseSyncSlot(user)),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(
      results.filter((r) => !r.ok && r.reason === "already_running"),
    ).toHaveLength(3);
  });

  it("frees the slot when the sync ends, and abandons a sync that never finished", async () => {
    const user = await newUser();
    await saveReadwiseConnection(user, {
      token: "t",
      kinds: ["books"],
      dailySync: true,
    });
    const first = await claimReadwiseSyncSlot(user);
    if (!first.ok) throw new Error("expected a slot");
    expect(await claimReadwiseSyncSlot(user)).toMatchObject({
      ok: false,
      reason: "already_running",
    });

    await db
      .update(ingestionEvents)
      .set({ status: "completed" })
      .where(eq(ingestionEvents.id, first.event.id));
    const second = await claimReadwiseSyncSlot(user);
    expect(second.ok).toBe(true);
    if (!second.ok) return;

    // A run stuck "processing" for longer than the stale window is abandoned.
    await db
      .update(ingestionEvents)
      .set({
        updatedAt: new Date(Date.now() - READWISE_SYNC_STALE_AFTER_MS - 60_000),
      })
      .where(eq(ingestionEvents.id, second.event.id));
    const third = await claimReadwiseSyncSlot(user);
    expect(third.ok).toBe(true);
    const [abandoned] = await db
      .select()
      .from(ingestionEvents)
      .where(eq(ingestionEvents.id, second.event.id));
    expect(abandoned.status).toBe("failed");
  });

  it("records the event as source readwise with no email id", async () => {
    const user = await newUser();
    await saveReadwiseConnection(user, {
      token: "t",
      kinds: ["books"],
      dailySync: true,
    });
    const slot = await claimReadwiseSyncSlot(user);
    if (!slot.ok) throw new Error("expected a slot");
    expect(slot.event).toMatchObject({
      source: "readwise",
      resendEmailId: null,
      status: "received",
    });
  });
});

describe("the sync cursor", () => {
  const cursor = new Date("2026-03-01T00:00:00Z");
  async function lastSynced(user: string) {
    return (await getReadwiseConnectionForViewer(user))?.lastSyncedAt ?? null;
  }

  it("restarts from the beginning when a kind is added, but not when one is removed or daily sync changes", async () => {
    const user = await newUser();
    await saveReadwiseConnection(user, {
      token: "t",
      kinds: ["books", "articles"],
      dailySync: true,
    });
    await markReadwiseSynced(user, cursor);

    await updateReadwiseSettings(user, { kinds: ["books"], dailySync: false });
    expect(await lastSynced(user)).toEqual(cursor);

    await updateReadwiseSettings(user, {
      kinds: ["books", "tweets"],
      dailySync: false,
    });
    expect(await lastSynced(user)).toBeNull();
  });

  it("restarts from the beginning when the token is replaced or the wizard connects again", async () => {
    const user = await newUser();
    await saveReadwiseConnection(user, {
      token: "t1",
      kinds: ["books"],
      dailySync: true,
    });
    await markReadwiseSynced(user, cursor);
    await replaceReadwiseToken(user, "t2");
    expect(await lastSynced(user)).toBeNull();

    await markReadwiseSynced(user, cursor);
    await saveReadwiseConnection(user, {
      token: "t3",
      kinds: ["books"],
      dailySync: true,
    });
    expect(await lastSynced(user)).toBeNull();
  });
});

describe("a long-running sync and the latest sync", () => {
  it("is not abandoned while it keeps making progress, however long ago it began", async () => {
    const user = await newUser();
    await saveReadwiseConnection(user, {
      token: "t",
      kinds: ["books"],
      dailySync: true,
    });
    const slot = await claimReadwiseSyncSlot(user);
    if (!slot.ok) throw new Error("expected a slot");
    await db
      .update(ingestionEvents)
      .set({
        createdAt: new Date(Date.now() - 2 * READWISE_SYNC_STALE_AFTER_MS),
      })
      .where(eq(ingestionEvents.id, slot.event.id)); // updatedAt stays recent
    expect(await claimReadwiseSyncSlot(user)).toMatchObject({
      ok: false,
      reason: "already_running",
    });
  });

  it("finds the latest Readwise sync even behind more than 50 newer email syncs", async () => {
    const user = await newUser();
    await saveReadwiseConnection(user, {
      token: "t",
      kinds: ["books"],
      dailySync: true,
    });
    const slot = await claimReadwiseSyncSlot(user);
    if (!slot.ok) throw new Error("expected a slot");
    for (let i = 0; i < 52; i += 1)
      await createManualIngestionEvent(user, `scribe ${i}`);

    expect((await getLatestReadwiseSync(user))?.id).toBe(slot.event.id);
    const other = await newUser();
    expect(await getLatestReadwiseSync(other)).toBeNull();
  });
});
