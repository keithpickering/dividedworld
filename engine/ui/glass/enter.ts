/**
 * A glass screen's entrance (docs/plans/2026-12-15-glass-entrances-design.md; the plan's Task 4). `enterScreen` reads the screen's markup
 * (`readEntrants`, entrants.ts), makes its beats (`entrance`, entrance.ts, over the feel's `pace`) and plays each one with the glass's named
 * moves (`play`, moves.ts), so every part of a screen arrives on its own beat. It lives here, in the shared parts, so every glass screen gets it
 * from `Page` (a screen) and `ScreenBody` (a body that swaps) with no code of its own.
 *
 * The animations are Web Animations, each filled backwards (moves.ts): a part waiting for its beat shows its first frame, in the tree and
 * pressable, never removed. Nothing of the entrance is left on an element at rest: no inline style, clip, filter or kept animation (moves.ts
 * cancels each one as it ends; the second beats' overlays below are removed, and the one style they borrow is put back). Under Off nothing is
 * read and nothing plays. A press or a key inside the screen ends the entrance in that event (every animation finished and cancelled), so the
 * press lands on the page at rest; the fills it returns are Task 5's to play, and a caller drops them when `ended` settles.
 *
 * The second beats of a `tag` (`glint`) and a `figure` (`flare`) are not the part's own: a glint is a bar that crosses the tag and a flare is
 * light over the figure, so each plays on a hidden, inert `<i>` this module lays inside the part for the beat and removes after. It is the
 * entrance's, never a screen's markup (the plan's Task 7: no screen gains an element for its entrance).
 *
 * `enterRows` and `useEnterAdded` are the rows a press brings later, which keep the old stagger (motion's `animate`) and make no tick. They write
 * inline opacity, transform and filter, so `borrow`'s record is theirs: a second `enterRows` on a row finds the first one's frames inline. The
 * screen's entrance writes no inline style and composes beneath them, so a row both hold (rows brought while the screen's entrance is still
 * playing are not among its entrants, which were read once at its start) needs no record between the two.
 */
import { animate, frame } from 'motion/react';
import type { TargetAndTransition, Transition } from 'motion/react';
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { useKayfa } from '../context.tsx';
import { entrance, type EntranceFill } from './entrance.ts';
import { readEntrants } from './entrants.ts';
import { play } from './moves.ts';
import { stagger, staggerItem, useFeel, type ActiveFeel } from './motion.ts';

/** The most rows a press brings that enter: a window shows fewer, and a page of any length costs no more than this. */
const MAX_ROWS = 60;

/** Each row's delay in seconds, by place: the screen's stagger, computed once for the count. */
const delaysFor = (feel: ActiveFeel, count: number): number[] => stagger(feel, count);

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
function playRows(feel: ActiveFeel, items: readonly HTMLElement[]): () => void {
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

/** What a playing entrance gives its caller. */
export interface Entering {
  /** The fill ticks of the entrance, for the caller to play against its start (Task 5). Empty for a brief entrance and under Off. */
  readonly fills: readonly EntranceFill[];
  /** Ends it now: every animation finished and cancelled, so the screen is at rest. Idempotent. */
  readonly stop: () => void;
  /** Settles once the entrance has ended, however it ended (its last beat, a press or key, or `stop`). */
  readonly ended: Promise<void>;
}

const NONE: Entering = { fills: [], stop: () => {}, ended: Promise.resolve() };

/** The hidden bar and the light a part's second beat plays on (see the header): inert, out of the tree for a screen reader, and invisible until its own move shows it. */
const OVERLAY = {
  glint: 'position:absolute;top:-20%;bottom:-20%;left:-40%;width:34%;background:linear-gradient(100deg,transparent,color-mix(in srgb,var(--kb-glass-text-hi) var(--kb-glass-strength-dense),transparent) 50%,transparent);pointer-events:none',
  flare: 'position:absolute;inset:0;background:color-mix(in srgb,var(--kb-glass-text-hi) var(--kb-glass-strength-mid),transparent);pointer-events:none;opacity:0',
} as const;

/**
 * Plays the entrance of `screen`, full or brief (`entranceKind`). Under Off nothing is read and nothing plays. A `pointerdown` or `keydown`
 * inside the screen ends it in that event, and the listeners (passive, capture) are removed when it ends.
 */
export function enterScreen(feel: ActiveFeel, screen: HTMLElement, kind: 'full' | 'brief'): Entering {
  if (!feel) return NONE;
  const found = readEntrants(screen);
  const { beats, fills } = entrance(found.map((f) => ({ role: f.role, within: f.within, head: f.head })), { kind, pace: feel.pace });
  const running: Animation[] = [];
  const undo: Array<() => void> = [];
  for (const beat of beats) {
    const part = found[beat.entrant]!.el;
    try {
      const overlay = beat.move === 'glint' || beat.move === 'flare' ? lay(part, beat.move, undo) : null;
      running.push(play(overlay ?? part, beat.move, beat.ms, beat.at, feel));
    } catch { /* No Web Animations here (a test page): the part is at rest. */ }
  }
  if (running.length === 0) { undo.forEach((u) => u()); return { ...NONE, fills }; }
  const doc = screen.ownerDocument;
  let over = false;
  let done: () => void = () => {};
  const ended = new Promise<void>((resolve) => { done = resolve; });
  const end = () => {
    if (over) return;
    over = true;
    for (const a of running) { try { a.finish(); } catch { /* Not running. */ } a.cancel(); }
    undo.forEach((u) => u());
    doc.removeEventListener('pointerdown', press, { capture: true });
    doc.removeEventListener('keydown', press, { capture: true });
    done();
  };
  const press = (e: Event) => { if (e.target instanceof Node && screen.contains(e.target)) end(); };
  doc.addEventListener('pointerdown', press, { capture: true, passive: true });
  doc.addEventListener('keydown', press, { capture: true, passive: true });
  void Promise.all(running.map((a) => a.finished.catch(() => undefined))).then(end);
  return { fills, stop: end, ended };
}

/** Lays the overlay a second beat plays on inside `part`; its removal, and the part's own position and overflow put back, go on `undo`. */
function lay(part: HTMLElement, move: 'glint' | 'flare', undo: Array<() => void>): HTMLElement {
  const i = part.ownerDocument.createElement('i');
  i.setAttribute('aria-hidden', 'true');
  i.setAttribute('data-kb-entrance', move);
  i.style.cssText = OVERLAY[move];
  const was = [part.style.position, part.style.overflow] as const;
  if (part.ownerDocument.defaultView?.getComputedStyle(part).position === 'static') part.style.position = 'relative';
  if (move === 'glint') part.style.overflow = 'hidden';
  part.append(i);
  undo.push(() => {
    i.remove();
    part.style.position = was[0];
    part.style.overflow = was[1];
    if (!part.getAttribute('style')) part.removeAttribute('style');
  });
  return i;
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
  return playRows(feel, seen);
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
