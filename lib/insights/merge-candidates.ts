/**
 * Merge-and-enrich: turns a highlight's researcher candidates into insights.
 *
 * For each candidate: shortlist the user's existing insights, ask the Matcher
 * whether one is the same real-world thing, then either create a new insight
 * or enrich the match (add the highlight's contribution, add the title as an
 * alias, regenerate the description from all contributions). Everything for a
 * highlight — insights, links, and the highlight's `researched` status —
 * commits in one transaction under a per-user advisory lock, so a replayed
 * step is a no-op and parallel highlights can't both create the same insight.
 *
 * The model calls (judge, synthesizer) run BEFORE the lock. Inside it each
 * candidate is re-shortlisted; if the options are unchanged the earlier
 * verdict is reused, otherwise the judge runs again under the lock. So the
 * lock is held only for fast DB work in the common case, and parallel
 * highlights don't queue behind each other's model calls.
 */
import {
  resolveMatch,
  type InsightMatcherInput,
  type InsightMatcherResult,
} from "@/lib/ai/agents/insight-matcher";
import type {
  InsightSynthesizerInput,
  InsightSynthesizerResult,
} from "@/lib/ai/agents/insight-synthesizer";
import {
  applyInsightEnrichment,
  createInsight,
  getHighlightOwner,
  getHighlightToResearch,
  getInsightForEnrichment,
  linkHighlightToInsight,
  listInsightContributions,
  listContributionsWith,
  markHighlightResearched,
  updateContributionIfChanged,
  shortlistInsightCandidates,
  withUserInsightLock,
  type Insight,
} from "@/lib/authz/insights";
import { db } from "@/lib/db";
import {
  contributionOf,
  normalizeCandidate,
  type NormalizedCandidate,
  type TypedCandidate,
} from "@/lib/insights/candidate";
import { describePeriod } from "@/lib/insights/period";

export type MergeDeps = {
  judge: (input: InsightMatcherInput) => Promise<InsightMatcherResult>;
  synthesize: (
    input: InsightSynthesizerInput,
  ) => Promise<InsightSynthesizerResult>;
};

export type MergeOutcome = {
  /** True when the highlight was already researched (or discarded): nothing done. */
  skipped: boolean;
  created: number;
  enriched: number;
  /** Candidates that resolved to an insight this highlight already feeds. */
  alreadyLinked: number;
};

type Shortlist = Awaited<ReturnType<typeof shortlistInsightCandidates>>;

/** What was decided for one candidate before the lock was taken. */
type Prepared = {
  candidate: NormalizedCandidate;
  contribution: string;
  /** The shortlist the judge saw; the verdict is only valid while it holds. */
  shortlist: Shortlist;
  matchedId: string | null;
  /** For a match: the contributions after this highlight's is added, and the description synthesized from them. */
  enrichment: { contributions: string[]; description: string } | null;
};

export async function mergeCandidatesForHighlight(
  highlightId: string,
  candidates: TypedCandidate[],
  deps: MergeDeps,
): Promise<MergeOutcome> {
  const userId = await getHighlightOwner(highlightId);
  if (!userId) throw new Error(`Highlight ${highlightId} not found`);

  // A replay of a finished highlight must not spend model calls.
  if (!(await getHighlightToResearch(db, highlightId))) {
    return { skipped: true, created: 0, enriched: 0, alreadyLinked: 0 };
  }

  // Phase 1, no lock and no transaction: the slow model calls. Waiters on the
  // lock would otherwise sit behind them and hit the statement timeout.
  const prepared: Prepared[] = [];
  for (const raw of candidates) {
    prepared.push(await prepareCandidate(userId, highlightId, raw, deps));
  }

  // Phase 2, under the lock: only fast DB work unless another highlight
  // changed something this one depends on.
  return withUserInsightLock(userId, async (tx) => {
    // Re-checked inside the lock: a concurrent or replayed run may have
    // finished this highlight while we waited.
    const highlight = await getHighlightToResearch(tx, highlightId);
    if (!highlight) {
      return { skipped: true, created: 0, enriched: 0, alreadyLinked: 0 };
    }

    const outcome: MergeOutcome = {
      skipped: false,
      created: 0,
      enriched: 0,
      alreadyLinked: 0,
    };

    // Insights this run already linked the highlight to (a second candidate
    // resolving to the first one's insight adds nothing). A link from an
    // earlier run is a reprocessed highlight: its contribution is refreshed.
    const linkedThisRun = new Set<string>();

    for (const prep of prepared) {
      const { candidate, contribution } = prep;
      const shortlist = await shortlistInsightCandidates(tx, userId, candidate);

      // The verdict holds only if the options are exactly what the judge saw.
      // Otherwise (another highlight created or enriched an insight meanwhile,
      // or an earlier candidate of this highlight did) judge again, here.
      const reuse = sameShortlist(prep.shortlist, shortlist);
      const matchedId = reuse
        ? prep.matchedId
        : await findMatch(candidate, shortlist, deps);

      if (!matchedId) {
        const insightId = await createInsight(tx, userId, candidate);
        await linkHighlightToInsight(tx, {
          insightId,
          highlightId,
          contribution,
        });
        linkedThisRun.add(insightId);
        outcome.created += 1;
        continue;
      }

      const linked = await linkHighlightToInsight(tx, {
        insightId: matchedId,
        highlightId,
        contribution,
      });
      if (linked) {
        linkedThisRun.add(matchedId);
      } else {
        const changed =
          !linkedThisRun.has(matchedId) &&
          (await updateContributionIfChanged(tx, {
            insightId: matchedId,
            highlightId,
            contribution,
          }));
        if (!changed) {
          outcome.alreadyLinked += 1;
          continue;
        }
        linkedThisRun.add(matchedId);
      }

      const insight = await getInsightForEnrichment(tx, matchedId);
      if (!insight) throw new Error(`Insight ${matchedId} not found`);
      const contributions = await listInsightContributions(tx, matchedId);
      const description =
        reuse &&
        prep.enrichment &&
        sameStrings(prep.enrichment.contributions, contributions)
          ? prep.enrichment.description
          : await describe(insight, contributions, deps);
      await applyInsightEnrichment(tx, matchedId, {
        description,
        newTitle: candidate.title,
      });
      outcome.enriched += 1;
    }

    await markHighlightResearched(tx, highlightId);
    return outcome;
  });
}

