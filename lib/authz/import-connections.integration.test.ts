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
} = await import("@/lib/authz/import-connections");
const { claimReadwiseSyncSlot, READWISE_SYNC_STALE_AFTER_MS } =
  await import("@/lib/authz/ingestion-events");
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
        createdAt: new Date(Date.now() - READWISE_SYNC_STALE_AFTER_MS - 60_000),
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
