import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  ReadwiseAuthError,
  ReadwiseRateLimitError,
} from "@/lib/ingestion/readwise";

const getReadwiseConnectionForSync = vi.fn();
const markReadwiseNeedsReconnect = vi.fn();
const markReadwiseSynced = vi.fn();
const updateIngestionEvent = vi.fn();
const importReadwiseSource = vi.fn();
const countHighlightsForEvent = vi.fn();
const fetchExportPage = vi.fn();

vi.mock("@/lib/authz/import-connections", () => ({
  getReadwiseConnectionForSync,
  markReadwiseNeedsReconnect,
  markReadwiseSynced,
}));
vi.mock("@/lib/authz/ingestion-events", () => ({ updateIngestionEvent }));
vi.mock("@/lib/authz/readwise-import", () => ({ importReadwiseSource }));
vi.mock("@/lib/authz/highlights", () => ({ countHighlightsForEvent }));
vi.mock("@/lib/ingestion/readwise", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ingestion/readwise")>()),
  createReadwiseClient: () => ({ fetchExportPage }),
}));

const {
  importReadwiseExportPage,
  scanReadwiseExportPage,
  beginReadwiseSync,
  completeReadwiseSync,
} = await import("./readwise-sync-steps");
const { FatalError, RetryableError } = await import("workflow");

const input = {
  ingestionEventId: "ev",
  userId: "u",
  cursor: null,
  updatedAfter: null,
  foundSoFar: 0,
  highlightIds: ["10", "20"],
};

beforeEach(() => {
  vi.clearAllMocks();
  getReadwiseConnectionForSync.mockResolvedValue({
    token: "t",
    lastSyncedAt: new Date("2026-01-01T00:00:00Z"),
    status: "active",
  });
  countHighlightsForEvent.mockResolvedValue(3);
  importReadwiseSource.mockResolvedValue({
    found: 2,
    new: 1,
    alreadyInLibrary: 1,
    notesAdded: 0,
  });
});

const source = (id: number) => ({
  user_book_id: id,
  title: "T",
  category: "books",
  highlights: [{ id: id * 10, text: "x", highlighted_at: "2026-01-0" + id }],
});

describe("importReadwiseExportPage", () => {
  it("imports each book source and returns only a cursor and absolute counts", async () => {
    fetchExportPage.mockResolvedValue({
      nextCursor: "next",
      sources: [source(1), { ...source(2), category: "articles" }],
    });
    const result = await importReadwiseExportPage({ ...input, foundSoFar: 10 });

    // The articles source is never imported.
    expect(importReadwiseSource).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ nextCursor: "next", found: 12 });
    expect(updateIngestionEvent).toHaveBeenCalledWith("ev", {
      highlightsFound: 12,
      highlightsNew: 3,
    });
    // No highlight text leaves the step.
    expect(JSON.stringify(result)).not.toContain('"x"');
  });

  it("imports only the selected highlight ids and the requested book", async () => {
    fetchExportPage.mockResolvedValue({
      nextCursor: null,
      sources: [source(1), source(2)],
    });
    await importReadwiseExportPage({
      ...input,
      highlightIds: ["20"],
      book: "2",
    });
    expect(importReadwiseSource).toHaveBeenCalledTimes(1);
    const [, , mapped] = importReadwiseSource.mock.calls[0];
    expect(mapped.externalId).toBe("2");
    expect(
      mapped.highlights.map((h: { externalId: string }) => h.externalId),
    ).toEqual(["20"]);
  });

  it("turns a rate limit into a retry after Readwise's stated delay", async () => {
    fetchExportPage.mockRejectedValue(new ReadwiseRateLimitError(42));
    const error = await importReadwiseExportPage(input).catch((e) => e);
    expect(error).toBeInstanceOf(RetryableError);
    expect(importReadwiseSource).not.toHaveBeenCalled();
  });

  it("pauses the connection and ends the sync when the token is revoked", async () => {
    fetchExportPage.mockRejectedValue(new ReadwiseAuthError());
    const error = await importReadwiseExportPage(input).catch((e) => e);
    expect(error).toBeInstanceOf(FatalError);
    expect(markReadwiseNeedsReconnect).toHaveBeenCalledWith(
      "u",
      expect.stringMatching(/Reconnect/),
    );
  });

  it("never puts the token in a thrown error", async () => {
    getReadwiseConnectionForSync.mockResolvedValue({
      token: "SECRET-TOKEN-VALUE",
      lastSyncedAt: null,
      status: "active",
    });
    fetchExportPage.mockRejectedValue(new ReadwiseAuthError());
    const error = await importReadwiseExportPage(input).catch((e) => e);
    expect(String(error.message)).not.toContain("SECRET-TOKEN-VALUE");
  });
});

