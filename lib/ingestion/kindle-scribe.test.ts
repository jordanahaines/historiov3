import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  HighlightRecord,
  ParsedNotebook,
} from "historio-kindle-scribe-notes-parser";

const findOrCreateBookByAsin = vi.fn();
const ensureUserBook = vi.fn();
const findExistingExternalIds = vi.fn();
const createHighlights = vi.fn();
const listBookHighlightsForMatching = vi.fn();
const upgradeHighlightWithHandwrittenNote = vi.fn();
const addNoteIfMissing = vi.fn();
const uploadNoteScan = vi.fn();
const transcribeNotes = vi.fn();
const ensureBookCover = vi.fn();

vi.mock("@/lib/authz/books", () => ({
  findOrCreateBookByAsin,
  ensureUserBook,
}));
vi.mock("@/lib/authz/highlights", () => ({
  findExistingExternalIds,
  createHighlights,
  listBookHighlightsForMatching,
  upgradeHighlightWithHandwrittenNote,
  addNoteIfMissing,
}));
vi.mock("@/lib/books/book-covers", () => ({ ensureBookCover }));
vi.mock("@/lib/storage/buckets", () => ({ uploadNoteScan }));
vi.mock("historio-kindle-scribe-notes-parser", () => ({
  transcribeNotes,
  parseNotebook: vi.fn(),
}));

const { saveNewHighlights, externalIdFor } = await import("./kindle-scribe");

const BOOK = { id: "book-1", asin: "B000", title: "Title", author: "Author" };

const typed: HighlightRecord = {
  chapter: "One",
  page: 12,
  text: "Typed highlight",
  date: new Date("2025-01-02"),
  note: { type: "typed", text: "my note" },
};
const handwritten: HighlightRecord = {
  chapter: null,
  page: 20,
  text: "Handwritten highlight",
  date: new Date("2025-01-03"),
  note: {
    type: "handwritten",
    image: new Uint8Array([1, 2, 3]),
    width: 1,
    height: 1,
  },
};

function notebook(highlights: HighlightRecord[]): ParsedNotebook {
  return {
    book: { title: "Title", author: "Author", asin: "B000" },
    highlights,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  findOrCreateBookByAsin.mockResolvedValue({ book: BOOK, created: true });
  findExistingExternalIds.mockResolvedValue(new Set());
  listBookHighlightsForMatching.mockResolvedValue([]);
  upgradeHighlightWithHandwrittenNote.mockResolvedValue(true);
  addNoteIfMissing.mockResolvedValue(true);
  createHighlights.mockImplementation(async (inputs: unknown[]) => inputs);
  uploadNoteScan.mockImplementation(
    async (_user: string, externalId: string) => `u/${externalId}.png`,
  );
  transcribeNotes.mockImplementation(async (notes: Array<{ id: string }>) =>
    notes.map((n) => ({ id: n.id, transcription: `text for ${n.id}` })),
  );
});

describe("externalIdFor", () => {
  it("is p<page>-<sha256(text)> and stable", () => {
    const hash = createHash("sha256").update("Typed highlight").digest("hex");
    expect(externalIdFor(typed)).toBe(`p12-${hash}`);
    expect(externalIdFor(typed)).toBe(externalIdFor({ ...typed }));
  });

  it("differs across pages for the same text", () => {
    expect(externalIdFor({ ...typed, page: 13 })).not.toBe(
      externalIdFor(typed),
    );
  });
});

