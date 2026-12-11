import type { InsightType } from "@/lib/library/types";
import { INSIGHT_TYPES } from "@/lib/timeline/url-state";

const COLORS: Record<InsightType, string> = {
  event: "var(--color-type-event)",
  person: "var(--color-type-person)",
  place: "var(--color-type-place)",
  concept: "var(--color-type-concept)",
};

const LABELS: Record<InsightType, string> = {
  event: "Event",
  person: "Person",
  place: "Place",
  concept: "Concept",
};

type TypeTogglesProps = {
  hidden: InsightType[];
  onToggle: (type: InsightType) => void;
};

/**
 * Type toggles in place of a static legend. On: wash background and a filled
 * dot. Off: a hollow dot and muted label, and that type's bars are hidden.
 */
export function TypeToggles({ hidden, onToggle }: TypeTogglesProps) {
  return (
    <div role="group" aria-label="Insight types" className="flex gap-1.5">
      {INSIGHT_TYPES.map((type) => {
        const on = !hidden.includes(type);
        return (
          <button
            key={type}
            type="button"
            aria-pressed={on}
            onClick={() => onToggle(type)}
            className={`focus-visible:outline-link flex items-center gap-[7px] px-2.5 py-1 text-xs font-medium focus-visible:outline-2 ${
              on
                ? "bg-wash border-border-strong text-ink border"
                : "text-ink-muted border border-transparent"
            }`}
          >
            <span
              aria-hidden="true"
              className="size-2.5 rounded-full border-[1.5px]"
              style={{
                borderColor: COLORS[type],
                backgroundColor: on ? COLORS[type] : "transparent",
              }}
            />
            {LABELS[type]}
          </button>
        );
      })}
    </div>
  );
}
