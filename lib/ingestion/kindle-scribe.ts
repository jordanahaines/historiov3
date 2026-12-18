import { createHash } from "node:crypto";

import {
  parseNotebook,
  transcribeNotes,
  type HighlightRecord,
  type ParsedNotebook,
  type TranscribeOptions,
} from "historio-kindle-scribe-notes-parser";

import { getTranscriptionModel } from "@/lib/ai/model-config";
import { ensureUserBook, findOrCreateBookByAsin } from "@/lib/authz/books";
import {
  addNoteIfMissing,
  createHighlights,
  findExistingExternalIds,
  listBookHighlightsForMatching,
  upgradeHighlightWithHandwrittenNote,
  type NewHighlightInput,
} from "@/lib/authz/highlights";
import { ensureBookCover } from "@/lib/books/book-covers";
import { createHighlightMatcher } from "@/lib/ingestion/highlight-match";
import { uploadNoteScan } from "@/lib/storage/buckets";

/**
 * Options for transcribing handwritten notes. The model is ours to choose
 * (TRANSCRIPTION_MODEL, default in lib/ai/model-config.ts) rather than the
 * parser's built-in primary/escalation pair. The parser uses `model` for both
 * passes, so a threshold of 0 disables the pointless same-model escalation.
 */
export function buildTranscribeOptions(
  onProgress?: TranscribeOptions["onProgress"],
): TranscribeOptions {
  return { model: getTranscriptionModel(), confidenceThreshold: 0, onProgress };
}

/** Parses notebook PDF bytes (the one place steps reach the parser package). */
export const parseScribeNotebook = parseNotebook;

export const KINDLE_SCRIBE_SOURCE = "kindle_scribe" as const;

export type SaveNewHighlightsInput = {
  userId: string;
  /** Set when the import came from an email; ties highlights to the event. */
  ingestionEventId: string | null;
  /** Only used when this book hasn't been seen before. */
  coverImageUrl?: string;
  /** Required only if the batch has new handwritten notes (unless precomputed). */
  transcribeOptions?: TranscribeOptions;
  /** Skip live transcription and use these, keyed by external id. */
  precomputedTranscriptions?: Map<string, string>;
  /** Skip uploading note scans (text is still saved). For dry runs. */
  skipMediaUpload?: boolean;
};

export type SaveNewHighlightsSummary = {
  bookId: string;
  bookCreated: boolean;
  highlightsFound: number;
  highlightsSaved: number;
  /**
   * Highlights already in the library (typically from Readwise) that gained
   * this notebook's handwritten note and were sent back through the pipeline.
   */
  highlightsUpgraded: number;
  highlightsSkippedAsDuplicate: number;
};

/** `p<page>-<sha256(highlightedText)>` — the Scribe dedup key. */
export function externalIdFor(highlight: HighlightRecord): string {
  const hash = createHash("sha256").update(highlight.text).digest("hex");
  return `p${highlight.page}-${hash}`;
}

/**
 * Lands one parsed Scribe notebook into a user's `highlights` (deduped) and
 * puts the book in their library. Safe to re-run for the same notebook: only
 * highlights whose key is new are transcribed, uploaded and inserted. Does not
 * start any processing — highlights are saved `pending`.
 *
 * A highlight whose text already exists in the book from another source
 * (Readwise sync) is not inserted again. If the notebook has a handwritten
 * note on it that the existing one lacks (Readwise can't carry those), the
 * existing highlight is upgraded with the note and reset to `pending` so the
 * pipeline runs again with the note; a typed note is only added if missing.
 */
