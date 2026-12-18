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

const { importReadwiseExportPage, beginReadwiseSync, completeReadwiseSync } =
  await import("./readwise-sync-steps");
const { FatalError, RetryableError } = await import("workflow");

const input = {
  ingestionEventId: "ev",
  userId: "u",
  cursor: null,
  updatedAfter: null,
  foundSoFar: 0,
};

beforeEach(() => {
  vi.clearAllMocks();
  getReadwiseConnectionForSync.mockResolvedValue({
    token: "t",
    kinds: ["books"],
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
  highlights: [{ id: id * 10, text: "x" }],
});

describe("importReadwiseExportPage", () => {
  it("imports each selected source and returns only a cursor and absolute counts", async () => {
    fetchExportPage.mockResolvedValue({
      nextCursor: "next",
      sources: [source(1), { ...source(2), category: "articles" }],
    });
    const result = await importReadwiseExportPage({ ...input, foundSoFar: 10 });

    // The articles source was not selected.
    expect(importReadwiseSource).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ nextCursor: "next", found: 12 });
    expect(updateIngestionEvent).toHaveBeenCalledWith("ev", {
      highlightsFound: 12,
      highlightsNew: 3,
    });
    // No highlight text leaves the step.
    expect(JSON.stringify(result)).not.toContain('"x"');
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
      kinds: ["books"],
      lastSyncedAt: null,
      status: "active",
    });
    fetchExportPage.mockRejectedValue(new ReadwiseAuthError());
    const error = await importReadwiseExportPage(input).catch((e) => e);
    expect(String(error.message)).not.toContain("SECRET-TOKEN-VALUE");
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

  it("refuses to start a connection that needs reconnecting", async () => {
    getReadwiseConnectionForSync.mockResolvedValue({
      token: "t",
      kinds: [],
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
});
