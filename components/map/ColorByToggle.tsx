import type { ColorBy } from "@/lib/timeline/items";

const OPTIONS: { value: ColorBy; label: string }[] = [
  { value: "type", label: "Type" },
  { value: "book", label: "Book" },
];

type ColorByToggleProps = {
  value: ColorBy;
  onChange: (next: ColorBy) => void;
};

/** "Color by Type | Book". Book colours bars by book without a per-book legend; narrow books with the Filter. */
export function ColorByToggle({ value, onChange }: ColorByToggleProps) {
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="text-ink-muted">Color by</span>
      <div
        role="group"
        aria-label="Color by"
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
              className={`focus-visible:outline-link px-2.5 py-1 font-medium focus-visible:outline-2 ${
                active ? "bg-ink text-paper" : "bg-panel text-ink-secondary"
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
