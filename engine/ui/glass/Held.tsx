/**
 * A tree under an `AnimatePresence` that may be leaving (docs/plans/2026-11-04-glass-polish-design.md, section 9, "What motion may
 * never do"). From the render that starts its exit the tree is `inert` and `aria-hidden` (so neither a keyboard, a reader nor a test finds
 * two of anything), still draws the page it was (the router and, where an account is arriving, the player are held, so a screen that is
 * leaving does not redraw as the page that replaced it), and, when it `pin`s, is lifted out of the layout where it stood (position and scroll kept) so the tree arriving takes the
 * layout. A tree that returns before its exit ends is present again at once: the same element, re-targeted, never remounted.
 *
 * It must be the direct child of the `AnimatePresence` (or sit under it with nothing between), since presence is read from context.
 */
import { motion, usePresence, type HTMLMotionProps } from 'motion/react';
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { PlayerHold } from '../player.tsx';
import { RouterHold } from '../router.tsx';
import { holdCutOff } from './cutoff.ts';

/**
 * The cut-off mark for a motion element (cutoff.ts; docs/plans/2026-12-17-glass-stand-in-design.md, section 1.4): returns Motion's `onAnimationStart` and
 * `onAnimationComplete` for the element `el` points at, which hold the mark from the first start to the complete that follows. One hold at a time
 * per element: a second start before a complete is a no-op, and a complete with none held is. `enabled` false (a move that has no motion props, Off)
 * holds nothing. The hold is released when the element unmounts, and an unmount that StrictMode runs and undoes leaves nothing held (the hold is
 * dropped there, and the remount's own animation starts again). The caller's own two callbacks are still called, first.
 * One hold per element, so overlapping animations on different keys release at the first complete: surfaces may blur a little early, which is the price of never
 * leaving the mark on an element at rest (Motion can leave an interrupted exit's promise unresolved).
 */
export function useCutOffHold(
  el: { readonly current: HTMLElement | null },
  enabled: boolean,
  own?: { readonly start?: (d: unknown) => void; readonly complete?: (d: unknown) => void },
): { readonly onAnimationStart: (d: never) => void; readonly onAnimationComplete: (d: never) => void } {
  const held = useRef<(() => void) | null>(null);
  const enabledNow = useRef(enabled);
  enabledNow.current = enabled;
  const ownNow = useRef(own);
  ownNow.current = own;
  useEffect(() => () => { held.current?.(); held.current = null; }, []);
  return useMemo(() => ({
    onAnimationStart: (d: unknown) => {
      ownNow.current?.start?.(d);
      if (!enabledNow.current || held.current || !el.current) return;
      held.current = holdCutOff(el.current);
    },
    onAnimationComplete: (d: unknown) => {
      ownNow.current?.complete?.(d);
      held.current?.();
      held.current = null;
    },
  }) as { onAnimationStart: (d: never) => void; onAnimationComplete: (d: never) => void }, [el]);
}

/**
 * Whether `node` is in a tree that is leaving (held for an exit, so `inert`). A document-level key handler inside either world asks this first:
 * input goes to the tree that is arriving from the first frame, and a held tree answers nothing.
 */
export const isLeaving = (node: Element | null | undefined): boolean => !!node?.closest('[inert]');

/**
 * Whether the tree an `AnimatePresence` holds has come to rest, for the exit it is about to run (motion.ts, header: an exit from rest starts from
 * the open shape, a reversal from where the enter had got to). `at` names the child now present (its key). `onRest` goes on that child's
 * `onAnimationComplete`, called once its resting definition (`open`, `center`) has completed; a child that mounts under `initial={false}` is at
 * rest from the first render. `exitRested` is what the child that leaves when `at` next changes had reached, fixed in the render that changes
 * `at`, so it is the right `custom` for that render's `AnimatePresence`. A new child starts un-rested.
 */
export function useRest(at: string): { readonly exitRested: boolean; readonly onRest: () => void } {
  const [s, setS] = useState({ at, rested: true, exitRested: true });
  let now = s;
  if (s.at !== at) {
    now = { at, rested: false, exitRested: s.rested };
    setS(now);
  }
  const onRest = useCallback(() => setS((p) => (p.at !== at || p.rested ? p : { ...p, rested: true })), [at]);
  return { exitRested: now.exitRested, onRest };
}

const LeavingContext = createContext(false);
/** Whether any `Leaving` this is drawn in is on its way out. `useIsPresent` answers for the nearest presence alone, and the glass's screen is still present in a glass that is leaving. */
export const useLeaving = (): boolean => useContext(LeavingContext);

export function Leaving({ pin = false, holdUntil, tag, children, onAnimationStart, onAnimationComplete, ...props }: Omit<HTMLMotionProps<'div'>, 'children'> & {
  readonly pin?: boolean;
  /** The motion element to draw instead of a `div` (`motion.create(Part)`, made once outside the render), for a tree whose root is a part of its own (the roster's panel is a calm region). It is given the ref, the marks and the motion props. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly tag?: ComponentType<any>;
  /** Keeps a leaving tree under the one arriving until `release` is called (or the returned cleanup runs): for a tree with no exit of its own. */
  readonly holdUntil?: (release: () => void) => () => void;
  readonly children: ReactNode;
}) {
  const [present, safeToRemove] = usePresence(holdUntil !== undefined);
  const outer = useLeaving();
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (present || !holdUntil) return;
    return holdUntil(() => safeToRemove?.());
  }, [present, holdUntil, safeToRemove]);
  /*
   * Lifted out where it stood: the window's scroll, as the tree last drew it, becomes its offset. It is read in the render that starts the exit,
   * while the tree is still in the layout (#1836). The commit that marks the exit lifts it out (shell.css), and from then the document is only as
   * tall as the tree arriving, so by any effect the browser has cut the window's scroll down to that: a board left for a short glass page would
   * be pinned near its top, and a long glass page left for a board near the board's foot. Read once per exit, so a later render of the leaving
   * tree (after the arriving page has scrolled to its top) keeps it; set before paint, ahead of any scroll to the top.
   */
  const [pinnedAt, setPinnedAt] = useState<number | null>(null);
  const lifted = pin && !present;
  if (lifted && pinnedAt === null) setPinnedAt(globalThis.scrollY);
  if (!lifted && pinnedAt !== null) setPinnedAt(null);
  useLayoutEffect(() => {
    if (!pin || !el.current) return;
    el.current.style.top = pinnedAt === null ? '' : `${-pinnedAt}px`;
  }, [pin, pinnedAt]);
  /* With motion props it holds the cut-off mark from Motion's start to its complete (cutoff.ts); under Off the motion props are absent and it holds nothing. */
  const moves = props.initial !== undefined || props.animate !== undefined || props.exit !== undefined || props.variants !== undefined;
  const cut = useCutOffHold(el, moves, { start: onAnimationStart as ((d: unknown) => void) | undefined, complete: onAnimationComplete as ((d: unknown) => void) | undefined });
  const marks = present ? {} : { inert: true, 'aria-hidden': true as const, 'data-kb-exiting': true as const };
  const Tag = tag ?? motion.div;
  return (
    <Tag
      ref={el}
      {...props}
      {...(moves || onAnimationStart || onAnimationComplete ? cut : {})}
      {...marks}
    >
      <LeavingContext.Provider value={outer || !present}><RouterHold held={!present}><PlayerHold held={!present}>{children}</PlayerHold></RouterHold></LeavingContext.Provider>
    </Tag>
  );
}
