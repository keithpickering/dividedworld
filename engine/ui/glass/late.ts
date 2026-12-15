// A stub the build replaces: a late batch of entrants (names and types only, none of the behavior).
import type { Entrant, EntranceRole } from './entrance.ts';

/** How long, before `pace`, an entrance stays open at the least: the body's start. */
export const OPEN_MS = 260;
/** One entrant of a read, as `readEntrants` gives it without its element. */
export interface Read { readonly role: EntranceRole; readonly within: number; readonly head: boolean }
export interface LateBatch {
  /** The fresh entrants, in the read's order, as a list `entrance` takes. */
  readonly entrants: readonly Entrant[];
  /** For each of `entrants`, its index in the read. */
  readonly from: readonly number[];
}
export function lateBatch(_read: readonly Read[], _fresh: readonly boolean[]): LateBatch {
  throw new Error('not built');
}
export function lateShift(
  _elapsed: number,
  _opts: { readonly pace: number; readonly kind: 'full' | 'brief'; readonly headPlayed: boolean; readonly headInBatch: boolean },
): number {
  throw new Error('not built');
}
