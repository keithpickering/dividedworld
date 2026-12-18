/**
 * Stub, laid with the plan's acceptance pack (docs/plans/2026-12-18-front-door-moments-plan.md, Task 1): the front door's staged times and moments. The build replaces it.
 */
import type { Act, PlayMoment } from '../data/api.ts';

/** The door's own "now", the instant its rows, ends and effects are judged at: '2026-01-01T00:00:00.000Z'. */
export const STAGED_NOW: string = 'not built';

/** When the door's post `i` (0-based) of `n` was written: `n - i` days before STAGED_NOW, as an ISO string. */
export function stagedPostAt(_i: number, _n: number): string {
  throw new Error('not built');
}

/** When post `i`'s play `j` (0-based, in list order) landed: `j + 1` minutes after `stagedPostAt(i, n)`, as an ISO string. */
export function stagedPlayAt(_i: number, _j: number, _n: number): string {
  throw new Error('not built');
}

/** Play `j`'s moment on the door: the post's Act, its plays up to `j` (play `j` first), no saved states. */
export function stagedMoment(_post: Act, _plays: readonly Act[], _j: number): PlayMoment {
  throw new Error('not built');
}