describe("scanReadwiseExportPage", () => {
  const scanInput = {
    userId: "u",
    cursor: null,
    updatedAfter: null,
    limit: 2,
    recent: [],
  };

  it("keeps the most recent books highlights across pages, writing nothing", async () => {
    fetchExportPage.mockResolvedValueOnce({
      nextCursor: "n",
      sources: [source(1), source(3), { ...source(2), category: "articles" }],
    });
    const first = await scanReadwiseExportPage(scanInput);
    expect(first.nextCursor).toBe("n");
    expect(first.recent.map((c) => c.id)).toEqual(["30", "10"]);

    fetchExportPage.mockResolvedValueOnce({
      nextCursor: null,
      sources: [source(5)],
    });
    const second = await scanReadwiseExportPage({
      ...scanInput,
      cursor: "n",
      recent: first.recent,
    });
    expect(second.recent.map((c) => c.id)).toEqual(["50", "30"]);
    expect(importReadwiseSource).not.toHaveBeenCalled();
    expect(updateIngestionEvent).not.toHaveBeenCalled();
    // Ids and dates only, no highlight text.
    expect(JSON.stringify(second)).not.toContain('"x"');
  });

  it("only looks at the requested book", async () => {
    fetchExportPage.mockResolvedValue({
      nextCursor: null,
      sources: [source(1), source(3)],
    });
    const result = await scanReadwiseExportPage({ ...scanInput, book: "3" });
    expect(result.recent.map((c) => c.id)).toEqual(["30"]);
  });

  it("pauses the connection when the token is revoked", async () => {
    fetchExportPage.mockRejectedValue(new ReadwiseAuthError());
    const error = await scanReadwiseExportPage(scanInput).catch((e) => e);
    expect(error).toBeInstanceOf(FatalError);
    expect(markReadwiseNeedsReconnect).toHaveBeenCalled();
  });
});

describe("beginReadwiseSync / completeReadwiseSync", () => {
  it("passes the last successful sync time as updatedAfter", async () => {
    const result = await beginReadwiseSync({
      ingestionEventId: "ev",
      userId: "u",
    });
    expect(result.updatedAfter).toBe("2026-01-01T00:00:00.000Z");
    expect(updateIngestionEvent).toHaveBeenCalledWith("ev", {
      status: "processing",
    });
  });

  it("ignores the cursor for a manual run", async () => {
    const result = await beginReadwiseSync({
      ingestionEventId: "ev",
      userId: "u",
      ignoreCursor: true,
    });
    expect(result.updatedAfter).toBeNull();
  });

  it("refuses to start a connection that needs reconnecting", async () => {
    getReadwiseConnectionForSync.mockResolvedValue({
      token: "t",
      lastSyncedAt: null,
      status: "needs_reconnect",
    });
    await expect(
      beginReadwiseSync({ ingestionEventId: "ev", userId: "u" }),
    ).rejects.toBeInstanceOf(FatalError);
  });

  it("records the sync start time as the next cursor only on success", async () => {
    await completeReadwiseSync({
      ingestionEventId: "ev",
      userId: "u",
      startedAt: "2026-02-01T00:00:00.000Z",
      found: 7,
    });
    expect(markReadwiseSynced).toHaveBeenCalledWith(
      "u",
      new Date("2026-02-01T00:00:00.000Z"),
    );
    expect(updateIngestionEvent).toHaveBeenCalledWith(
      "ev",
      expect.objectContaining({ status: "completed", highlightsFound: 7 }),
    );
  });

  it("leaves the cursor alone for a manual run", async () => {
    await completeReadwiseSync({
      ingestionEventId: "ev",
      userId: "u",
      startedAt: "2026-02-01T00:00:00.000Z",
      found: 7,
      advanceCursor: false,
    });
    expect(markReadwiseSynced).not.toHaveBeenCalled();
    expect(updateIngestionEvent).toHaveBeenCalledWith(
      "ev",
      expect.objectContaining({ status: "completed" }),
    );
  });
});