export async function saveNewHighlights(
  parsed: ParsedNotebook,
  input: SaveNewHighlightsInput,
): Promise<SaveNewHighlightsSummary> {
  const { book, created: bookCreated } = await findOrCreateBookByAsin({
    asin: parsed.book.asin,
    title: parsed.book.title,
    author: parsed.book.author,
    coverImageUrl: input.coverImageUrl,
  });
  // Best effort and never throws. Skipped on dry runs (it writes to Storage).
  if (bookCreated && !book.coverImageUrl && !input.skipMediaUpload) {
    await ensureBookCover(book);
  }
  // Must exist before any highlight insert (highlights FK to user_books).
  await ensureUserBook(input.userId, book.id);

  const candidates = parsed.highlights.map((highlight) => ({
    highlight,
    externalId: externalIdFor(highlight),
  }));

  const existingIds = await findExistingExternalIds(
    input.userId,
    book.id,
    KINDLE_SCRIBE_SOURCE,
    candidates.map((candidate) => candidate.externalId),
  );
  const unseen = candidates.filter(
    (candidate) => !existingIds.has(candidate.externalId),
  );

  // Content match against everything the user already has in this book, from
  // any source: the Scribe key can't see a highlight that came from Readwise.
  const pool = await listBookHighlightsForMatching(input.userId, book.id);
  const matcher = createHighlightMatcher(
    pool.map((entry) => ({ id: entry.id, text: entry.text })),
  );
  const poolById = new Map(pool.map((entry) => [entry.id, entry]));
  const newCandidates: typeof unseen = [];
  const matched: Array<{
    candidate: (typeof unseen)[number];
    existing: (typeof pool)[number];
  }> = [];
  for (const candidate of unseen) {
    const hit = matcher.find(candidate.highlight.text);
    const existing = hit ? poolById.get(hit.id) : undefined;
    if (existing) matched.push({ candidate, existing });
    else newCandidates.push(candidate);
  }
  // Handwritten notes the existing highlight doesn't have yet.
  const upgrades = matched.filter(
    ({ candidate, existing }) =>
      candidate.highlight.note?.type === "handwritten" &&
      existing.noteOrigin !== "handwritten" &&
      // A scan already attached means an earlier send did this upgrade (the
      // origin stays "typed" when the highlight also had a Readwise note);
      // checking it first avoids paying for the transcription again.
      !existing.noteImagePath,
  );
  // Typed notes fill a gap but don't change what the highlight means enough to re-run it.
  const typedNotes = matched.filter(
    ({ candidate, existing }) =>
      candidate.highlight.note?.type === "typed" && !existing.noteText,
  );

  const needNotes = [...newCandidates, ...upgrades.map((m) => m.candidate)];
  const notesToTranscribe = needNotes.flatMap((candidate) => {
    const note = candidate.highlight.note;
    return note?.type === "handwritten"
      ? [{ id: candidate.externalId, image: note.image }]
      : [];
  });

  let transcriptions = new Map<string, string>();
  if (input.precomputedTranscriptions) {
    const missing = notesToTranscribe
      .map((note) => note.id)
      .filter((id) => !input.precomputedTranscriptions!.has(id));
    if (missing.length > 0) {
      throw new Error(
        `precomputedTranscriptions is missing ${missing.length} handwritten note(s): ${missing.join(", ")}`,
      );
    }
    transcriptions = input.precomputedTranscriptions;
  } else if (notesToTranscribe.length > 0) {
    if (!input.transcribeOptions) {
      throw new Error(
        "transcribeOptions is required: this batch includes new highlights with handwritten notes",
      );
    }
    const results = await transcribeNotes(
      notesToTranscribe,
      [],
      input.transcribeOptions,
    );
    transcriptions = new Map(
      results.map((result) => [result.id, result.transcription]),
    );
  }

  // Scans go up before the rows are inserted, so a retry after a crash never
  // leaves a saved highlight without its scan (uploads are upserts).
  const scanPaths = new Map<string, string>();
  if (!input.skipMediaUpload) {
    for (const candidate of needNotes) {
      const note = candidate.highlight.note;
      if (note?.type !== "handwritten") continue;
      scanPaths.set(
        candidate.externalId,
        await uploadNoteScan(input.userId, candidate.externalId, note.image),
      );
    }
  }

  const newHighlightInputs: NewHighlightInput[] = newCandidates.map(
    ({ highlight, externalId }) => {
      const note = highlight.note;
      const noteText =
        note?.type === "typed"
          ? note.text
          : note?.type === "handwritten"
            ? (transcriptions.get(externalId) ?? null)
            : null;
      return {
        userId: input.userId,
        bookId: book.id,
        ingestionEventId: input.ingestionEventId,
        source: KINDLE_SCRIBE_SOURCE,
        externalId,
        page: highlight.page,
        chapter: highlight.chapter,
        highlightedText: highlight.text,
        noteText,
        noteOrigin: note?.type ?? null,
        noteImagePath: scanPaths.get(externalId) ?? null,
        annotatedAt: highlight.date,
      };
    },
  );

  const saved = await createHighlights(newHighlightInputs);

  let upgraded = 0;
  for (const { candidate, existing } of upgrades) {
    const noteText = transcriptions.get(candidate.externalId)?.trim();
    if (!noteText) continue;
    const didUpgrade = await upgradeHighlightWithHandwrittenNote(
      input.userId,
      existing.id,
      {
        noteText,
        noteImagePath: scanPaths.get(candidate.externalId) ?? null,
        ingestionEventId: input.ingestionEventId,
      },
    );
    if (didUpgrade) upgraded += 1;
  }
  for (const { candidate, existing } of typedNotes) {
    const note = candidate.highlight.note;
    if (note?.type !== "typed") continue;
    await addNoteIfMissing(input.userId, existing.id, {
      text: note.text,
      origin: "typed",
    });
  }

  return {
    bookId: book.id,
    bookCreated,
    highlightsFound: candidates.length,
    highlightsSaved: saved.length,
    highlightsUpgraded: upgraded,
    highlightsSkippedAsDuplicate: candidates.length - saved.length - upgraded,
  };
}
