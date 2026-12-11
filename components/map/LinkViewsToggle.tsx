type LinkViewsToggleProps = {
  linked: boolean;
  onChange: (next: boolean) => void;
  /** Whether the link is currently narrowing either view. */
  canReset: boolean;
  onReset: () => void;
};

/** Split view: "Filter each view by the other", with a Reset that re-fits both views. */
export function LinkViewsToggle({
  linked,
  onChange,
  canReset,
  onReset,
}: LinkViewsToggleProps) {
  return (
    <div className="flex items-center gap-3 text-xs whitespace-nowrap">
      <label className="text-ink-secondary flex cursor-pointer items-center gap-2">
        <input
          type="checkbox"
          checked={linked}
          onChange={(event) => onChange(event.target.checked)}
          className="accent-ink size-4"
        />
        Filter each view by the other
      </label>
      {linked ? (
        <button
          type="button"
          onClick={onReset}
          disabled={!canReset}
          className="text-link focus-visible:outline-link underline-offset-2 hover:underline focus-visible:outline-2 disabled:opacity-40 disabled:hover:no-underline"
        >
          Reset
        </button>
      ) : null}
    </div>
  );
}
