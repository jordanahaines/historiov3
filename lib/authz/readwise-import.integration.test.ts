import "dotenv/config";
import { randomUUID } from "node:crypto";
import { and, eq, like } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import type { MappedSource } from "@/lib/ingestion/readwise";

const { db } = await import("@/lib/db");
const { books, highlights, importHighlightRefs, userBooks } =
  await import("@/lib/db/schema");
const { importReadwiseSource } = await import("@/lib/authz/readwise-import");
const {
  createTestUser,
  deleteTestUsers,
  deleteTestBooksByAsin,
  createTestHighlight,
} = await import("@/lib/test-utils/db");

const TAG = `RWTEST-${randomUUID().slice(0, 8)}`;
const users: string[] = [];
const asins: string[] = [];
const asin = () => {
  const a = `TEST-${randomUUID()}`;
  asins.push(a);
  return a;
};

afterAll(async () => {
  await deleteTestUsers(users);
  await deleteTestBooksByAsin(asins);
  await db.delete(books).where(like(books.title, `${TAG}%`));
  await db.delete(books).where(eq(books.title, "Unsorted Readwise notes"));
});

async function newUser() {
  const id = await createTestUser();
  users.push(id);
  return id;
}

async function eventFor(userId: string): Promise<string> {
  const { createManualIngestionEvent } =
    await import("@/lib/authz/ingestion-events");
  const event = await createManualIngestionEvent(userId, "readwise");
  return event.id;
}

const long =
  "The Silk Roads were not a single road but a web of routes that carried goods, people and ideas across Eurasia.";

function source(over: Partial<MappedSource> = {}): MappedSource {
  return {
    externalId: String(Math.floor(Math.random() * 1e9)),
    category: "books",
    kind: "book",
    title: `${TAG} ${randomUUID().slice(0, 6)}`,
    author: "An Author",
    asin: null,
    coverImageUrl: null,
    unsorted: false,
    highlights: [
      {
        externalId: String(Math.floor(Math.random() * 1e9)),
        text: long,
        note: null,
        annotatedAt: new Date("2026-01-01T00:00:00Z"),
      },
    ],
    ...over,
  };
}

async function userHighlights(userId: string) {
  return db.select().from(highlights).where(eq(highlights.userId, userId));
}

