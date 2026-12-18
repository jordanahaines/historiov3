import { describe, expect, it } from "vitest";

import {
  createHighlightMatcher,
  findMatchingEntry,
  normalizeHighlightText,
  textsMatch,
} from "@/lib/ingestion/highlight-match";

const long =
  "The Silk Roads were not a single road but a web of routes that carried goods, people and ideas across Eurasia.";

describe("normalizeHighlightText", () => {
  it("ignores case, whitespace, punctuation and curly quotes", () => {
    expect(normalizeHighlightText("It’s  “Rome”,\n  Italy!")).toBe(
      normalizeHighlightText('it\'s "rome", italy'),
    );
  });
});

describe("textsMatch", () => {
  it("matches identical text after normalization", () => {
    expect(textsMatch(long, long.toUpperCase().replace(/,/g, ""))).toBe(true);
  });

  it("matches when one text contains the other, both ways", () => {
    const trimmed = long.slice(4, -10);
    expect(textsMatch(long, trimmed)).toBe(true);
    expect(textsMatch(trimmed, long)).toBe(true);
  });

  it("does not match different passages", () => {
    expect(
      textsMatch(long, "Constantinople fell to the Ottomans in 1453."),
    ).toBe(false);
  });

  it("does not use containment below the minimum length", () => {
    expect(
      textsMatch("Rome fell.", "Rome fell. Then Constantinople fell."),
    ).toBe(false);
  });

  it("still matches short texts that are equal", () => {
    expect(textsMatch("Rome fell.", "rome fell")).toBe(true);
  });

  it("never matches empty text", () => {
    expect(textsMatch("", "")).toBe(false);
    expect(textsMatch("...", long)).toBe(false);
  });
});

describe("findMatchingEntry", () => {
  it("returns the earliest match when several match", () => {
    const pool = [
      { id: "a", text: "unrelated text about something else entirely here" },
      { id: "b", text: long },
      { id: "c", text: long.slice(0, -5) },
    ];
    expect(findMatchingEntry(long, pool)?.id).toBe("b");
  });

  it("returns undefined when nothing matches", () => {
    expect(
      findMatchingEntry(long, [{ id: "a", text: "nope" }]),
    ).toBeUndefined();
  });
});

describe("createHighlightMatcher", () => {
  it("matches against entries added during the batch", () => {
    const matcher = createHighlightMatcher<{ id: string; text: string }>([]);
    expect(matcher.find(long)).toBeUndefined();
    matcher.add({ id: "new", text: long });
    expect(matcher.find(long.slice(2, -3))?.id).toBe("new");
  });
});
