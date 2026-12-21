import { afterEach, describe, expect, it, vi } from "vitest";

import { getRecentSubstackPosts, parseSubstackFeed } from "./substack-feed";

const FEED = `<?xml version="1.0"?><rss><channel>
<title><![CDATA[Learn Build Teach]]></title>
<item><title><![CDATA[Living in Minneapolis]]></title><link>https://learnbuildteach.substack.com/p/living-in-minneapolis</link></item>
<item><title>Tea &amp; Empire</title><link>https://learnbuildteach.substack.com/p/tea</link></item>
<item><title>Third post</title><link>https://learnbuildteach.substack.com/p/third</link></item>
</channel></rss>`;

afterEach(() => vi.unstubAllGlobals());

describe("parseSubstackFeed", () => {
  it("returns the newest two posts with decoded titles", () => {
    expect(parseSubstackFeed(FEED)).toEqual([
      {
        title: "Living in Minneapolis",
        url: "https://learnbuildteach.substack.com/p/living-in-minneapolis",
      },
      {
        title: "Tea & Empire",
        url: "https://learnbuildteach.substack.com/p/tea",
      },
    ]);
  });

  it("skips items without a title or an https link", () => {
    const xml = `<item><title></title><link>https://x.test/a</link></item>
      <item><title>Bad link</title><link>javascript:alert(1)</link></item>
      <item><title>Good</title><link>https://x.test/b</link></item>`;
    expect(parseSubstackFeed(xml)).toEqual([
      { title: "Good", url: "https://x.test/b" },
    ]);
  });

  it("returns nothing for a document with no items", () => {
    expect(parseSubstackFeed("<html>not a feed</html>")).toEqual([]);
  });
});

describe("getRecentSubstackPosts", () => {
  it("returns an empty list when the feed request fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    expect(await getRecentSubstackPosts()).toEqual([]);
  });

  it("returns an empty list on a non-OK response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("nope", { status: 503 })),
    );
    expect(await getRecentSubstackPosts()).toEqual([]);
  });
});
