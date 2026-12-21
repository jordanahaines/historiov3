/** External destinations used by the public landing page. */
export const SUBSTACK_URL = "https://learnbuildteach.substack.com";
/** Substack's own subscribe widget; its CSP allows framing from any site. */
export const SUBSTACK_EMBED_URL = `${SUBSTACK_URL}/embed`;

export const GITHUB_REPO = "jordanahaines/historiov3";
export const GITHUB_URL = `https://github.com/${GITHUB_REPO}`;

export const KALOSAL_URL = "https://kalosal.com";

/** In-app demo destinations (the forced viewer is a read-only demo on production). */
export const DEMO_LIBRARY_HREF = "/library";
export const DEMO_MAP_HREF = "/map?view=split";

export type SubstackPost = { title: string; url: string };

/** The Building Historio series on Substack, newest first. */
export const HISTORIO_POSTS: SubstackPost[] = [
  {
    title: "Building Historio: Episode 1. Which Feature First?",
    url: `${SUBSTACK_URL}/p/building-historio-episode-1-which`,
  },
  {
    title: "Building Historio: Episode 0",
    url: `${SUBSTACK_URL}/p/building-historio-episode-0`,
  },
];
