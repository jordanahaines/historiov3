"use client";

import { Checkbox } from "@heroui/react";

import {
  CATEGORY_LABELS,
  READWISE_CATEGORIES,
  type CategoryCounts,
  type ReadwiseCategory,
} from "@/lib/ingestion/readwise";

type ReadwiseKindListProps = {
  /** Null while counts are unknown (Settings before they load). */
  counts: CategoryCounts | null;
  selected: ReadwiseCategory[];
  onChange: (next: ReadwiseCategory[]) => void;
};

const number = (n: number) => n.toLocaleString("en-US");

function countsLabel(counts: CategoryCounts, kind: ReadwiseCategory): string {
  const { sources, highlights } = counts[kind];
  return `${number(sources)} ${sources === 1 ? "source" : "sources"} · ${number(highlights)} ${highlights === 1 ? "highlight" : "highlights"}`;
}

/** One checkbox per Readwise kind, with its source and highlight counts. */
export function ReadwiseKindList({
  counts,
  selected,
  onChange,
}: ReadwiseKindListProps) {
  function toggle(kind: ReadwiseCategory, on: boolean) {
    onChange(
      on
        ? READWISE_CATEGORIES.filter((k) => k === kind || selected.includes(k))
        : selected.filter((k) => k !== kind),
    );
  }

  return (
    <ul className="divide-border divide-y">
      {READWISE_CATEGORIES.map((kind) => (
        <li key={kind} className="py-2.5">
          <Checkbox
            isSelected={selected.includes(kind)}
            onChange={(on) => toggle(kind, on)}
          >
            <Checkbox.Control>
              <Checkbox.Indicator />
            </Checkbox.Control>
            <Checkbox.Content>
              <span>{CATEGORY_LABELS[kind]}</span>
              {counts ? (
                <span className="text-ink-secondary ml-2 text-sm">
                  {countsLabel(counts, kind)}
                </span>
              ) : null}
            </Checkbox.Content>
          </Checkbox>
        </li>
      ))}
    </ul>
  );
}