describe("saveNewHighlights", () => {
  const input = {
    userId: "user-1",
    ingestionEventId: "event-1",
    transcribeOptions: { gatewayApiKey: "k" },
  };

  it("puts the book in the user's library before inserting highlights", async () => {
    const order: string[] = [];
    ensureUserBook.mockImplementation(async () => void order.push("userBook"));
    createHighlights.mockImplementation(async (rows: unknown[]) => {
      order.push("highlights");
      return rows;
    });
    await saveNewHighlights(notebook([typed]), input);
    expect(order).toEqual(["userBook", "highlights"]);
    expect(ensureUserBook).toHaveBeenCalledWith("user-1", "book-1");
  });

  it("fetches a cover only for a newly created book without one", async () => {
    await saveNewHighlights(notebook([typed]), input);
    expect(ensureBookCover).toHaveBeenCalledWith(BOOK);

    ensureBookCover.mockClear();
    findOrCreateBookByAsin.mockResolvedValue({ book: BOOK, created: false });
    await saveNewHighlights(notebook([typed]), input);
    findOrCreateBookByAsin.mockResolvedValue({
      book: { ...BOOK, coverImageUrl: "https://x/c.jpg" },
      created: true,
    });
    await saveNewHighlights(notebook([typed]), input);
    findOrCreateBookByAsin.mockResolvedValue({ book: BOOK, created: true });
    await saveNewHighlights(notebook([typed]), {
      ...input,
      skipMediaUpload: true,
    });
    expect(ensureBookCover).not.toHaveBeenCalled();
  });

  it("saves typed notes as-is and transcribes handwritten ones with a scan path", async () => {
    await saveNewHighlights(notebook([typed, handwritten]), input);
    const rows = createHighlights.mock.calls[0][0];
    expect(rows[0]).toMatchObject({
      userId: "user-1",
      ingestionEventId: "event-1",
      noteText: "my note",
      noteOrigin: "typed",
      noteImagePath: null,
    });
    expect(rows[1]).toMatchObject({
      noteOrigin: "handwritten",
      noteText: expect.stringContaining("text for p20-"),
      noteImagePath: expect.stringContaining("p20-"),
    });
    expect(transcribeNotes).toHaveBeenCalledTimes(1);
  });

  it("skips highlights already imported and reports counts", async () => {
    findExistingExternalIds.mockResolvedValue(new Set([externalIdFor(typed)]));
    createHighlights.mockImplementation(async (rows: unknown[]) => rows);
    const summary = await saveNewHighlights(
      notebook([typed, handwritten]),
      input,
    );
    expect(summary).toMatchObject({
      highlightsFound: 2,
      highlightsSaved: 1,
      highlightsSkippedAsDuplicate: 1,
    });
    expect(createHighlights.mock.calls[0][0]).toHaveLength(1);
  });

  it("does not transcribe or upload when nothing is new", async () => {
    findExistingExternalIds.mockResolvedValue(
      new Set([externalIdFor(handwritten)]),
    );
    createHighlights.mockResolvedValue([]);
    await saveNewHighlights(notebook([handwritten]), input);
    expect(transcribeNotes).not.toHaveBeenCalled();
    expect(uploadNoteScan).not.toHaveBeenCalled();
  });

  it("requires transcribeOptions for new handwritten notes", async () => {
    await expect(
      saveNewHighlights(notebook([handwritten]), {
        userId: "user-1",
        ingestionEventId: null,
      }),
    ).rejects.toThrow(/transcribeOptions/);
  });

  describe("highlights that already exist from another source (Readwise)", () => {
    const readwiseCopy = (over: Record<string, unknown> = {}) => ({
      id: "h-readwise",
      source: "readwise",
      text: "Handwritten highlight",
      noteText: null,
      noteOrigin: null,
      noteImagePath: null,
      ...over,
    });

    it("inserts nothing for a text match and upgrades it with the handwritten note", async () => {
      listBookHighlightsForMatching.mockResolvedValue([readwiseCopy()]);
      createHighlights.mockResolvedValue([]);
      const summary = await saveNewHighlights(notebook([handwritten]), input);

      expect(createHighlights.mock.calls[0][0]).toEqual([]);
      expect(transcribeNotes).toHaveBeenCalledTimes(1);
      expect(upgradeHighlightWithHandwrittenNote).toHaveBeenCalledWith(
        "user-1",
        "h-readwise",
        {
          noteText: expect.stringContaining("text for p20-"),
          noteImagePath: expect.stringContaining("p20-"),
          ingestionEventId: "event-1",
        },
      );
      expect(summary).toMatchObject({
        highlightsSaved: 0,
        highlightsUpgraded: 1,
        highlightsSkippedAsDuplicate: 0,
      });
    });

    it("matches despite case, punctuation and edge differences", async () => {
      listBookHighlightsForMatching.mockResolvedValue([
        readwiseCopy({
          text: "“HANDWRITTEN highlight” — and then some more words follow here",
        }),
      ]);
      createHighlights.mockResolvedValue([]);
      const longer = {
        ...handwritten,
        text: "Handwritten highlight and then some more words follow here",
      };
      const summary = await saveNewHighlights(notebook([longer]), input);
      expect(summary.highlightsUpgraded).toBe(1);
    });

    it("does not transcribe again when an earlier send already attached the scan (typed note kept as origin)", async () => {
      listBookHighlightsForMatching.mockResolvedValue([
        readwiseCopy({
          noteOrigin: "typed",
          noteText: "my thought\n\nmock transcription",
          noteImagePath: "u/earlier.png",
        }),
      ]);
      createHighlights.mockResolvedValue([]);
      const summary = await saveNewHighlights(notebook([handwritten]), input);
      expect(transcribeNotes).not.toHaveBeenCalled();
      expect(uploadNoteScan).not.toHaveBeenCalled();
      expect(upgradeHighlightWithHandwrittenNote).not.toHaveBeenCalled();
      expect(summary.highlightsUpgraded).toBe(0);
    });

    it("does not upgrade a highlight that already has a handwritten note", async () => {
      listBookHighlightsForMatching.mockResolvedValue([
        readwiseCopy({
          source: "kindle_scribe",
          noteOrigin: "handwritten",
          noteText: "x",
        }),
      ]);
      createHighlights.mockResolvedValue([]);
      const summary = await saveNewHighlights(notebook([handwritten]), input);
      expect(upgradeHighlightWithHandwrittenNote).not.toHaveBeenCalled();
      expect(transcribeNotes).not.toHaveBeenCalled();
      expect(summary).toMatchObject({
        highlightsUpgraded: 0,
        highlightsSkippedAsDuplicate: 1,
      });
    });

    it("skips a matched highlight that has no handwritten note, with no pipeline restart", async () => {
      listBookHighlightsForMatching.mockResolvedValue([
        readwiseCopy({ text: "Typed highlight" }),
      ]);
      createHighlights.mockResolvedValue([]);
      const plain = { ...typed, note: undefined };
      const summary = await saveNewHighlights(notebook([plain]), input);
      expect(upgradeHighlightWithHandwrittenNote).not.toHaveBeenCalled();
      expect(addNoteIfMissing).not.toHaveBeenCalled();
      expect(summary.highlightsSkippedAsDuplicate).toBe(1);
    });

    it("adds a typed note to a matched highlight that has none, without a restart", async () => {
      listBookHighlightsForMatching.mockResolvedValue([
        readwiseCopy({ text: "Typed highlight" }),
      ]);
      createHighlights.mockResolvedValue([]);
      await saveNewHighlights(notebook([typed]), input);
      expect(addNoteIfMissing).toHaveBeenCalledWith("user-1", "h-readwise", {
        text: "my note",
        origin: "typed",
      });
      expect(upgradeHighlightWithHandwrittenNote).not.toHaveBeenCalled();
    });

    it("keeps genuinely different highlights", async () => {
      listBookHighlightsForMatching.mockResolvedValue([
        readwiseCopy({
          text: "Something else entirely about Constantinople falling in 1453.",
        }),
      ]);
      const summary = await saveNewHighlights(
        notebook([typed, handwritten]),
        input,
      );
      expect(summary).toMatchObject({
        highlightsSaved: 2,
        highlightsUpgraded: 0,
      });
    });
  });
});
