import type { ReactNode } from "react";

type PanelFooterProps = {
  children: ReactNode;
  hint?: string;
};

/** A view panel's hairline footer: a status line on the left, a hint on the right. */
export function PanelFooter({ children, hint }: PanelFooterProps) {
  return (
    <div className="border-border bg-panel text-ink-secondary flex h-9 shrink-0 items-center justify-between gap-4 border-t px-5 text-xs">
      <span className="truncate">{children}</span>
      {hint ? <span className="text-ink-muted truncate">{hint}</span> : null}
    </div>
  );
}
