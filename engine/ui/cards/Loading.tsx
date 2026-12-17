/**
 * What a card's lazy Effect or Cover draws while its code loads (engine/ui/cards/Effects.tsx, engine/ui/thread/cover.tsx): the same children (or the plain cover), and it says the post is busy
 * (settling.ts) from the commit that draws it until the real one replaces it, so a test that waits on the post's content area does not pass before the card has said anything. The mark is
 * set in a layout effect, so it is on in the commit that draws the fallback, and cleared in its cleanup.
 *
 * Its ids begin with `LOAD_PREFIX` (settling.ts), which is what makes the store say `loading()` and the content area carry `data-kb-loading`; a caller's id that does not would only say busy.
 */
import { useLayoutEffect, type ReactNode } from 'react';
import type { Settling } from './settling.ts';

/* The clears still waiting for their frame, by store and key: a fallback drawn again before the frame comes takes its own clear back. */
const pending = new WeakMap<Settling, Map<string, number>>();

/**
 * The key is cleared one frame after the fallback goes, not at once: the loaded card says its own busy from a passive effect, which runs after the commit that took the fallback away, and a
 * waiter that looked between the two would see the area unmarked. The clear comes a frame later, or at once where there are no frames; a hidden tab runs no frames, and nothing reads the mark in play, so
 * a clear that waits there harms nothing. It only ever clears this key, which the loaded card does not use.
 */
export function Loading({ settles, id, children }: { readonly settles: Settling; readonly id: string; readonly children?: ReactNode }) {
  useLayoutEffect(() => {
    const mine = pending.get(settles) ?? new Map<string, number>();
    pending.set(settles, mine);
    const was = mine.get(id);
    if (was !== undefined) { cancelAnimationFrame(was); mine.delete(id); }
    settles.set(id, true);
    return () => {
      const clear = () => { mine.delete(id); settles.set(id, false); };
      if (typeof requestAnimationFrame === 'function') mine.set(id, requestAnimationFrame(clear)); else clear();
    };
  }, [settles, id]);
  return <>{children}</>;
}
