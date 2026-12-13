/**
 * A screen's entrance (docs/plans/2026-11-04-glass-polish-design.md, section 9, "Entrances stagger"): its head lands, then its rows, each `feel.stagger` ms after the one before, the step shortened so the last starts within the feel's `screen` whatever the
 * count (motion.ts `stagger`). It lives here, in the shared parts, so every glass screen gets it from `Page` with no code of its own: the
 * parts are found by what the shared parts draw (`PageHead`'s `.kb-page-head`, a table row or a list item). A panel does not enter: it was found by `.kb-glass-cut-panel`, which no
 * screen draws since the screens moved onto `Pane` (the glass screens plan, Task 11 removed the class), and a pane's face blurs what is behind it, which a fading parent would end.
 *
 * Only what is on the page when the screen mounts enters, and only what is in the window: a row that arrives later (a response) or lies
 * below the fold appears plainly, so the entrance never depends on what a response holds or when it came, and a long log costs the rows a
 * reader can see, at most `MAX_ROWS`. The delays are computed once, for the count found, not per render and not per row.
 */
import { animate, frame } from 'motion/react';
import type { TargetAndTransition, Transition } from 'motion/react';
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { useKayfa } from '../context.tsx';
import { stagger, staggerItem, useFeel, type ActiveFeel } from './motion.ts';

/** The most rows that enter: a window shows fewer, and a page of any length costs no more than this. */
export const MAX_ROWS = 60;

const HEAD = '.kb-page-head';
/* A table body's row or a list item that is content: not the menu bar's, not a tab list's, not a hidden breakdown. */
const ROW = 'tbody > tr:not([hidden]), li';
const NOT_ROW = '.kb-glass-menu *, [role="tablist"] *, nav *, [hidden] *, [data-kb-exiting] *';

/** The elements of `screen` that enter, in order: the head, then the rows in view. */
export function entrants(screen: HTMLElement, viewport: number = window.innerHeight): HTMLElement[] {
  const heads = Array.from(screen.querySelectorAll<HTMLElement>(HEAD)).slice(0, 1);
  const taken = new Set<Element>(heads);
  const rows: HTMLElement[] = [];
  for (const el of screen.querySelectorAll<HTMLElement>(ROW)) {
    if (rows.length >= MAX_ROWS) break;
    if (taken.has(el) || el.matches(NOT_ROW)) continue;
    const r = el.getBoundingClientRect();
    /* Rows are in document order: the first one below the window ends the search, so a long log is not measured to its end. */
    if (r.top > viewport) break;
    if (r.bottom < 0) continue;
    rows.push(el);
  }
  return [...heads, ...rows];
}

/** Each entrant's delay in seconds, by place: the screen's stagger, computed once for the count. */
export function delaysFor(feel: ActiveFeel, count: number): number[] {
  return stagger(feel, count);
}

/** What an element wore inline before any entrance borrowed it, and how many entrances hold it now. */
const borrowed = new WeakMap<HTMLElement, { prior: ReadonlyArray<readonly [string, string, string]>; held: number }>();

/**
 * Lends `el`'s opacity, transform and filter to an entrance, and returns the call that ends the loan (once, however often it is called). A panel's
 * own inline transform is put back when the last entrance on the element ends, and what the entrance wrote is taken off where the element wore
 * nothing. The record is the element's, not the entrance's: a second entrance that starts while the first is playing (a row on a screen's entrance
 * and in the rows a press brought) finds the first one's frames inline, and a record of its own would put those back as the element's own.
 */
function borrow(el: HTMLElement): () => void {
  let loan = borrowed.get(el);
  if (!loan) borrowed.set(el, (loan = { prior: ['opacity', 'transform', 'filter'].map((k) => [k, el.style.getPropertyValue(k), el.style.getPropertyPriority(k)] as const), held: 0 }));
  loan.held++;
  const mine = loan;
  let ended = false;
  return () => {
    if (ended) return;
    ended = true;
    if (--mine.held > 0) return;
    borrowed.delete(el);
    for (const [k, v, pr] of mine.prior) { if (v) el.style.setProperty(k, v, pr); else el.style.removeProperty(k); }
  };
}

