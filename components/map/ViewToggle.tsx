import type { MapViewMode } from "@/lib/timeline/url-state";

const OPTIONS: { value: MapViewMode; label: string }[] = [
  { value: "map", label: "Map" },
  { value: "split", label: "Split" },
  { value: "timeline", label: "Timeline" },
];

type ViewToggleProps = {
  value: MapViewMode;
  onChange: (next: MapViewMode) => void;
};

/** The Map | Split | Timeline switch. */
export function ViewToggle({ value, onChange }: ViewToggleProps) {
  return (
    <div
      role="group"
      aria-label="View"
      className="border-border-strong flex border"
    >
      {OPTIONS.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={`focus-visible:outline-link px-4 py-1.5 text-[13px] font-medium focus-visible:outline-2 ${
              active ? "bg-ink text-paper" : "text-ink-secondary"
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
