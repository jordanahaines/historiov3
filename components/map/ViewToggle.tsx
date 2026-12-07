const OPTIONS = ["Map", "Split", "Timeline"] as const;

/**
 * The Map | Split | Timeline switch. Only Timeline is live; Map and Split are
 * disabled until the Library Map (1.07) and side-by-side view (1.09) ship.
 */
export function ViewToggle() {
  return (
    <div
      role="group"
      aria-label="View"
      className="border-border-strong flex border"
    >
      {OPTIONS.map((option) => {
        const active = option === "Timeline";
        return (
          <button
            key={option}
            type="button"
            disabled={!active}
            aria-pressed={active}
            title={active ? undefined : "Coming soon"}
            className={`px-4 py-1.5 text-[13px] font-medium disabled:cursor-not-allowed ${
              active ? "bg-ink text-paper" : "text-ink-muted"
            }`}
          >
            {option}
          </button>
        );
      })}
    </div>
  );
}
