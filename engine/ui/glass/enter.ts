/**
 * A glass screen's entrance (docs/plans/2026-12-15-glass-entrances-design.md; the plan's Task 4). `enterScreen` reads the screen's markup
 * (`readEntrants`, entrants.ts), makes its beats (`entrance`, entrance.ts, over the feel's `pace`) and plays each one with the glass's named
 * moves (`play`, moves.ts), so every part of a screen arrives on its own beat. It lives here, in the shared parts, so every glass screen gets it
 * from `Page` (a screen) and `ScreenBody` (a body that swaps) with no code of its own.
 *
 * A part is read where it is drawn, and the screen sliding in is scaled and moved, so the window's edge it is judged against is the edge as the screen's
 * own transform draws it (`restEdge`): a part resting inside the window is read even while the slide has it drawn below.
 *
 * The animations are Web Animations, each filled backwards (moves.ts): a part waiting for its beat shows its first frame, in the tree and
 * pressable, never removed. Nothing of the entrance is left on an element at rest: no inline style, clip, filter or kept animation (moves.ts
 * cancels each one as it ends; the second beats' overlays below are removed, and the one style they borrow is put back). Under Off nothing is
 * read and nothing plays. A press or a key inside the screen ends the entrance in that event (every animation finished and cancelled), so the
 * press lands on the page at rest; the fills it returns are played by `playFills` (fills.ts), which Page.tsx and ScreenBody.tsx call, and a caller drops them when `ended` settles.
 *
 * The entrance stays open (docs/plans/2026-12-15-entrance-coverage-design.md, section 4). From the screen's mount it watches the screen's markup with one
 * `MutationObserver`, and a layout shift with one `ResizeObserver` on the screen (a callback that finds the screen's size as it was at the last read reads
 * nothing, so the observer's first delivery costs none) and the faces landing (`document.fonts`' `loadingdone`, where it exists). A mutation that adds elements
 * and a shift each make one read of the screen, and one rule holds for every read while it is open: every entrant of the read not taken before is played, as a late batch
 * (`lateBatch`, `lateShift`, late.ts; timed by the same `entrance`, held so a body part never starts before the head's rhythm, and played whole, head included,
 * where the screen mounted empty and filled), and joins the taken. A part is never left unplayed for standing outside the added nodes: a mutation can itself move the
 * layout (a pane loads and changes height), so a part that was below the window is in it by the time the read sees it. The one exception is the rider: an untaken
 * entrant that stands in no added node of the read and whose nearest entrant is a row already taken (a control by its tag that rode with a row already drawn and
 * became an entrant because a part landed in its row) was drawn with its row, so it is taken without playing and is never hidden for a fade. A part that itself
 * stands in an added node always plays, inside a taken row too. A shift read has no added nodes, so there the exception is any part within a taken row. Closing removes both observers.
 * A late batch's fills go to `onLate`, which the caller plays as a chain of its own (fills.ts). It closes, once, at the first moment when none of its animations
 * is running, no element of the screen (itself included) says `aria-busy="true"`, no face is still loading (`document.fonts.status` is not `loading`; `loadingdone` asks again), and the body's start (`OPEN_MS`, by the feel's pace) has passed; a press or a
 * key inside the screen, or `stop`, closes it at once. Once closed it watches nothing, and a part that lands is an ordinary change.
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
import { lateBatch, lateShift, OPEN_MS } from './late.ts';
import { cutsOff, holdCutOff } from './cutoff.ts';
import { play } from './moves.ts';
import { stagger, staggerItem, useFeel, type ActiveFeel } from './motion.ts';

/** The most rows a press brings that enter: a window shows fewer, and a page of any length costs no more than this. */
const MAX_ROWS = 60;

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
  const delays = stagger(feel, items.length);
  const stops: Array<() => void> = [];
  items.forEach((el, i) => {
    const p = staggerItem(feel, delays, i);
    const from = p.initial as TargetAndTransition;
    const { transition, transitionEnd: _e, ...to } = p.animate as TargetAndTransition & { transitionEnd?: unknown };
    const frames = Object.fromEntries(Object.keys(to).map((k) => [k, [(from as Record<string, unknown>)[k], (to as Record<string, unknown>)[k]]]));
    const loan = borrow(el);
    /* A row whose first frame cuts a backdrop off (an opacity, a filter) holds the cut-off mark until its loan ends, after Motion has written the last frame (cutoff.ts; docs/plans/2026-12-17-glass-stand-in-design.md, section 1.5). */
    const unmark = cutsOff(from as Record<string, unknown>) ? holdCutOff(el) : () => {};
    const stay = () => { loan(); unmark(); };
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
  /**
   * Settles once the entrance has closed, however it closed: after its last beat, once no element of the screen says `aria-busy="true"` and the body's start has
   * passed (so later than the last beat where a part was still to land), or at a press or key, or `stop`. A part that lands after it closed is an ordinary change.
   */
  readonly ended: Promise<void>;
}

const NONE: Entering = { fills: [], stop: () => {}, ended: Promise.resolve() };

/** The hidden bar and the light a part's second beat plays on (see the header): inert, out of the tree for a screen reader, and invisible until its own move shows it. */
const OVERLAY = {
  glint: 'position:absolute;top:-20%;bottom:-20%;left:-40%;width:34%;background:linear-gradient(100deg,transparent,color-mix(in srgb,var(--kb-glass-text-hi) var(--kb-glass-strength-dense),transparent) 50%,transparent);pointer-events:none',
  flare: 'position:absolute;inset:0;background:color-mix(in srgb,var(--kb-glass-text-hi) var(--kb-glass-strength-mid),transparent);pointer-events:none;opacity:0',
} as const;

/** What a part that cannot hold a child (and so a bar laid inside it) is. */
const CHILDLESS = new Set(['img', 'svg', 'input', 'select', 'textarea', 'br', 'hr', 'video', 'canvas', 'iframe', 'meter', 'progress', 'object', 'embed']);
/** What a press is meant for: the nearest of these at or above the element under the pointer. */
const ACTIONABLE = 'a[href], button, input, select, textarea, summary, label, [role="button"], [role="link"], [role="tab"], [role="menuitem"], [role="checkbox"], [role="radio"], [role="switch"], [tabindex]';

/** How long after a press that ended an entrance is released its click is still kept (below), and how far from the press a click may land to be that press's. */
const KEEP_PRESS_MS = 1000;
const KEEP_PRESS_PX = 8;

/**
 * A press that ends an entrance lands on the page at rest. While the entrance ran, a part still clipped or moved did not answer where the pointer
 * was, so the pointerdown went to what lay behind it, and the click that follows (to the common ancestor of the two ends of the press, or to the
 * pointerdown's own target on touch, which captures it) would go there too. So once the page is at rest the element at the pointer is read, and if
 * it is not what the press went to, its click is carried to the nearest thing there made to be pressed, and focus goes there as a pointer press
 * would put it. One click, near where the press went down (a drag is not one), taken from the next pointerdown or a second after the press is released.
 */
function keepPress(doc: Document, e: PointerEvent, was: Node): void {
  const rest = doc.elementFromPoint?.(e.clientX, e.clientY);
  if (!rest || rest === was) return;
  const target = rest.closest<HTMLElement>(ACTIONABLE);
  if (!target) return;
  const win = doc.defaultView!;
  let timer = 0;
  const drop = () => {
    doc.removeEventListener('click', carry, { capture: true });
    doc.removeEventListener('pointerdown', drop, { capture: true });
    doc.removeEventListener('pointerup', released, { capture: true });
    doc.removeEventListener('pointercancel', released, { capture: true });
    win.clearTimeout(timer);
  };
  /* The second starts when the press is released, so one held longer than a second is still carried; a press that never releases is ended by the next pointerdown. */
  const released = () => { win.clearTimeout(timer); timer = win.setTimeout(drop, KEEP_PRESS_MS); };
  const carry = (c: Event) => {
    drop();
    /* A drag ends elsewhere and its click goes to the common ancestor of the two ends: only a click near where the press went down is the press's. */
    if (c instanceof MouseEvent && Math.hypot(c.clientX - e.clientX, c.clientY - e.clientY) > KEEP_PRESS_PX) return;
    if (c.target instanceof Node && target.contains(c.target)) return;
    c.stopImmediatePropagation();
    c.preventDefault();
    if (target.matches('input, select, textarea, [tabindex], a[href], button, summary')) target.focus({ preventScroll: true });
    target.click();
  };
  doc.addEventListener('click', carry, { capture: true });
  doc.addEventListener('pointerdown', drop, { capture: true });
  doc.addEventListener('pointerup', released, { capture: true });
  doc.addEventListener('pointercancel', released, { capture: true });
}

/**
 * The window's bottom edge as the screen's own transform draws it: where a part that rests at the window's bottom stands now. A screen that is
 * sliding in is scaled and moved (motion.ts `screen`), and a part is read where it is drawn, so a part resting just inside the window is drawn
 * below it for the first 300ms or so, and would never be read. The screen's matrix is applied to the edge about the screen's own center (a transform's
 * origin); with no transform, or one this cannot read (a `matrix3d`), the edge is the window's.
 */
function restEdge(screen: HTMLElement): number {
  const win = screen.ownerDocument.defaultView!;
  const edge = win.innerHeight;
  const m = /^matrix\(([^)]+)\)$/.exec(win.getComputedStyle(screen).transform ?? '');
  if (!m) return edge;
  const [, , , d, , f] = m[1]!.split(',').map(Number);
  if (!(d! > 0) || !Number.isFinite(f)) return edge;
  const box = screen.getBoundingClientRect();
  const center = box.top + box.height / 2;
  return center + d! * (edge - center + f!);
}

