import "dotenv/config";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { parseNotebook } from "historio-kindle-scribe-notes-parser";

vi.mock("@/lib/storage/buckets", () => ({
  uploadNoteScan: vi.fn(
    async (_userId: string, externalId: string) => `mock/${externalId}.png`,
  ),
}));
vi.mock("historio-kindle-scribe-notes-parser", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("historio-kindle-scribe-notes-parser")
    >();
  return {
    ...actual,
    transcribeNotes: vi.fn(async (notes: Array<{ id: string }>) =>
      notes.map((note) => ({
        id: note.id,
        transcription: `mock transcription for ${note.id}`,
        confidence: 0.99,
        isDiagram: false,
        model: "google/gemini-3.7-flash" as const,
      })),
    ),
  };
});

const { saveNewHighlights } = await import("./kindle-scribe");
const { db } = await import("@/lib/db");
const { books, highlights, userBooks } = await import("@/lib/db/schema");
const { createTestUser, deleteTestUsers, deleteTestBooksByAsin } =
  await import("@/lib/test-utils/db");
const { importReadwiseSource } = await import("@/lib/authz/readwise-import");
const { createManualIngestionEvent } =
  await import("@/lib/authz/ingestion-events");

const FIXTURE = fileURLToPath(
  new URL("./__fixtures__/weavers-scribes-kings.pdf", import.meta.url),
);

const users: string[] = [];
let asinToClean: string | null = null;
afterAll(async () => {
  await deleteTestUsers(users);
  // The fixture's real ASIN may belong to a book other data uses; only remove
  // it if no user is left holding it.
  if (asinToClean) {
    const [book] = await db
      .select()
      .from(books)
      .where(eq(books.asin, asinToClean));
    if (book) {
      const holders = await db
        .select()
        .from(userBooks)
        .where(eq(userBooks.bookId, book.id));
      if (holders.length === 0)
        await db.delete(books).where(eq(books.id, book.id));
    }
  }
});

describe("saveNewHighlights against the v3 schema (fixture PDF)", () => {
  it("creates the book, library entry and pending highlights, and a re-import adds none", async () => {
    const user = await createTestUser();
    users.push(user);
    const parsed = parseNotebook(new Uint8Array(await readFile(FIXTURE)));
    asinToClean = parsed.book.asin;
    expect(parsed.highlights.length).toBeGreaterThan(0);

    const first = await saveNewHighlights(parsed, {
      userId: user,
      ingestionEventId: null,
      transcribeOptions: { gatewayApiKey: "unused" },
    });
    expect(first.highlightsSaved).toBe(first.highlightsFound);

    const [link] = await db
      .select()
      .from(userBooks)
      .where(eq(userBooks.userId, user));
    expect(link).toMatchObject({ bookId: first.bookId, status: "active" });
    const rows = await db
      .select()
      .from(highlights)
      .where(eq(highlights.userId, user));
    expect(rows).toHaveLength(first.highlightsFound);
    expect(rows.every((r) => r.status === "pending")).toBe(true);
    const handwritten = rows.filter((r) => r.noteOrigin === "handwritten");
    expect(
      handwritten.every(
        (r) => r.noteText?.startsWith("mock transcription") && r.noteImagePath,
      ),
    ).toBe(true);

    const second = await saveNewHighlights(parsed, {
      userId: user,
      ingestionEventId: null,
      transcribeOptions: { gatewayApiKey: "unused" },
    });
    expect(second).toMatchObject({
      highlightsSaved: 0,
      highlightsSkippedAsDuplicate: first.highlightsFound,
    });
    expect(
      await db.select().from(highlights).where(eq(highlights.userId, user)),
    ).toHaveLength(first.highlightsFound);
  });

  it("brings back a book the user had removed", async () => {
    const user = await createTestUser();
    users.push(user);
    const parsed = parseNotebook(new Uint8Array(await readFile(FIXTURE)));
    const opts = {
      userId: user,
      ingestionEventId: null,
      transcribeOptions: { gatewayApiKey: "unused" },
    };
    await saveNewHighlights(parsed, opts);
    await db
      .update(userBooks)
      .set({ status: "removed" })
      .where(eq(userBooks.userId, user));

    await saveNewHighlights(parsed, opts);

    const [link] = await db
      .select()
      .from(userBooks)
      .where(eq(userBooks.userId, user));
    expect(link.status).toBe("active");
  });
});

