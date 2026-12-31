/**
 * The two lengths of time the glass's waits are drawn by, the one hook that applies them, and the flag's one read
 * (docs/plans/2026-12-30-glass-loading-design.md, sections 2.5 and 3). Both lengths are of the clock: the motion setting changes neither.
 */
import { createContext, createElement, useEffect, useState, type Context } from 'react';
import { engineFlags } from '../flags.ts';
import { WHERE } from './where.ts';

/** How long a wait is out before anything is drawn for it. */
export const WAIT_SHOW_MS = 150;
/** The least the corner stays once it is shown, so it never blinks. */
export const CORNER_KEEP_MS = 400;

/** The line along the foot of a waiting link, tab, card or row (glass/wait.css): the one element the router and `WaitLine` draw. */
export const WAIT_LINE = createElement('span', { className: 'kb-wait-line', 'aria-hidden': true });

/** Whether the plan's flag is lit here. */
export function waitsLit(): boolean {
  return engineFlags.lit('glass-loading', WHERE);
}

/** Whether links under it mark their own waits. False on the board. */
export const GlassWaits: Context<boolean> = createContext<boolean>(false);

/** True once `on` has been true for `after` ms without a break, then until `on` ends and `keep` ms have passed since it became true. */
export function useShown(on: boolean, { after = WAIT_SHOW_MS, keep = 0 }: { readonly after?: number; readonly keep?: number } = {}): boolean {
  /* `kept` is shown whatever `on` says, until `keep` has passed; `free` is shown for as long as `on` lasts. */
  const [phase, setPhase] = useState<'rest' | 'kept' | 'free'>('rest');
  const first = keep > 0 ? 'kept' : 'free';
  if (!on && phase === 'free') setPhase('rest');
  /* With nothing to wait for, the render that has `on` shows it. */
  if (on && after <= 0 && phase === 'rest') setPhase(first);
  const waiting = on && phase === 'rest';
  useEffect(() => {
    if (!waiting) return undefined;
    const t = setTimeout(() => setPhase(first), after);
    return () => clearTimeout(t);
  }, [waiting, after, first]);
  /* A timer of its own, so that `on` ending or starting again does not restart it. */
  useEffect(() => {
    if (phase !== 'kept') return undefined;
    const t = setTimeout(() => setPhase('free'), keep);
    return () => clearTimeout(t);
  }, [phase, keep]);
  return phase === 'kept' || (phase === 'free' && on);
}

/** Whether a control that swaps its label for the meter shows it: `useShown`, but from the first render while the flag is dark, since that swap is older than the flag. */
export function useSwapShown(on: boolean): boolean {
  return useShown(on, { after: waitsLit() ? WAIT_SHOW_MS : 0 });
}
