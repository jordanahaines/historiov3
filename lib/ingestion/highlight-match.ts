/**
 * Decides whether two highlights are the same passage, across import sources.
 * The per-source dedup key (Scribe's `p<page>-<sha256>`, Readwise's id) can't
 * match across sources, so imports also compare text within one book.
 */

/** Containment ("one text is inside the other") only counts above this many normalized characters. */
export const MIN_CONTAINMENT_CHARS = 40;

/**
 * Lowercased letters and digits only: ignores case, whitespace, punctuation
 * and curly-versus-straight quotes (a Scribe PDF extract and a Kindle sync
 * rarely agree on any of them).
 */
export function normalizeHighlightText(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

/**
 * Same passage when the normalized texts are equal, or when the shorter one is
 * contained in the longer one and is long enough that containment isn't a
 * coincidence (the two sources often differ at the edges of a passage).
 */
export function textsMatch(a: string, b: string): boolean {
  const x = normalizeHighlightText(a);
  const y = normalizeHighlightText(b);
  if (x.length === 0 || y.length === 0) return false;
  if (x === y) return true;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  return short.length >= MIN_CONTAINMENT_CHARS && long.includes(short);
}

export type MatchPoolEntry = { id: string; text: string };

/**
 * The first entry of `pool` that is the same passage as `text`. The pool is
 * ordered oldest first, so when several match the earliest wins. Normalizes
 * the pool once per call; callers matching many texts should use
 * `createHighlightMatcher`.
 */
export function findMatchingEntry<T extends MatchPoolEntry>(
  text: string,
  pool: T[],
): T | undefined {
  return pool.find((entry) => textsMatch(text, entry.text));
}

/**
 * A matcher over a growing pool: normalizes each entry once, and `add` lets a
 * batch match against its own earlier members (Readwise can return the same
 * passage twice with slightly different bounds).
 */
export function createHighlightMatcher<T extends MatchPoolEntry>(initial: T[]) {
  const entries = initial.map((entry) => ({
    entry,
    normalized: normalizeHighlightText(entry.text),
  }));
  return {
    find(text: string): T | undefined {
      const target = normalizeHighlightText(text);
      if (target.length === 0) return undefined;
      return entries.find(({ normalized }) =>
        normalizedMatch(target, normalized),
      )?.entry;
    },
    add(entry: T): void {
      entries.push({ entry, normalized: normalizeHighlightText(entry.text) });
    },
  };
}

function normalizedMatch(x: string, y: string): boolean {
  if (y.length === 0) return false;
  if (x === y) return true;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  return short.length >= MIN_CONTAINMENT_CHARS && long.includes(short);
}
