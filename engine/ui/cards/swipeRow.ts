/**
 * The hand's swipe row, as the Hand and the Cards page's phone row both draw it: the pose of a card at its distance from the middle, the
 * pose drawn from a view timeline where the browser has one, and a finger's touch, flick and settle. They live here once (arc.ts stays
 * pure and DOM-free), so a change to the hand's row is a change to the browser's.
 */
import { useCallback, useRef, type RefObject, type TouchEvent } from 'react';
import { SWIPE_REACH, SWIPE_STEP, swipeFlick, swipeKeyframes, swipePose } from './arc.ts';

/** How long a scroll stands still, with no finger on the row, before the row settles on a card, where the browser does not say when a scroll ends (`scrollend`). */
export const SETTLE_AFTER = 120;

/** The custom properties a written pose sets on a card (the row's CSS draws them with the individual transform properties). */
export const POSE_PROPS = ['--kb-swipe-x', '--kb-swipe-y', '--kb-swipe-turn', '--kb-swipe-scale'] as const;

/** Write a card's pose on its element: the row's CSS draws it with the individual transform properties (frame.css, card-browser.css). */
export function writePose(li: HTMLElement, d: number): void {
  const { x, y, deg, scale } = swipePose(d);
  li.style.setProperty('--kb-swipe-x', `${x}px`);
  li.style.setProperty('--kb-swipe-y', `${y}px`);
  li.style.setProperty('--kb-swipe-turn', `${deg}deg`);
  li.style.setProperty('--kb-swipe-scale', String(scale));
}

/** Take a written pose off a card (where an animation draws it instead, or the card leaves the drawn range). */
export function clearPose(li: HTMLElement): void {
  for (const p of POSE_PROPS) li.style.removeProperty(p);
}

/** The keyframes of the swipe pose, the same for every card and every row. */
let keyframes: ReturnType<typeof swipeKeyframes> | null = null;

/**
 * Pose each card with an animation on a view timeline of the row, where the browser has them: the browser then draws the pose from
 * the scroll on the frame the scroll is drawn, however fast the row moves, where a pose written from the scroll event lags the
 * row by a frame or more and a fast swipe outruns it. The timeline is the card's passage across the row's middle, from SWIPE_REACH
 * steps right of it to as far left, at any width of the row: its inset is the rest of the row on each side. Returns the animations,
 * or null where the browser has no view timeline or refuses this one, and the pose is then written as the row scrolls (`writePose`).
 */
export function animatePoses(lis: readonly HTMLElement[]): Animation[] | null {
  const Timeline = (globalThis as { ViewTimeline?: new (o: { subject: Element; axis: string; inset: string }) => AnimationTimeline }).ViewTimeline;
  if (typeof Timeline !== 'function' || lis.some((li) => typeof li.animate !== 'function')) return null;
  const made: Animation[] = [];
  try {
    for (const li of lis) {
      const timeline = new Timeline({ subject: li, axis: 'inline', inset: `calc(50% - ${SWIPE_REACH * SWIPE_STEP - li.offsetWidth / 2}px)` });
      made.push(li.animate((keyframes ??= swipeKeyframes()), { timeline, fill: 'both' }));
    }
  } catch {
    for (const a of made) a.cancel();
    return null;
  }
  return made;
}

/**
 * A finger on the row: whether it touches (so the row is not settled under it), the flick it gives as it lifts (the way the next settle
 * rests the row, `swipeRest`, until a settle, a finger or a wheel spends it) and the timer that settles the row once a scroll stands
 * still. `settle` is the row's own and is called through a ref, so it may be a new function each render; `onFree` is the row's own part of
 * taking the row from where it was going.
 */
export function useSwipeTouch(list: RefObject<HTMLElement | null>, settle: () => void, onFree?: () => void) {
  const touching = useRef(false);
  const flick = useRef<-1 | 0 | 1>(0);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const trail = useRef<{ t: number; x: number }[]>([]);
  const touchedAt = useRef(0);
  const latest = useRef({ settle, onFree });
  latest.current = { settle, onFree };

  const stopTimer = useCallback(() => {
    if (settleTimer.current) clearTimeout(settleTimer.current);
    settleTimer.current = null;
  }, []);
  /* A scroll frame: the settle comes once the scroll has stood still for SETTLE_AFTER, and never while a finger is on the row. */
  const onScroll = useCallback(() => {
    if (settleTimer.current) clearTimeout(settleTimer.current);
    settleTimer.current = touching.current ? null : setTimeout(() => latest.current.settle(), SETTLE_AFTER);
  }, []);
  /* A finger on the row, or a wheel, takes it from wherever it was going and spends any flick; lifting the finger lets it settle. */
  const free = useCallback(() => { latest.current.onFree?.(); flick.current = 0; }, []);
  const onTouchStart = (e: TouchEvent<HTMLElement>) => {
    touching.current = true;
    free();
    stopTimer();
    const x = e.touches[0]?.clientX;
    trail.current = x === undefined ? [] : [{ t: e.timeStamp, x }];
    touchedAt.current = list.current?.scrollLeft ?? 0;
  };
  const onTouchMove = (e: TouchEvent<HTMLElement>) => {
    const x = e.touches[0]?.clientX;
    if (x !== undefined) trail.current.push({ t: e.timeStamp, x });
  };
  /* The flick counts only where the row went the way it says since the finger touched: a drag the sheet took, or one along the row's end, moves no card. */
  const onTouchEnd = (e: TouchEvent<HTMLElement>) => {
    touching.current = false;
    const x = e.changedTouches[0]?.clientX;
    if (x !== undefined) trail.current.push({ t: e.timeStamp, x });
    const way = swipeFlick(trail.current);
    const moved = (list.current?.scrollLeft ?? 0) - touchedAt.current;
    flick.current = way !== 0 && Math.sign(moved) === way ? way : 0;
    trail.current = [];
    stopTimer();
    settleTimer.current = setTimeout(() => latest.current.settle(), SETTLE_AFTER);
  };
  return { touching, flick, settleTimer, stopTimer, onScroll, free, onTouchStart, onTouchMove, onTouchEnd };
}
