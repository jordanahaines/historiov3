import type { Metadata } from "next";

import { LandingPage } from "@/components/landing/LandingPage";
import { getGitHubStars } from "@/lib/landing/github-stars";
import { getRecentSubstackPosts } from "@/lib/landing/substack-feed";

export const metadata: Metadata = {
  title: "Historio: find the connections between your favorite histories",
  description:
    "Historio uses AI to distill the people, places, events and ideas from your favorite histories, then plots them on interactive maps and timelines so you can see where they connect.",
};

/** Public landing page: never redirects, whether or not there is a viewer. */
export default async function HomePage() {
  const [stars, posts] = await Promise.all([
    getGitHubStars(),
    getRecentSubstackPosts(),
  ]);
  return <LandingPage stars={stars} posts={posts} />;
}
