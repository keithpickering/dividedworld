/**
 * What each set says it is showing, by key (the play's id for a row's cover, which the card's effect reads; a mount's own for a set an effect stands over a content area, so one play drawn twice keeps two sets of words): the row's Cover writes it as the dials turn and the card's Effect reads it for the Lens (the engine mounts the two
 * apart, one over the row and one in the post's effect slot, so they share it here). It is the reader's own screen and goes nowhere: nothing is saved or sent.
 */
import { useEffect, useRef, useSyncExternalStore } from 'react';

const words = new Map<string, string>();
const listeners = new Set<() => void>();

/** Say what the set for this play shows, or null when the set is gone. */
export function setSetWords(play: string, said: string | null): void {
  if (said === null ? !words.delete(play) : words.get(play) === said) return;
  if (said !== null) words.set(play, said);
  for (const l of [...listeners]) l();
}

/** What the set for this play says it shows now, or null where none is drawn (the row is open, or the post has no row). */
export function useSetWords(play: string | undefined): string | null {
  return useSyncExternalStore(
    (l) => { listeners.add(l); return () => { listeners.delete(l); }; },
    () => (play === undefined ? null : words.get(play) ?? null),
    () => null,
  );
}

const turns = new Set<(play: string) => void>();

/** A dial of the set for this play has been turned by the reader (the row's Cover says it; a moment's set never does). */
export function dialTurned(play: string): void {
  for (const l of [...turns]) l(play);
}

/** Calls `then` whenever a dial of the set for this play is turned, never on mount. */
export function useDialTurned(play: string | undefined, then: () => void): void {
  const now = useRef(then);
  now.current = then;
  useEffect(() => {
    if (play === undefined) return;
    const l = (turned: string) => { if (turned === play) now.current(); };
    turns.add(l);
    return () => { turns.delete(l); };
  }, [play]);
}
