import Image from "next/image";
import { FcKindle } from "react-icons/fc";
import { LuPencil } from "react-icons/lu";

export type SyncSource = "kindle_scribe" | "readwise";

/** The mark for an import source: Kindle with a pencil for Scribe, the Readwise mark for Readwise. */
export function SourceIcon({ source }: { source: SyncSource }) {
  if (source === "readwise") {
    return (
      <Image
        src="/icons/readwise.png"
        alt=""
        width={24}
        height={24}
        className="size-6 shrink-0 rounded-sm"
      />
    );
  }
  return (
    <span aria-hidden="true" className="relative inline-flex shrink-0">
      <FcKindle className="size-6" />
      <span className="bg-panel border-border-strong absolute -right-1.5 -bottom-1 flex size-3.5 items-center justify-center rounded-full border">
        <LuPencil className="text-ink size-2" />
      </span>
    </span>
  );
}