describe("Scribe import after a Readwise sync (handwritten notes upgrade)", () => {
  const passage =
    "The Silk Roads were not a single road but a web of routes that carried goods, people and ideas across Eurasia.";
  const asins: string[] = [];
  afterAll(() => deleteTestBooksByAsin(asins));

  async function setup(readwiseNote: string | null) {
    const user = await createTestUser();
    users.push(user);
    const asin = `TEST-${crypto.randomUUID()}`;
    asins.push(asin);
    const rwEvent = await createManualIngestionEvent(user, "readwise");
    await importReadwiseSource(user, rwEvent.id, {
      externalId: "1",
      category: "books",
      kind: "book",
      title: "The Silk Roads",
      author: "Peter Frankopan",
      asin,
      coverImageUrl: null,
      unsorted: false,
      highlights: [
        {
          externalId: "rw-1",
          text: passage,
          note: readwiseNote,
          annotatedAt: null,
        },
      ],
    });
    const [existing] = await db
      .select()
      .from(highlights)
      .where(eq(highlights.userId, user));
    // As if the pipeline had already run on the Readwise copy.
    await db
      .update(highlights)
      .set({
        status: "researched",
        context: "old context",
        researchedAt: new Date(),
      })
      .where(eq(highlights.id, existing.id));
    const notebook = {
      book: { title: "The Silk Roads", author: "Peter Frankopan", asin },
      highlights: [
        {
          chapter: null,
          page: 31,
          text: passage.toUpperCase(),
          date: new Date("2026-02-03"),
          note: {
            type: "handwritten" as const,
            image: new Uint8Array([1, 2, 3]),
            width: 1,
            height: 1,
          },
        },
      ],
    };
    return { user, existing, notebook };
  }

  it("upserts the existing Readwise highlight with the handwritten note and reprocesses it", async () => {
    const { user, existing, notebook } = await setup(null);
    const scribeEvent = await createManualIngestionEvent(user, "scribe");

    const summary = await saveNewHighlights(notebook, {
      userId: user,
      ingestionEventId: scribeEvent.id,
      transcribeOptions: { gatewayApiKey: "unused" },
    });

    expect(summary).toMatchObject({
      highlightsSaved: 0,
      highlightsUpgraded: 1,
    });
    const rows = await db
      .select()
      .from(highlights)
      .where(eq(highlights.userId, user));
    expect(rows).toHaveLength(1); // no duplicate row
    expect(rows[0]).toMatchObject({
      id: existing.id, // same highlight, so lineage is kept
      source: "readwise",
      status: "pending",
      context: null,
      researchedAt: null,
      noteOrigin: "handwritten",
      ingestionEventId: scribeEvent.id,
    });
    expect(rows[0].noteText).toMatch(/^mock transcription/);
    expect(rows[0].noteImagePath).toMatch(/\.png$/);
  });

  it("appends the handwritten note after a Readwise note", async () => {
    const { user, notebook } = await setup("my typed thought");
    await saveNewHighlights(notebook, {
      userId: user,
      ingestionEventId: null,
      transcribeOptions: { gatewayApiKey: "unused" },
    });
    const [row] = await db
      .select()
      .from(highlights)
      .where(eq(highlights.userId, user));
    expect(row.noteText).toMatch(/^my typed thought\n\nmock transcription/);
    expect(row.noteOrigin).toBe("typed");
    expect(row.status).toBe("pending");
  });

  it("does nothing the second time the same notebook is sent", async () => {
    const { user, existing, notebook } = await setup(null);
    const opts = {
      userId: user,
      ingestionEventId: null,
      transcribeOptions: { gatewayApiKey: "unused" },
    };
    await saveNewHighlights(notebook, opts);
    // The reprocess finishes.
    await db
      .update(highlights)
      .set({ status: "researched" })
      .where(eq(highlights.id, existing.id));

    const again = await saveNewHighlights(notebook, opts);

    expect(again).toMatchObject({ highlightsSaved: 0, highlightsUpgraded: 0 });
    const [row] = await db
      .select()
      .from(highlights)
      .where(eq(highlights.id, existing.id));
    expect(row.status).toBe("researched"); // not reset again
  });
});
