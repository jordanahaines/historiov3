import { LuGithub } from "react-icons/lu";

import { GITHUB_URL } from "@/lib/landing/links";

/** GitHub's star button; the count only appears once there are stars to show. */
export function GitHubStarLink({ stars }: { stars: number | null }) {
  const showCount = stars !== null && stars > 0;
  const label = showCount
    ? `Star Historio on GitHub (${stars} stars)`
    : "Star Historio on GitHub";

  return (
    <a
      href={GITHUB_URL}
      target="_blank"
      rel="noreferrer"
      aria-label={label}
      className="border-border-strong focus-visible:outline-link flex h-9 items-stretch overflow-hidden rounded-[4px] border text-[13px] font-semibold focus-visible:outline-2"
    >
      <span className="bg-paper hover:bg-wash/60 text-ink flex items-center gap-1.5 px-2.5">
        <LuGithub aria-hidden="true" className="size-4" />
        Star
      </span>
      {showCount ? (
        <span className="border-border-strong text-ink-secondary flex items-center border-l px-2.5">
          {stars}
        </span>
      ) : null}
    </a>
  );
}
