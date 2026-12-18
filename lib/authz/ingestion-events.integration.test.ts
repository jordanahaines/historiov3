import "dotenv/config";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { normalizeCandidate } from "@/lib/insights/candidate";

const { db } = await import("@/lib/db");
const { books, highlights, ingestionEvents } = await import("@/lib/db/schema");
const { ensureUserBook } = await import("@/lib/authz/books");
const { createHighlights } = await import("@/lib/authz/highlights");
const { createInsight, linkHighlightToInsight } =
  await import("@/lib/authz/insights");
const { getLastImportAt, listRecentSyncs } =
  await import("@/lib/authz/ingestion-events");
const { createTestUser, deleteTestUsers, deleteTestBooksByAsin } =
  await import("@/lib/test-utils/db");

const users: string[] = [];
const asins: string[] = [];
afterAll(async () => {
  await deleteTestUsers(users);
  await deleteTestBooksByAsin(asins);
});

async function seedBook(userId: string, label: string) {
  const asin = `SYNC${label}${Date.now()}`;
  asins.push(asin);
  const [book] = await db
    .insert(books)
    .values({ asin, title: `Book ${label}`, author: "T" })
    .returning({ id: books.id });
  await ensureUserBook(userId, book.id);
  return book.id;
}

async function seedEvent(
  userId: string,
  createdAt: Date,
  bookId: string | null,
  status: "completed" | "failed" = "completed",
) {
  const [event] = await db
    .insert(ingestionEvents)
    .values({
      userId,
      source: "kindle_scribe",
      status,
      bookId,
      createdAt,
      completedAt: createdAt,
    })
    .returning({ id: ingestionEvents.id });
  return event.id;
}

let counter = 0;
async function seedHighlight(
  userId: string,
  bookId: string,
  eventId: string,
  status: "pending" | "researched" | "failed" = "researched",
) {
  const [row] = await createHighlights([
    {
      userId,
      bookId,
      ingestionEventId: eventId,
      source: "kindle_scribe",
      externalId: `sync-${Date.now()}-${counter++}`,
      page: 1,
      chapter: null,
      highlightedText: "text",
      noteText: null,
      noteOrigin: null,
      noteImagePath: null,
      annotatedAt: null,
    },
  ]);
  if (status !== "pending") {
    await db
      .update(highlights)
      .set({ status })
      .where(eq(highlights.id, row.id));
  }
  return row.id;
}

async function seedInsight(userId: string, title: string) {
  return db.transaction((tx) =>
    createInsight(
      tx,
      userId,
      normalizeCandidate({
        type: "event",
        title,
        description: "d",
        startsYear: 1453,
        startsMonth: null,
        startsDay: null,
        endsYear: null,
        endsMonth: null,
        endsDay: null,
        lat: null,
        lng: null,
      }),
    ),
  );
}

// Links are written one transaction at a time so created_at orders them.
async function link(insightId: string, highlightId: string) {
  await db.transaction((tx) =>
    linkHighlightToInsight(tx, { insightId, highlightId, contribution: "c" }),
  );
}

describe("listRecentSyncs", () => {
  it("counts failed highlights, new and de-duplicated insights per sync, scoped to the viewer", async () => {
    const userId = await createTestUser();
    const other = await createTestUser();
    users.push(userId, other);
    const bookId = await seedBook(userId, "A");

    const day = (n: number) => new Date(Date.UTC(2026, 10, n, 12));
    const e1 = await seedEvent(userId, day(1), bookId);
    const e2 = await seedEvent(userId, day(2), bookId);
    const e3 = await seedEvent(userId, day(3), null, "failed");
    const e4 = await seedEvent(userId, day(4), bookId);

    const x = await seedInsight(userId, "X");
    const y = await seedInsight(userId, "Y");
    const z = await seedInsight(userId, "Z");

    // E1: h1 creates X, h2 matches X in the same run, h3 creates Y, h4 failed.
    const h1 = await seedHighlight(userId, bookId, e1);
    const h2 = await seedHighlight(userId, bookId, e1);
    const h3 = await seedHighlight(userId, bookId, e1);
    await seedHighlight(userId, bookId, e1, "failed");
    await link(x, h1);
    await link(x, h2);
    await link(y, h3);

    // E2: three highlights match X (counts once), one creates Z.
    const g1 = await seedHighlight(userId, bookId, e2);
    const g2 = await seedHighlight(userId, bookId, e2);
    const g3 = await seedHighlight(userId, bookId, e2);
    const g4 = await seedHighlight(userId, bookId, e2);
    await link(x, g1);
    await link(x, g2);
    await link(x, g3);
    await link(z, g4);

    // E4: still processing (a pending highlight), no links yet.
    await seedHighlight(userId, bookId, e4, "pending");

    // Another user's sync never appears.
    const otherBook = await seedBook(other, "B");
    await seedEvent(other, day(5), otherBook);

    const syncs = await listRecentSyncs(userId);
    expect(syncs.map((s) => s.id)).toEqual([e4, e3, e2, e1]);
    const byId = Object.fromEntries(syncs.map((s) => [s.id, s]));

    expect(byId[e1]).toMatchObject({
      highlightCount: 4,
      failedCount: 1,
      inProgressCount: 0,
      newInsightCount: 2,
      dedupedInsightCount: 0,
      bookTitle: expect.stringContaining("Book A"),
    });
    expect(byId[e2]).toMatchObject({
      highlightCount: 4,
      failedCount: 0,
      newInsightCount: 1,
      dedupedInsightCount: 1,
    });
    expect(byId[e3]).toMatchObject({
      status: "failed",
      highlightCount: 0,
      newInsightCount: 0,
      dedupedInsightCount: 0,
      bookTitle: null,
    });
    expect(byId[e4]).toMatchObject({ highlightCount: 1, inProgressCount: 1 });
  });

  it("limits the list", async () => {
    const userId = await createTestUser();
    users.push(userId);
    for (let i = 0; i < 3; i++) {
      await seedEvent(userId, new Date(Date.UTC(2026, 0, 1 + i)), null);
    }
    expect(await listRecentSyncs(userId, 2)).toHaveLength(2);
  });
});

describe("getLastImportAt", () => {
  it("is the newest completed event, or null", async () => {
    const userId = await createTestUser();
    users.push(userId);
    expect(await getLastImportAt(userId)).toBeNull();
    await seedEvent(userId, new Date(Date.UTC(2026, 0, 1)), null);
    await seedEvent(userId, new Date(Date.UTC(2026, 0, 5)), null);
    await seedEvent(userId, new Date(Date.UTC(2026, 0, 9)), null, "failed");
    expect((await getLastImportAt(userId))?.toISOString()).toBe(
      "2026-01-05T00:00:00.000Z",
    );
  });
});