/** Shortlists, judges and (on a match) synthesizes, all outside the lock and writing nothing. */
async function prepareCandidate(
  userId: string,
  highlightId: string,
  raw: TypedCandidate,
  deps: MergeDeps,
): Promise<Prepared> {
  const candidate = normalizeCandidate(raw);
  const contribution = contributionOf(candidate);
  const shortlist = await shortlistInsightCandidates(db, userId, candidate);
  const matchedId = await findMatch(candidate, shortlist, deps);
  if (!matchedId) {
    return { candidate, contribution, shortlist, matchedId, enrichment: null };
  }

  const insight = await getInsightForEnrichment(db, matchedId);
  if (!insight) throw new Error(`Insight ${matchedId} not found`);
  const contributions = await listContributionsWith(
    db,
    matchedId,
    highlightId,
    contribution,
  );
  const description = await describe(insight, contributions, deps);
  return {
    candidate,
    contribution,
    shortlist,
    matchedId,
    enrichment: { contributions, description },
  };
}

/** One contribution is used verbatim; more are synthesized into one description. */
async function describe(
  insight: { title: string; type: Insight["type"] },
  contributions: string[],
  deps: MergeDeps,
): Promise<string> {
  if (contributions.length === 1) return contributions[0];
  const result = await deps.synthesize({
    title: insight.title,
    type: insight.type,
    contributions,
  });
  return result.description;
}

/** Same insights in the same order with the same content (title, aliases, description, period, place). */
function sameShortlist(a: Shortlist, b: Shortlist): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function sameStrings(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((value, i) => value === b[i]);
}

/**
 * Asks the Matcher about the shortlist. Any failure of the judge (after the
 * SDK's own retries) is treated as "no match": a duplicate is cheaper than a
 * wrong merge, and one flaky call shouldn't fail the whole highlight.
 */
async function findMatch(
  candidate: NormalizedCandidate,
  shortlist: Awaited<ReturnType<typeof shortlistInsightCandidates>>,
  deps: MergeDeps,
): Promise<string | null> {
  if (shortlist.length === 0) return null;
  try {
    const result = await deps.judge({
      candidate: {
        type: candidate.type,
        title: candidate.title,
        description: candidate.description,
        period: describePeriod(candidate.period),
        locationHint: candidate.point
          ? `${candidate.point.lat.toFixed(2)}, ${candidate.point.lng.toFixed(2)}`
          : null,
      },
      options: shortlist.map((option) => ({
        title: option.title,
        aliases: option.aliases,
        description: option.description,
        period: describePeriod({
          startsYear: option.startsYear,
          startsMonth: option.startsMonth,
          startsDay: option.startsDay,
          endsYear: option.endsYear,
          endsMonth: option.endsMonth,
          endsDay: option.endsDay,
        }),
        locationName: option.locationName,
      })),
    });
    const index = resolveMatch(result, shortlist.length);
    return index === null ? null : shortlist[index].id;
  } catch (error) {
    console.warn("Insight matcher failed; creating a new insight", error);
    return null;
  }
}
