import { periodValues } from "@/lib/insights/period";
import type { LibraryInsight } from "@/lib/library/types";
import { inBounds, type Bounds } from "@/lib/map/geometry";

export type YearRange = { startYear: number; endYear: number };

/**
 * Split view's "link views": the map shows what the timeline's visible range
 * covers. An insight overlaps the range when its period touches it. A null
 * range (not yet reported) filters nothing. The open insight always stays.
 */
export function filterByRange(
  insights: LibraryInsight[],
  range: YearRange | null,
  keepId: string | null,
): LibraryInsight[] {
  if (!range) return insights;
  return insights.filter((insight) => {
    if (insight.id === keepId) return true;
    const { start, end } = periodValues(insight.period);
    return start <= range.endYear && end >= range.startYear;
  });
}

/**
 * The timeline shows what the map's visible area covers. Insights with no
 * location can't be inside any area, so they drop out (and are counted so the
 * footer can say so) -- but only while the map is actually narrowing: when its
 * area already holds every located insight (fully zoomed out), nothing is
 * filtered. A null box filters nothing. The open insight always stays.
 */
export function filterByBounds(
  insights: LibraryInsight[],
  bounds: Bounds | null,
  keepId: string | null,
): { insights: LibraryInsight[]; unlocated: number } {
  if (!bounds) return { insights, unlocated: 0 };
  const showsAllLocated = insights.every(
    (insight) => !insight.location || inBounds(insight.location, bounds),
  );
  if (showsAllLocated) return { insights, unlocated: 0 };
  let unlocated = 0;
  const kept = insights.filter((insight) => {
    if (insight.id === keepId) return true;
    if (!insight.location) {
      unlocated += 1;
      return false;
    }
    return inBounds(insight.location, bounds);
  });
  return { insights: kept, unlocated };
}
