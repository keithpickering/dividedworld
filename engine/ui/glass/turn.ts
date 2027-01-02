/**
 * Turning the phone keeps the reader's place (docs/plans/2026-12-30-landscape-phone-plan.md, Task 9). By the time a `resize` is heard the
 * page is already laid out at the new width, so the place is kept beforehand: as the page scrolls or changes height, at most once a frame,
 * and only while the window has held one size for SETTLE_MS. The place is the post in view (back.ts's rule) and how far its top stands below
 * the bars, or, where its top is above them, the share of its height that is; on a page with no post, the scroll as a share of the
 * document's height.
 *
 * useBoard.ts calls `turned` once the root's side mark has changed. It jumps at once, so the turned page is never painted elsewhere, then
 * holds the place for the next frames, since the room's mark, React's narrow layout and a float's room land after. Who wins over the hold:
 * - the reader, at their first wheel, touch, press or key;
 * - a new address, and a post that has gone;
 * - anything else that scrolls the window while the post stays where it was in the document: a thread landing on a post it was asked for;
 * - a Lens beside or under the page, which brings its own post into view as it takes its room (Float.tsx): the turn places the page once,
 *   and the Lens has the last word. One that covers the room (`over`) leaves the page to this.
 * A focused text field is what the reader is at, so it is brought into view instead of the post. The browser reveals a caret by itself, so
 * another's scroll does not end that hold, and neither does the float the field stands in.
 *
 * A turn there and back returns to the same spot, though the page's end clamped it between: while the page still stands exactly where
 * the turn left it, that is no new place, and the older one is kept.
 */
import { postInView, INPUTS, restoringOn } from './back.ts';
import { isEditable } from './keys.ts';
import { hudTopOf, toolbarHeight } from './place.ts';
import { landscapeLit } from './side.ts';

/** How long the window holds one size before a place is kept again. */
const SETTLE_MS = 250;
/** A turn's place is held this long, and for HOLD_FRAMES at least. */
const HOLD_MS = 150;
const HOLD_FRAMES = 3;

type At = { readonly post: string; readonly below: number } | { readonly post: string; readonly above: number } | { readonly share: number };
interface Place { readonly path: string; readonly width: number; readonly height: number; readonly at: At | null }

let watching = 0;
let kept: Place | null = null;
/* Where the last turn left the page. */
let left: { readonly path: string; readonly y: number } | null = null;
let frame: number | null = null;
let grown: ResizeObserver | null = null;
let waiting: ReturnType<typeof setTimeout> | null = null;
let letGo: (() => void) | null = null;

function here(): Place {
  const id = postInView();
  const post = id === null ? null : document.getElementById(id);
  let at: At | null = null;
  if (post) {
    const r = post.getBoundingClientRect();
    const foot = toolbarHeight();
    at = r.top >= foot ? { post: post.id, below: r.top - foot } : { post: post.id, above: (foot - r.top) / r.height };
  } else if (window.scrollY > 0) at = { share: window.scrollY / document.documentElement.scrollHeight };
  return { path: window.location.pathname, width: window.innerWidth, height: window.innerHeight, at };
}

function resized(place: Place): boolean {
  return window.innerWidth !== place.width || window.innerHeight !== place.height;
}

function record(): void {
  if (left && kept && left.path === window.location.pathname && left.y === window.scrollY) {
    kept = { ...kept, width: window.innerWidth, height: window.innerHeight };
    return;
  }
  left = null;
  kept = here();
}

/* Starts the wait for one size over again. */
function wait(): void {
  if (waiting !== null) clearTimeout(waiting);
  waiting = setTimeout(() => { waiting = null; record(); }, SETTLE_MS);
}

function measure(): void {
  frame = null;
  if (waiting !== null) return;
  if (kept && resized(kept)) wait();
  else record();
}

const soon = (): void => { frame ??= window.requestAnimationFrame(measure); };

