/**
 * Whether a post is framed: the engine's one test for "the reader is looking at this post", for any card that starts an animation on
 * sight (docs/plans/2026-12-11-framed-start-design.md, sections 1 and 2). A card names its area and, if its effect has a point that must
 * be seen as well, a spot; the watch says when the answer changes.
 *
 * Why the content area. The box judged is the bordered box an effect fills (CLAUDE.md, "An effect fills the post, border to border"),
 * not the words inside it: that is the box a chair lands on and a burst covers, so a post is framed when that frame is on screen.
 *
 * Why 85% of the area or of the clear view. An area is framed when at least 85% of its height is in the clear view, or when the part of
 * it in the clear view is at least 85% of the clear view's height. The second half is for a post taller than the window, which can never
 * show 85% of itself but is framed once it fills the screen. The whole area (100%) would wait on a pixel of border and never fire for a
 * post just taller than the window.
 *
 * Why the clear view. The board's fixed bars cover the top of the window and the HUD covers its foot, and a post half under the HUD is
 * not half seen. The page already declares what covers its top as the root's `scroll-padding-top` (the toolbar, or the glass's sticky
 * menu bar), and what covers its foot as `scroll-padding-bottom` and the HUD's measured height (`hudInset`); the clear view is the window
 * less those. Only height is judged: the page never scrolls sideways.
 *
 * Why it measures rects, not an observer's ratio. An IntersectionObserver reports only at the thresholds it was given, so a post many
 * screens tall can pass from "fills 80% of the screen" to "fills it all" between two thresholds and never be reported. One observer with
 * no root, margin or threshold says only whether any part of a watched area is in the window; while one is, a page-wide scroll and
 * resize listener, coalesced to one animation frame, measures each such area's rect against the clear view. A change of the HUD's
 * height, or of an area's own size, measures again at once.
 *
 * It reports changes only: `onChange` gets the first answer and then an answer only when it differs, so a card's 300 ms wait is not
 * restarted by scrolling inside the framed range.
 *
 * At a busy instance's scale: a page of many posts shares one IntersectionObserver and one scroll listener, and an area out of the window
 * is measured on no scroll, so a scroll costs the few areas in the window, not the thread. Where the browser has no IntersectionObserver,
 * an area counts as framed so the effect runs rather than never starting.
 */
import { hudInset, onHudInset } from '../frame/hud-inset.ts';
import { unturned } from './body.ts';

/** The share of the content area, or of the clear view, that frames it. */
export const FRAMED_SHARE = 0.85;

/** A vertical span in the window's px, measured from the window's top. */
export interface Span { readonly top: number; readonly bottom: number }

/** A computed length in px, or 0 where it is empty or not a number. */
function px(value: string): number {
  const n = Number.parseFloat(value);
  return Number.isFinite(n) ? n : 0;
}

/** The part of the window nothing fixed covers. */
export function clearView(): Span {
  const style = getComputedStyle(document.documentElement);
  const top = px(style.getPropertyValue('scroll-padding-top'));
  const foot = Math.max(px(style.getPropertyValue('scroll-padding-bottom')), hudInset());
  return { top, bottom: Math.max(top, window.innerHeight - foot) };
}

/** Whether `area` is framed in `view`, and, when `spot` is given, `spot` is in `view` as well. */
export function framedNow(area: Span, view: Span, spot?: Span | null): boolean {
  const height = area.bottom - area.top;
  const viewHeight = view.bottom - view.top;
  if (height <= 0 || viewHeight <= 0) return false;
  const shown = Math.min(area.bottom, view.bottom) - Math.max(area.top, view.top);
  if (shown <= 0) return false;
  if (shown < FRAMED_SHARE * height && shown < FRAMED_SHARE * viewHeight) return false;
  return !spot || (spot.bottom > view.top && spot.top < view.bottom);
}

interface Watch {
  readonly area: Element;
  readonly spot: Element | null;
  readonly onChange: (framed: boolean) => void;
  live: boolean;
  /** The observer has reported this area at least once. */
  seen: boolean;
  intersecting: boolean;
  /** The last answer given to `onChange`, or undefined before the first. */
  last: boolean | undefined;
  resize: ResizeObserver | null;
}

const watches = new Set<Watch>();
const byArea = new Map<Element, Watch[]>();
let io: IntersectionObserver | null = null;
let stopHud: (() => void) | null = null;
let listening = false;
let frame: number | null = null;

