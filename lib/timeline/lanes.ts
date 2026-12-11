type LaneInput = {
  id: string;
  startYear: number;
  endYear: number;
  title: string;
};

const LABEL_CHAR_PX = 6.5;
const LABEL_PAD_PX = 20;
const MIN_BAR_PX = 9;

/**
 * Assigns every item a fixed lane (row) so that, at the fit-all zoom, no bar or
 * its label overlaps another in its lane. vis-timeline's own stacking only
 * looks at the items currently on screen, so bars jump between rows as you pan;
 * a lane computed once for all items doesn't. Zooming in only makes labels
 * shorter relative to the time axis, so the layout stays collision-free.
 */
export function assignLanes(
  items: LaneInput[],
  fitStartYear: number,
  fitEndYear: number,
  widthPx: number,
): Map<string, number> {
  const yearsPerPx =
    Math.max(fitEndYear - fitStartYear, 1e-9) / Math.max(widthPx, 1);
  const sorted = [...items].sort(
    (a, b) => a.startYear - b.startYear || b.endYear - a.endYear,
  );
  const laneEnds: number[] = []; // year at which each lane is free again
  const lanes = new Map<string, number>();
  for (const item of sorted) {
    const barPx = Math.max(
      (item.endYear - item.startYear) / yearsPerPx,
      MIN_BAR_PX,
    );
    const occupiedUntil =
      item.startYear +
      (barPx + item.title.length * LABEL_CHAR_PX + LABEL_PAD_PX) * yearsPerPx;
    let lane = laneEnds.findIndex((free) => free <= item.startYear);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(0);
    }
    laneEnds[lane] = occupiedUntil;
    lanes.set(item.id, lane);
  }
  return lanes;
}