/** Plays the entrance of `items`, each after the one before. Returns a stop. Under Off nothing plays. */
function play(feel: ActiveFeel, items: readonly HTMLElement[]): () => void {
  if (!feel) return () => {};
  const delays = delaysFor(feel, items.length);
  const stops: Array<() => void> = [];
  items.forEach((el, i) => {
    const p = staggerItem(feel, delays, i);
    const from = p.initial as TargetAndTransition;
    const { transition, transitionEnd: _e, ...to } = p.animate as TargetAndTransition & { transitionEnd?: unknown };
    const frames = Object.fromEntries(Object.keys(to).map((k) => [k, [(from as Record<string, unknown>)[k], (to as Record<string, unknown>)[k]]]));
    const stay = borrow(el);
    try {
      const a = animate(el, frames as never, transition as Transition as never);
      /* Not at once: when the animation ends motion writes its last frame to the element on the frame's render step, after this promise has settled, so a loan ended here would be written over. */
      const after = () => { frame.postRender(stay); };
      a.then(after, after);
      stops.push(() => { a.stop(); stay(); });
    } catch { stay(); }
  });
  return () => stops.forEach((s) => s());
}

/** Plays the entrance of `screen`. Returns a stop for the screen leaving first. Under Off nothing plays. */
export function enterScreen(feel: ActiveFeel, screen: HTMLElement): () => void {
  if (!feel) return () => {};
  return play(feel, entrants(screen));
}

/**
 * Plays the entrance of the rows a press brought (an older page), and only those: staggered over their count as a screen's rows are, at most
 * `MAX_ROWS`, and only those in the window. Returns a stop. Under Off nothing plays.
 */
export function enterRows(feel: ActiveFeel, rows: readonly HTMLElement[], viewport: number = window.innerHeight): () => void {
  if (!feel) return () => {};
  const seen: HTMLElement[] = [];
  for (const el of rows) {
    if (seen.length >= MAX_ROWS) break;
    const r = el.getBoundingClientRect();
    if (r.top > viewport) break;
    if (r.bottom < 0) continue;
    seen.push(el);
  }
  return play(feel, seen);
}

/** The mark a render puts on the rows an older page added; found by `useEnterAdded`'s layout effect and cleared after. */
export const ENTERING = 'data-kb-entering';

/**
 * The entrance of the rows a press adds. `arm(keys)` is called at the press with the keys of the rows on the page; `entering(key)` is true in the
 * render that adds a row not among them (put `data-kb-entering` on it); once the read has settled (`reading` false) the marked rows inside `scope`
 * are handed to `enterRows` and the marks cleared. A row drawn while the read was out arrived another way and appears plainly.
 */
export function useEnterAdded(scope: RefObject<HTMLElement | null>, reading: boolean) {
  const { ui } = useKayfa();
  const feel = useFeel(ui.glass.motion);
  const [before, setBefore] = useState<ReadonlySet<string> | null>(null);
  const stop = useRef<() => void>(() => {});
  /* Every key drawn up to the read landing: the page at the press, and whatever else arrived while it was out (a Realtime row, another tab's). */
  const seen = useRef<Set<string>>(new Set());
  useLayoutEffect(() => {
    if (before === null || reading) return;
    const rows = Array.from(scope.current?.querySelectorAll<HTMLElement>(`[${ENTERING}]`) ?? []);
    for (const el of rows) el.removeAttribute(ENTERING);
    setBefore(null);
    stop.current();
    stop.current = enterRows(feel, rows);
  }, [before, reading, feel, scope]);
  useEffect(() => () => stop.current(), []);
  return {
    arm: (keys: Iterable<string>) => { seen.current = new Set(keys); setBefore(new Set(keys)); },
    /* While the read is out every row drawn is noted as not the read's; the render it lands in marks only the rows not drawn before. */
    entering: (key: string): true | undefined => {
      if (before === null) return undefined;
      if (reading) { seen.current.add(key); return undefined; }
      return seen.current.has(key) ? undefined : true;
    },
  };
}