/** Where `el` is, with a row a fold is swinging laid flat (`unturned`): turned nearly edge on the area is drawn a sliver high, all of it in view however far down the page the post reaches, and the swing's end changes no size, so nothing would measure it again (issue #3023). */
const span = (el: Element): Span => {
  const r = unturned(el, () => el.getBoundingClientRect());
  return { top: r.top, bottom: r.bottom };
};

function answer(w: Watch, framed: boolean): void {
  if (!w.live || w.last === framed) return;
  w.last = framed;
  w.onChange(framed);
}

/** Measures `w` against `view` and reports the answer; a watch whose area is out of the window is not framed and is not measured. */
function measure(w: Watch, view: Span): void {
  if (!w.live) return;
  answer(w, w.intersecting && framedNow(span(w.area), view, w.spot ? span(w.spot) : null));
}

/** Measures every watch whose area is in the window, over a copy, so a watch stopped meanwhile is neither called nor in the way. */
function measureAll(): void {
  const view = clearView();
  for (const w of [...watches]) if (w.live && w.intersecting) measure(w, view);
}

function onFrame(): void {
  frame = null;
  measureAll();
}

function onPage(): void {
  if (frame === null) frame = requestAnimationFrame(onFrame);
}

/** Keeps the page listener on while some watched area is in the window, and a pending frame only while it is. */
function sync(): void {
  let any = false;
  for (const w of watches) if (w.intersecting) { any = true; break; }
  if (any && !listening) {
    window.addEventListener('scroll', onPage, { capture: true, passive: true });
    window.addEventListener('resize', onPage, { passive: true });
    listening = true;
  } else if (!any && listening) {
    window.removeEventListener('scroll', onPage, { capture: true });
    window.removeEventListener('resize', onPage);
    listening = false;
  }
  if (!any && frame !== null) {
    cancelAnimationFrame(frame);
    frame = null;
  }
}

/** Sets whether `w`'s area is in the window, keeping its ResizeObserver to the time it is. */
function setIntersecting(w: Watch, intersecting: boolean): void {
  w.seen = true;
  w.intersecting = intersecting;
  if (intersecting && !w.resize && typeof ResizeObserver !== 'undefined') {
    const resize = new ResizeObserver(() => measure(w, clearView()));
    resize.observe(w.area);
    w.resize = resize;
  } else if (!intersecting && w.resize) {
    w.resize.disconnect();
    w.resize = null;
  }
}

/** Watches `area` (and `options.spot`) and calls `onChange` with whether it is framed; the returned function stops. */
export function watchFramed(area: Element, onChange: (framed: boolean) => void, options: { readonly spot?: Element | null } = {}): () => void {
  if (typeof IntersectionObserver === 'undefined') {
    onChange(true);
    return () => {};
  }
  const w: Watch = { area, spot: options.spot ?? null, onChange, live: true, seen: false, intersecting: false, last: undefined, resize: null };
  watches.add(w);
  if (!io) {
    io = new IntersectionObserver((entries) => {
      /* Record every target before measuring any, so a measure sees the whole report. */
      const reported: Watch[] = [];
      for (const entry of entries) {
        for (const x of byArea.get(entry.target) ?? []) {
          setIntersecting(x, entry.isIntersecting);
          reported.push(x);
        }
      }
      sync();
      const view = clearView();
      for (const x of reported) measure(x, view);
    });
  }
  if (!stopHud) stopHud = onHudInset(() => measureAll());
  const mates = byArea.get(area);
  if (mates) {
    mates.push(w);
    /* The area is already observed and will not be reported again: take what is known of it. */
    const known = mates.find((m) => m !== w && m.seen);
    if (known) {
      setIntersecting(w, known.intersecting);
      sync();
      measure(w, clearView());
    }
  } else {
    byArea.set(area, [w]);
    io.observe(area);
  }
  return () => {
    if (!w.live) return;
    w.live = false;
    w.resize?.disconnect();
    w.resize = null;
    watches.delete(w);
    const rest = (byArea.get(area) ?? []).filter((x) => x !== w);
    if (rest.length > 0) byArea.set(area, rest);
    else {
      byArea.delete(area);
      io?.unobserve(area);
    }
    if (watches.size === 0) {
      io?.disconnect();
      io = null;
      stopHud?.();
      stopHud = null;
    }
    sync();
  };
}
