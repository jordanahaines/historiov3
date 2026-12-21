"use client";

import { HandUnderline } from "./HandUnderline";
import { SubstackIcon } from "./SubstackIcon";
import { useOpenSubscribe } from "./SubscribeProvider";

/** "Subscribe for Updates" as a text link with the Substack mark and a hand-drawn underline. */
export function SubscribeButton() {
  const openSubscribe = useOpenSubscribe();
  return (
    <button
      type="button"
      onClick={openSubscribe}
      className="group text-ink focus-visible:outline-link flex flex-col gap-[3px] py-1 text-[15px] font-semibold focus-visible:outline-2"
    >
      <span className="flex items-center gap-2 whitespace-nowrap">
        <SubstackIcon />
        Subscribe for Updates
      </span>
      <HandUnderline className="stroke-type-event h-[7px] transition-opacity group-hover:opacity-70" />
    </button>
  );
}
