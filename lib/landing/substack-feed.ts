import { z } from "zod";

import { SUBSTACK_FEED_URL } from "./links";

export type SubstackPost = { title: string; url: string };

const postSchema = z.object({
  title: z.string().trim().min(1),
  url: z.url({ protocol: /^https$/ }),
});

const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&apos;": "'",
};

function decode(text: string): string {
  const cdata = text.match(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/);
  if (cdata) return cdata[1];
  return text.replace(/&(amp|lt|gt|quot|apos|#39);/g, (m) => ENTITIES[m]);
}

function tag(item: string, name: string): string | undefined {
  const match = item.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`));
  return match ? decode(match[1]) : undefined;
}

/**
 * The newest posts in a Substack RSS document, in feed order (newest first).
 * Items without a title or an https link are skipped.
 */
export function parseSubstackFeed(xml: string, limit = 2): SubstackPost[] {
  const items = xml.match(/<item>[\s\S]*?<\/item>/g) ?? [];
  const posts: SubstackPost[] = [];
  for (const item of items) {
    const parsed = postSchema.safeParse({
      title: tag(item, "title"),
      url: tag(item, "link")?.trim(),
    });
    if (parsed.success) posts.push(parsed.data);
    if (posts.length >= limit) break;
  }
  return posts;
}

/**
 * The two newest Substack posts, cached for a day. Returns an empty list when
 * the feed can't be read, so the Recent posts box simply doesn't render.
 */
export async function getRecentSubstackPosts(): Promise<SubstackPost[]> {
  try {
    const res = await fetch(SUBSTACK_FEED_URL, {
      next: { revalidate: 86_400 },
      signal: AbortSignal.timeout(5_000),
    });
    if (!res.ok) return [];
    return parseSubstackFeed(await res.text());
  } catch {
    return [];
  }
}
