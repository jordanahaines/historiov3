import { Tooltip } from "@heroui/react";

type LinkViewsToggleProps = {
  linked: boolean;
  onChange: (next: boolean) => void;
  /** Whether the link is currently narrowing either view. */
  canReset: boolean;
  onReset: () => void;
};

const TOOLTIP_TEXT =
  "When you zoom in on the map, only insights you see on the map will be visible on the timeline. When you zoom on the timeline, only the events visible on timeline will appear on map";

/** Split view: "Filter each view by the other", with a Reset that re-fits both views. */
export function LinkViewsToggle({
  linked,
  onChange,
  canReset,
  onReset,
}: LinkViewsToggleProps) {
  return (
    <Tooltip isDisabled={!linked} delay={400}>
      <Tooltip.Trigger className="flex items-center gap-3 text-xs whitespace-nowrap">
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
            className="bg-ink text-paper focus-visible:outline-link relative inline-flex h-7 items-center px-3 text-xs font-medium hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-40 disabled:hover:opacity-40"
          >
            Reset
            {canReset ? (
              <span
                role="img"
                aria-label="A view is filtering the other"
                className="bg-link border-panel absolute -top-1 -right-1 size-2.5 rounded-full border-2"
              />
            ) : null}
          </button>
        ) : null}
      </Tooltip.Trigger>
      <Tooltip.Content className="max-w-xs text-xs">
        {TOOLTIP_TEXT}
      </Tooltip.Content>
    </Tooltip>
  );
}
