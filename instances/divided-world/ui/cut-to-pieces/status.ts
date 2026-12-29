/**
 * What the cover says to the card's effect (the engine mounts the two apart, one over the row and one in the post's effect slot), by play: how many pieces are in place, which the Lens shows, and that a piece has been
 * moved, which ends the card's cue. As Tune It Out's (tune-it-out/status.ts). It is the reader's own screen and goes nowhere: nothing is saved or sent.
 */
import { useEffect, useRef, useSyncExternalStore } from 'react';

export interface Count { readonly placed: number; readonly of: number }

/** What a count is kept by: a moment's puzzle is its own, apart from the live one of the same play. */
export const keyOf = (play: string, moment: boolean): string => (moment ? `moment ${play}` : play);

const counts = new Map<string, Count>();
const listeners = new Set<() => void>();

/** Say how far this play's puzzle is, or null when its cover is gone. */
export function setCount(play: string, count: Count | null): void {
  const was = counts.get(play);
  if (count === null ? !counts.delete(play) : was?.placed === count.placed && was.of === count.of) return;
  if (count !== null) counts.set(play, count);
  for (const l of [...listeners]) l();
}

export function useCount(play: string | undefined): Count | null {
  return useSyncExternalStore(
    (l) => { listeners.add(l); return () => { listeners.delete(l); }; },
    () => (play === undefined ? null : counts.get(play) ?? null),
    () => null,
  );
}

const moves = new Set<(play: string) => void>();

/** The reader has picked a piece of this play up, or dragged one. */
export function moved(play: string): void {
  for (const l of [...moves]) l(play);
}

/** Calls `then` whenever a piece of this play is moved, never on mount. */
export function useMoved(play: string | undefined, then: () => void): void {
  const now = useRef(then);
  now.current = then;
  useEffect(() => {
    if (play === undefined) return;
    const l = (which: string) => { if (which === play) now.current(); };
    moves.add(l);
    return () => { moves.delete(l); };
  }, [play]);
}
