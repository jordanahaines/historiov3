import Link from "next/link";
import { LuArrowRight } from "react-icons/lu";

import { DEMO_LIBRARY_HREF } from "@/lib/landing/links";

const SIZES = {
  sm: "h-10 px-4",
  md: "h-12 px-[22px]",
  lg: "h-14 px-7",
};

/** The primary call to action: opens the demo library. */
export function CheckItOutLink({ size = "md" }: { size?: keyof typeof SIZES }) {
  return (
    <Link
      href={DEMO_LIBRARY_HREF}
      className={`bg-ink text-paper focus-visible:outline-link inline-flex shrink-0 items-center gap-2.5 text-[15px] font-semibold whitespace-nowrap hover:bg-[#3d372f] focus-visible:outline-2 focus-visible:outline-offset-2 ${SIZES[size]}`}
    >
      Check it Out
      <LuArrowRight aria-hidden="true" className="size-4" />
    </Link>
  );
}
