/**
 * When each window of a flock arrives (docs/plans/2026-12-19-adflock-toys-design.md, section 2): the first at once and each next after a gap drawn from `ARRIVAL_GAP`, so never more than three in any
 * second and nothing reads as flashing. Pure: the times are milliseconds after the start, one draw of `random` for each gap, in the deal's order; no window and one window draw nothing.
 */
export const ARRIVAL_GAP = { min: 340, max: 600 };

export function arrivalTimes(n: number, random: () => number): number[] {
  const times: number[] = [];
  let at = 0;
  for (let i = 0; i < n; i++) {
    if (i > 0) at += ARRIVAL_GAP.min + random() * (ARRIVAL_GAP.max - ARRIVAL_GAP.min);
    times.push(at);
  }
  return times;
}