/** Keeps the reader's place while any caller asks, where the feature is lit; the returned function stops. */
export function watchPlace(): () => void {
  if (!landscapeLit()) return () => {};
  if (watching === 0) {
    window.addEventListener('scroll', soon, { passive: true });
    window.addEventListener('resize', wait);
    /* Something above the post that opens or closes moves it with no scroll, where the browser does not anchor the page. */
    grown = typeof ResizeObserver === 'function' ? new ResizeObserver(soon) : null;
    grown?.observe(document.body);
    record();
  }
  watching += 1;
  let mine = true;
  return () => {
    if (!mine) return;
    mine = false;
    watching -= 1;
    if (watching > 0) return;
    window.removeEventListener('scroll', soon);
    window.removeEventListener('resize', wait);
    grown?.disconnect();
    if (frame !== null) window.cancelAnimationFrame(frame);
    if (waiting !== null) clearTimeout(waiting);
    letGo?.();
    frame = waiting = kept = left = grown = null;
  };
}

const scroll = (by: number): void => { if (Math.abs(by) > 0.5) window.scrollBy({ top: by, behavior: 'instant' }); };

/* How far the page is from the place, and what stays as it is while only the window scrolls; null once the post has gone. */
function drift(at: At): { readonly by: number; readonly still: number } | null {
  if ('share' in at) {
    const height = document.documentElement.scrollHeight;
    return { by: at.share * height - window.scrollY, still: height };
  }
  const post = document.getElementById(at.post);
  if (!post) return null;
  const r = post.getBoundingClientRect();
  const foot = toolbarHeight();
  const top = 'below' in at ? foot + at.below : foot - at.above * r.height;
  return { by: r.top - top, still: r.top + window.scrollY };
}

/* What is fixed to the window (the Lens, the hand, the HUD) does not move with the window's scroll. */
function fixed(el: Element | null): boolean {
  return el !== null && (getComputedStyle(el).position === 'fixed' || fixed(el.parentElement));
}

/* Into view in the scrollers it is in, then between the bars and whatever stands at the room's foot, by its nearest edge. */
function bring(field: HTMLElement): void {
  field.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
  if (fixed(field)) return;
  const r = field.getBoundingClientRect();
  const view = window.visualViewport;
  const foot = Math.min(hudTopOf(window.innerHeight), view && view.scale === 1 ? view.offsetTop + view.height : window.innerHeight);
  const a = r.top - toolbarHeight();
  const b = r.bottom - foot;
  /* Opposite signs: it is inside the room, or taller than it and filling it. */
  if (a < 0 && b < 0) scroll(Math.max(a, b));
  else if (a > 0 && b > 0) scroll(Math.min(a, b));
}

/** The root's side mark has changed: puts the reader's place back, if it was a turn of the window that changed it. */
export function turned(): void {
  const path = window.location.pathname;
  if (!kept || !resized(kept) || restoringOn(path)) return;
  letGo?.();
  const field = isEditable(document.activeElement) ? document.activeElement as HTMLElement : null;
  /* A place kept on another page is none here; a field is brought into view without one. */
  const at = kept.path === path ? kept.at : null;
  if (!field && !at) return;
  kept = { path, width: window.innerWidth, height: window.innerHeight, at };
  wait();

  const address = window.location.href;
  let still = 0;
  let y = 0;
  /* Puts it there, and says whether there is still something to put. */
  const put = (first: boolean): boolean => {
    if (field) {
      if (!field.isConnected) return false;
      bring(field);
    } else {
      const now = drift(at!);
      if (!now || (!first && Math.abs(window.scrollY - y) > 0.5 && Math.abs(now.still - still) <= 0.5)) return false;
      scroll(now.by);
      still = now.still;
    }
    y = window.scrollY;
    left = { path: window.location.pathname, y };
    return true;
  };
  if (!put(true)) return;

  let id = 0;
  let since = -1;
  let frames = 0;
  const stop = (): void => {
    window.cancelAnimationFrame(id);
    for (const input of INPUTS) window.removeEventListener(input, stop, true);
    letGo = null;
  };
  const step = (t: number): void => {
    if (since < 0) since = t;
    frames += 1;
    const float = document.documentElement.getAttribute('data-kb-float');
    const theirs = float !== null && float !== 'over' && !field?.closest('.kb-float');
    if (window.location.href !== address || theirs || !put(false) || (t - since >= HOLD_MS && frames >= HOLD_FRAMES)) stop();
    else id = window.requestAnimationFrame(step);
  };
  for (const input of INPUTS) window.addEventListener(input, stop, { capture: true, passive: true });
  letGo = stop;
  id = window.requestAnimationFrame(step);
}