/**
 * Plays the entrance of `screen`, full or brief (`entranceKind`). Under Off nothing is read and nothing plays. A `pointerdown` or `keydown` in
 * the screen ends it in that event (a key with focus on a holder of the screen, the `main` or the body, too, so a first Tab does not land on a
 * part still waiting), and the listeners (passive, capture) are removed when it ends. `onLate`, where given, is called with the fills of each late batch,
 * each `at` counted from the batch's landing and already moved by the batch's shift; a batch with no fill makes no call.
 */
export function enterScreen(feel: ActiveFeel, screen: HTMLElement, kind: 'full' | 'brief', onLate?: (fills: readonly EntranceFill[]) => void): Entering {
  if (!feel || typeof screen.animate !== 'function') return NONE;
  const found = readEntrants(screen, restEdge(screen));
  const { beats, fills } = entrance(found.map((f) => ({ role: f.role, within: f.within, head: f.head })), { kind, pace: feel.pace });
  const taken = new Set<HTMLElement>(found.map((f) => f.el));
  const headPlayed = found.some((f) => f.head);
  const doc = screen.ownerDocument;
  const win = doc.defaultView!;
  const began = performance.now();
  const openMs = Math.round(OPEN_MS * feel.pace);
  const running: Animation[] = [];
  const undo: Array<() => void> = [];
  /** The animations not yet finished: the entrance cannot close while one is. */
  let pending = 0;
  let over = false;
  let timeUp = false;
  let timer = 0;
  let observer: MutationObserver | null = null;
  let resizer: ResizeObserver | null = null;
  let done: () => void = () => {};
  const ended = new Promise<void>((resolve) => { done = resolve; });

  /* Busy: the screen or a part of it says so, or a face is still on its way (the page is about to change size under the read). */
  const busy = () => screen.getAttribute('aria-busy') === 'true' || screen.querySelector('[aria-busy="true"]') !== null || doc.fonts?.status === 'loading';
  const closeIfRested = () => { if (!over && timeUp && pending === 0 && !busy()) end(); };
  /** Plays `list` of `parts` (each beat's entrant indexes `parts`), every beat `shift` later than its own time, and asks to close when each one finishes. */
  const playAll = (list: typeof beats, parts: readonly HTMLElement[], shift: number) => {
    const overlays = layAll(list.flatMap((b) => (b.move === 'glint' || b.move === 'flare' ? [{ part: parts[b.entrant]!, move: b.move }] : [])), undo);
    for (const beat of list) {
      const part = parts[beat.entrant]!;
      const second = beat.move === 'glint' || beat.move === 'flare';
      const overlay = second ? overlays.get(part)?.[beat.move] : null;
      if (second && !overlay) continue;
      const a = play(overlay ?? part, beat.move, beat.ms, beat.at + shift, feel);
      running.push(a);
      pending++;
      const finished = () => { pending--; closeIfRested(); };
      a.finished.then(finished, finished);
    }
  };
  playAll(beats, found.map((f) => f.el), 0);

  const end = () => {
    if (over) return;
    over = true;
    observer?.disconnect();
    resizer?.disconnect();
    doc.fonts?.removeEventListener?.('loadingdone', shifted);
    win.clearTimeout(timer);
    for (const a of running) { try { a.finish(); } catch { /* Not running. */ } a.cancel(); }
    undo.forEach((u) => u());
    doc.removeEventListener('pointerdown', press, { capture: true });
    doc.removeEventListener('keydown', press, { capture: true });
    done();
  };
  const press = (e: Event) => {
    if (!(e.target instanceof Node)) return;
    if (e.type === 'keydown') { if (screen.contains(e.target) || e.target.contains(screen)) end(); return; }
    const at = e as PointerEvent;
    const box = screen.getBoundingClientRect();
    const inside = at.clientX >= box.left && at.clientX <= box.right && at.clientY >= box.top && at.clientY <= box.bottom;
    if (!screen.contains(e.target) && !(inside && box.width > 0)) return;
    end();
    keepPress(doc, at, e.target);
  };
  doc.addEventListener('pointerdown', press, { capture: true, passive: true });
  doc.addEventListener('keydown', press, { capture: true, passive: true });

  /*
   * One late batch, however it was found: one read of the screen (`added` are the nodes a mutation landed, none for a shift), every entrant not taken played unless it rides
   * (the header), joined to the taken, the fills handed to `onLate`. A mutation and a layout shift both come here, so there is one path and one rule.
   */
  /* The screen's layout size: offsetWidth and offsetHeight ignore a transform, and the screen's own slide scales it (getBoundingClientRect would see that as a change of size). */
  const sized = () => `${screen.offsetWidth}x${screen.offsetHeight}`;
  /** The screen's size at the last read: a size callback that finds it unchanged reads nothing. */
  let size = sized();
  const lateRead = (added: readonly Element[]) => {
    const read = readEntrants(screen, restEdge(screen));
    size = sized();
    const standsInAdded = (el: HTMLElement) => added.some((n) => n.contains(el));
    /* A rider: no added node holds it and its nearest entrant is a row already drawn. It was drawn with the row, and became an entrant when a part landed in the row. */
    const rides = (f: (typeof read)[number]) => f.within >= 0 && read[f.within]!.role === 'row' && taken.has(read[f.within]!.el) && !standsInAdded(f.el);
    /* Both are settled against the taken as it stood before this read, and only then does anything join it. */
    const riders = new Set(read.filter(rides));
    const batch = lateBatch(read, read.map((f) => !taken.has(f.el) && !riders.has(f)));
    for (const f of riders) taken.add(f.el);
    if (batch.entrants.length === 0) return;
    const made = entrance(batch.entrants, { kind, pace: feel.pace });
    const shift = lateShift(performance.now() - began, { pace: feel.pace, kind, headPlayed, headInBatch: batch.entrants.some((e) => e.head) });
    const parts = batch.from.map((i) => read[i]!.el);
    playAll(made.beats, parts, shift);
    for (const p of parts) taken.add(p);
    const late = made.fills.map((f) => ({ ...f, at: f.at + shift }));
    if (late.length > 0) onLate?.(late);
  };
  /* What lands while it is open: the nodes added and still in the screen make one read. */
  observer = new win.MutationObserver((records) => {
    if (over) return;
    const added: Element[] = [];
    for (const r of records) {
      for (const n of Array.from(r.addedNodes)) {
        /* Only an element can be or hold a fresh entrant: a text node (React rewriting a label) costs no read. */
        if (!(n instanceof Element)) continue;
        /* The bars this entrance lays for its own second beats are not a part landing. */
        if (n.hasAttribute('data-kb-entrance')) continue;
        if (screen.contains(n)) added.push(n);
      }
    }
    if (added.length > 0) lateRead(added);
    closeIfRested();
  });
  observer.observe(screen, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-busy'] });
  /* A layout shift: a part that was below the window when the screen was read can be in it now. The observer's first delivery always comes and finds the size unchanged. */
  const shifted = () => {
    if (over) return;
    lateRead([]);
    closeIfRested();
  };
  const resized = () => { if (!over && sized() !== size) shifted(); };
  if (typeof win.ResizeObserver === 'function') {
    resizer = new win.ResizeObserver(resized);
    resizer.observe(screen);
  }
  /* The faces landing can move the page without a change of the screen's own size being seen first. */
  doc.fonts?.addEventListener?.('loadingdone', shifted);
  timer = win.setTimeout(() => { timeUp = true; closeIfRested(); }, openMs);
  return { fills, stop: end, ended };
}

/**
 * Lays the overlay each second beat plays on inside its part (`glint`, `flare`): every part's position is read first and then written, so the
 * reads cost one layout, and a part that cannot hold a child gets none (its second beat is skipped). Their removal, and each part's own position
 * and overflow put back, go on `undo`.
 */
function layAll(wanted: ReadonlyArray<{ readonly part: HTMLElement; readonly move: 'glint' | 'flare' }>, undo: Array<() => void>): Map<HTMLElement, { glint?: HTMLElement; flare?: HTMLElement }> {
  const made = new Map<HTMLElement, { glint?: HTMLElement; flare?: HTMLElement }>();
  const holders = wanted.filter((w) => !CHILDLESS.has(w.part.localName));
  const statics = holders.map((w) => w.part.ownerDocument.defaultView?.getComputedStyle(w.part).position === 'static');
  holders.forEach(({ part, move: kind }, n) => {
    const i = part.ownerDocument.createElement('i');
    i.setAttribute('aria-hidden', 'true');
    i.setAttribute('data-kb-entrance', kind);
    i.style.cssText = OVERLAY[kind];
    const was = [part.style.position, part.style.overflow] as const;
    if (statics[n]) part.style.position = 'relative';
    if (kind === 'glint') part.style.overflow = 'hidden';
    part.append(i);
    made.set(part, { ...made.get(part), [kind]: i });
    undo.push(() => {
      i.remove();
      part.style.position = was[0];
      part.style.overflow = was[1];
      if (!part.getAttribute('style')) part.removeAttribute('style');
    });
  });
  return made;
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
