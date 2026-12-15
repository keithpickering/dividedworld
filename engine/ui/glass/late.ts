/**
 * A late batch of glass entrants: pure, importing only types from `entrance.ts`. Entrants that arrive after a screen's
 * entrance began (a pane that loaded its rows late) are picked from the screen's read and turned into a list `entrance`
 * takes, and `lateShift` says how long to hold the batch so its body starts no sooner than a full entrance's body would.
 * Nothing here touches a page, a clock or a random source.
 */
import type { Entrant, EntranceRole } from './entrance.ts';

/** How long, before `pace`, an entrance stays open at the least: the body's start. */
export const OPEN_MS = 260;
/** Where a head's own beats start, before `pace`: the slab's start, the earliest of them. */
const HEAD_START_MS = 60;
/** One entrant of a read, as `readEntrants` gives it without its element. */
export interface Read { readonly role: EntranceRole; readonly within: number; readonly head: boolean }
export interface LateBatch {
  /** The fresh entrants, in the read's order, as a list `entrance` takes. */
  readonly entrants: readonly Entrant[];
  /** For each of `entrants`, its index in the read. */
  readonly from: readonly number[];
}

/**
 * The fresh entrants of `read`, in order. A parent that is fresh is named by its index in the batch; one that is not, or
 * none, is -1, so a grandchild of a fresh entrant is not re-parented past one that is left out.
 */
export function lateBatch(read: readonly Read[], fresh: readonly boolean[]): LateBatch {
  if (read.length !== fresh.length) throw new RangeError(`read has ${read.length} entrants but fresh has ${fresh.length}`);
  const index = new Map<number, number>();
  const entrants: Entrant[] = [];
  const from: number[] = [];
  read.forEach((e, i) => {
    if (!fresh[i]) return;
    index.set(i, entrants.length);
    entrants.push({ role: e.role, within: index.get(e.within) ?? -1, head: e.head === true });
    from.push(i);
  });
  return { entrants, from };
}

/**
 * Milliseconds added to every beat and fill of a batch read `elapsed` milliseconds after its screen's entrance began: what
 * is left of the body's start (less the head's own start) at that moment, never below 0. It is 0 for a brief entrance, for
 * a batch that holds the head, and where the head has not played.
 */
export function lateShift(
  elapsed: number,
  opts: { readonly pace: number; readonly kind: 'full' | 'brief'; readonly headPlayed: boolean; readonly headInBatch: boolean },
): number {
  const { pace } = opts;
  if (typeof pace !== 'number' || !Number.isFinite(pace) || pace <= 0) throw new RangeError(`pace must be a finite number above 0, not ${String(pace)}`);
  if (typeof elapsed !== 'number' || !Number.isFinite(elapsed) || elapsed < 0) throw new RangeError(`elapsed must be a finite number of 0 or more, not ${String(elapsed)}`);
  if (opts.kind === 'brief' || opts.headInBatch || !opts.headPlayed) return 0;
  return Math.max(0, Math.round(OPEN_MS * pace) - Math.round(HEAD_START_MS * pace) - Math.round(elapsed));
}
