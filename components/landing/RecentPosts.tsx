import { LuArrowUpRight } from "react-icons/lu";

import type { SubstackPost } from "@/lib/landing/substack-feed";

/** The newest Substack posts; renders nothing when there are none. */
export function RecentPosts({ posts }: { posts: SubstackPost[] }) {
  if (posts.length === 0) return null;
  return (
    <aside
      aria-labelledby="recent-posts"
      className="border-border flex w-full shrink-0 flex-col gap-3 self-start rounded-md border px-6 py-5 lg:w-[360px]"
    >
      <h3
        id="recent-posts"
        className="text-ink-secondary text-xs font-semibold tracking-[1.6px]"
      >
        RECENT POSTS
      </h3>
      <ul className="divide-border flex flex-col divide-y">
        {posts.map((post) => (
          <li key={post.url}>
            <a
              href={post.url}
              target="_blank"
              rel="noreferrer"
              className="group focus-visible:outline-link flex items-center justify-between gap-3 py-3 focus-visible:outline-2"
            >
              <span className="font-serif text-lg leading-[23px] font-medium group-hover:underline">
                {post.title}
              </span>
              <LuArrowUpRight
                aria-hidden="true"
                className="text-ink-muted size-3.5 shrink-0"
              />
            </a>
          </li>
        ))}
      </ul>
    </aside>
  );
}
