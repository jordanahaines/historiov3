import Link from "next/link";
import { LuArrowRight, LuColumns2 } from "react-icons/lu";

type DemoLinkProps = {
  label: string;
  /** Omit for a feature that isn't built yet: renders a disabled "Coming soon" button. */
  href?: string;
  icon?: "arrow" | "split";
};

const base =
  "inline-flex h-10 w-fit items-center gap-2 px-4 text-sm font-semibold whitespace-nowrap";

/** The outlined demo button under a How It Works step. */
export function DemoLink({ label, href, icon = "arrow" }: DemoLinkProps) {
  if (!href) {
    return (
      <button
        type="button"
        disabled
        className={`${base} border-border-strong text-ink-muted cursor-not-allowed border-[1.5px]`}
      >
        {label}
        <span className="bg-panel text-ink-muted rounded-[10px] px-2 py-0.5 text-[11px] font-medium">
          Coming soon
        </span>
      </button>
    );
  }

  const Icon = icon === "split" ? LuColumns2 : LuArrowRight;
  return (
    <Link
      href={href}
      className={`${base} border-ink text-ink hover:bg-wash/60 focus-visible:outline-link border-[1.5px] focus-visible:outline-2 focus-visible:outline-offset-2`}
    >
      {label}
      <Icon aria-hidden="true" className="size-4" />
    </Link>
  );
}
