import { z } from "zod";

import { GITHUB_REPO } from "./links";

const repoSchema = z.object({ stargazers_count: z.number().int().min(0) });

/** The repo's star count, cached for a day; null when GitHub can't be reached. */
export async function getGitHubStars(): Promise<number | null> {
  try {
    const res = await fetch(`https://api.github.com/repos/${GITHUB_REPO}`, {
      headers: { Accept: "application/vnd.github+json" },
      next: { revalidate: 86_400 },
      signal: AbortSignal.timeout(5_000),
    });
    if (!res.ok) return null;
    const parsed = repoSchema.safeParse(await res.json());
    return parsed.success ? parsed.data.stargazers_count : null;
  } catch {
    return null;
  }
}