describe("importReadwiseSource", () => {
  it("inserts new highlights as pending Readwise highlights with no page", async () => {
    const user = await newUser();
    const ev = await eventFor(user);
    const src = source({ asin: asin() });
    const summary = await importReadwiseSource(user, ev, src);
    expect(summary).toMatchObject({ found: 1, new: 1, alreadyInLibrary: 0 });

    const [row] = await userHighlights(user);
    expect(row).toMatchObject({
      source: "readwise",
      status: "pending",
      page: null,
      ingestionEventId: ev,
      externalId: src.highlights[0].externalId,
    });
    const [ub] = await db
      .select()
      .from(userBooks)
      .where(eq(userBooks.userId, user));
    expect(ub.status).toBe("active");
  });

  it("reuses the Scribe book for a Kindle source (matched by ASIN)", async () => {
    const user = await newUser();
    const a = asin();
    const scribe = await createTestHighlight(user, {
      asin: a,
      text: "Something unrelated entirely.",
    });
    const summary = await importReadwiseSource(
      user,
      await eventFor(user),
      source({ asin: a }),
    );
    expect(summary.new).toBe(1);
    const rows = await userHighlights(user);
    expect(new Set(rows.map((r) => r.bookId))).toEqual(
      new Set([scribe.bookId]),
    );
    const catalog = await db.select().from(books).where(eq(books.asin, a));
    expect(catalog).toHaveLength(1);
  });

  it("skips a highlight that exists from Scribe, ignoring case, punctuation and edges", async () => {
    const user = await newUser();
    const a = asin();
    await createTestHighlight(user, { asin: a, text: long });
    const variant = `“${long.toUpperCase().replace(/,/g, "")}” and more`;
    const src = source({ asin: a });
    src.highlights[0].text = variant;
    const summary = await importReadwiseSource(user, await eventFor(user), src);

    expect(summary).toMatchObject({ found: 1, new: 0, alreadyInLibrary: 1 });
    expect(await userHighlights(user)).toHaveLength(1);
    // The match is remembered, so re-syncs don't re-run the content match.
    const refs = await db
      .select()
      .from(importHighlightRefs)
      .where(eq(importHighlightRefs.userId, user));
    expect(refs).toHaveLength(1);
  });

  it("adds a missing note to the existing highlight and changes nothing else", async () => {
    const user = await newUser();
    const a = asin();
    const { highlightId } = await createTestHighlight(user, {
      asin: a,
      text: long,
    });
    await db
      .update(highlights)
      .set({ status: "researched" })
      .where(eq(highlights.id, highlightId));
    const src = source({ asin: a });
    src.highlights[0].note = "my reflection";
    await importReadwiseSource(user, await eventFor(user), src);

    const [row] = await userHighlights(user);
    expect(row).toMatchObject({
      id: highlightId,
      noteText: "my reflection",
      noteOrigin: "typed",
      status: "researched", // not re-run
      source: "kindle_scribe",
    });

    // A note that exists is never overwritten.
    src.highlights[0].note = "different note";
    await importReadwiseSource(user, await eventFor(user), src);
    expect((await userHighlights(user))[0].noteText).toBe("my reflection");
  });

  it("is idempotent: a second run adds nothing", async () => {
    const user = await newUser();
    const src = source();
    await importReadwiseSource(user, await eventFor(user), src);
    const again = await importReadwiseSource(user, await eventFor(user), src);
    expect(again).toMatchObject({ found: 1, new: 0, alreadyInLibrary: 1 });
    expect(await userHighlights(user)).toHaveLength(1);
  });

  it("keeps two genuinely different highlights and collapses a repeat with different bounds", async () => {
    const user = await newUser();
    const other =
      "Constantinople fell to the Ottoman Turks on 29 May 1453 after a long siege.";
    const src = source();
    src.highlights = [
      { externalId: "a", text: long, note: null, annotatedAt: null },
      { externalId: "b", text: other, note: null, annotatedAt: null },
      {
        externalId: "c",
        text: long.slice(5, -4),
        note: null,
        annotatedAt: null,
      },
    ];
    const summary = await importReadwiseSource(user, await eventFor(user), src);
    expect(summary).toMatchObject({ found: 3, new: 2, alreadyInLibrary: 1 });
    expect(await userHighlights(user)).toHaveLength(2);
    // All three Readwise ids are remembered.
    const refs = await db
      .select()
      .from(importHighlightRefs)
      .where(eq(importHighlightRefs.userId, user));
    expect(refs).toHaveLength(3);
  });

  it("creates one library entry per non-book source, with its kind, per user", async () => {
    const u1 = await newUser();
    const u2 = await newUser();
    const article = source({
      category: "articles",
      kind: "article",
      externalId: "555",
    });
    await importReadwiseSource(u1, await eventFor(u1), article);
    await importReadwiseSource(u1, await eventFor(u1), article);
    await importReadwiseSource(u2, await eventFor(u2), article);

    const b1 = await db
      .select()
      .from(books)
      .where(eq(books.title, article.title));
    expect(b1).toHaveLength(2); // one per user, never shared
    expect(b1.every((b) => b.kind === "article")).toBe(true);
    const mine = await db
      .select()
      .from(userBooks)
      .where(eq(userBooks.userId, u1));
    expect(mine).toHaveLength(1);
  });

  it("puts untitled highlights in one 'Unsorted Readwise notes' entry per viewer", async () => {
    const u1 = await newUser();
    const u2 = await newUser();
    const orphan = (id: string, text: string) =>
      source({
        category: "supplementals",
        kind: "other",
        title: "Unsorted Readwise notes",
        unsorted: true,
        externalId: id,
        highlights: [
          { externalId: `h${id}`, text, note: null, annotatedAt: null },
        ],
      });
    await importReadwiseSource(
      u1,
      await eventFor(u1),
      orphan("1", "First loose note about the Hanseatic League trade routes."),
    );
    await importReadwiseSource(
      u1,
      await eventFor(u1),
      orphan("2", "Second loose note about Venetian glass makers in Murano."),
    );
    await importReadwiseSource(
      u2,
      await eventFor(u2),
      orphan("3", "First loose note about the Hanseatic League trade routes."),
    );

    const mine = await userHighlights(u1);
    expect(mine).toHaveLength(2);
    expect(new Set(mine.map((h) => h.bookId)).size).toBe(1);
    const theirs = await userHighlights(u2);
    expect(theirs).toHaveLength(1); // scoped to the viewer: u1's copy did not match
    expect(theirs[0].bookId).not.toBe(mine[0].bookId);
  });

  it("matches a non-Kindle book to an existing one by normalized title and author", async () => {
    const u1 = await newUser();
    const u2 = await newUser();
    const first = source({
      title: `${TAG} The Great War`,
      author: "J. R. Smith",
    });
    await importReadwiseSource(u1, await eventFor(u1), first);
    const second = source({
      title: `${TAG} THE GREAT WAR!`,
      author: "j r smith",
    });
    await importReadwiseSource(u2, await eventFor(u2), second);

    const [h1] = await userHighlights(u1);
    const [h2] = await userHighlights(u2);
    expect(h2.bookId).toBe(h1.bookId);
  });

  it("leaves a book the user removed removed, and imports nothing into it", async () => {
    const user = await newUser();
    const a = asin();
    const { bookId } = await createTestHighlight(user, {
      asin: a,
      text: "Something unrelated entirely.",
    });
    await db
      .update(userBooks)
      .set({ status: "removed" })
      .where(eq(userBooks.userId, user));

    const src = source({ asin: a });
    const summary = await importReadwiseSource(user, await eventFor(user), src);

    expect(summary).toMatchObject({ found: 1, new: 0 });
    const [link] = await db
      .select()
      .from(userBooks)
      .where(eq(userBooks.userId, user));
    expect(link).toMatchObject({ bookId, status: "removed" });
    expect(await userHighlights(user)).toHaveLength(1); // only the original
  });

  it("does not insert twice when the dedup key collides", async () => {
    const user = await newUser();
    const src = source();
    await importReadwiseSource(user, await eventFor(user), src);
    // Simulate a lost ref (a crash between the insert and the ref write).
    await db
      .delete(importHighlightRefs)
      .where(and(eq(importHighlightRefs.userId, user)));
    const again = await importReadwiseSource(user, await eventFor(user), src);
    expect(again).toMatchObject({ new: 0, alreadyInLibrary: 1 });
    expect(await userHighlights(user)).toHaveLength(1);
  });
});
