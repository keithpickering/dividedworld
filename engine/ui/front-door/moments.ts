/**
 * The front door's staged times and the moment of one of its plays (docs/plans/2026-12-18-front-door-moments-design.md, section 2).
 * The instance writes no times: every post and play on the door is placed from the order the instance lists them in. The door's own "now"
 * is STAGED_NOW; post `i` of `n` was written `n - i` days before it, and its play `j` landed `j + 1` minutes after its post, so a play's
 * time rises with list order (the order `frontDoorProblems` lands each play in). A post holds at most 1,439 plays, the most whose minutes
 * fit in the day before the next post. A play's moment holds that play and the plays listed before it, each as it landed with no saved
 * state: the door has one frozen "now", so "as it landed" is the only "then" it can claim.
 */
import type { Act, PlayMoment } from '../data/api.ts';

const MINUTE = 60_000;
const DAY = 86_400_000;
/** The minutes a post's plays are staged in: the day before the next post. Play `j` lands at minute `j + 1`. */
const PLAYS_IN_A_DAY = 1440;
/** The most plays a door post holds: those whose minutes fall before the next post (`frontDoorProblems` holds the door to it). */
export const MOST_POST_PLAYS = PLAYS_IN_A_DAY - 1;

/** The door's own "now", the instant its rows, ends and effects are judged at. */
export const STAGED_NOW = '2026-01-01T00:00:00.000Z';

function checkPost(i: number, n: number): void {
  if (!Number.isInteger(i) || !Number.isInteger(n) || i < 0 || i >= n) throw new RangeError(`post ${i} of ${n} is not a place in the door`);
}

/** When the door's post `i` (0-based) of `n` was written: `n - i` days before STAGED_NOW. */
export function stagedPostAt(i: number, n: number): string {
  checkPost(i, n);
  return new Date(Date.parse(STAGED_NOW) - (n - i) * DAY).toISOString();
}

/** When post `i`'s play `j` (0-based, in list order) landed: `j + 1` minutes after `stagedPostAt(i, n)`. */
export function stagedPlayAt(i: number, j: number, n: number): string {
  checkPost(i, n);
  if (!Number.isInteger(j) || j < 0 || j >= PLAYS_IN_A_DAY) throw new RangeError(`play ${j} is not a place in a post of the door`);
  return new Date(Date.parse(stagedPostAt(i, n)) + (j + 1) * MINUTE).toISOString();
}

/** Play `j`'s moment on the door: the post's Act, the play first and then the plays before it in list order, no saved states. */
export function stagedMoment(post: Act, plays: readonly Act[], j: number): PlayMoment {
  if (!Number.isInteger(j) || j < 0 || j >= plays.length) throw new RangeError(`play ${j} is not one of the post's ${plays.length}`);
  const play = plays[j]!;
  return {
    version: post,
    layers: [{ act: play, state: null }, ...plays.slice(0, j).map((act) => ({ act, state: null }))],
    above: [],
    recorded: true,
    at: play.createdAt,
  };
}
