/**
 * Holding still what a play form reads (issue #2544). A play changes what its own form is drawn from: the target then carries the card, the price and the wallet move, a pierce is spent. All of
 * that reaches the form before it is gone from the page, since it waits for the wallet's read and then for its close to play out, and a form that drew it would refuse, reprice or offer again a
 * play that went through. So each thing the form reads that a play can change is read through `useStill`: while `held` is set it answers what it answered last, and once let go it answers what is
 * true now, at the next render. Whoever sets or clears `held` sees to that render.
 */
import { useRef, type RefObject } from 'react';

/** Whether what is read is held as it was; a ref, so it holds from the very moment it is set, before the store's own update draws. */
export type Held = RefObject<boolean>;

export function useStill<T>(held: Held, now: T): T {
  const last = useRef(now);
  if (!held.current) last.current = now;
  return last.current;
}
