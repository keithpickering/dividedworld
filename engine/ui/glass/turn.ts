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
 * A focused text field that was in view just before the turn is what the reader is at, so it is brought into view instead of the post; one
 * they have scrolled away from leaves the post its place (#3166). The browser reveals a caret by itself, so another's scroll does not end
 * that hold, and neither does the float the field stands in.
 *
 * A turn there and back returns to the same spot, though the page's end clamped it between: while the page still stands exactly where
 * the turn left it, that is no new place, and the older one is kept.
 */
import { postInView, INPUTS, restoringOn, SLIVER } from './back.ts';
import { isEditable } from './keys.ts';
import { hudTopOf, toolbarHeight } from './place.ts';
import { landscapeLit } from './side.ts';

/** How long the window holds one size before a place is kept again. */
const SETTLE_MS = 250;
/** A turn's place is held this long, and for HOLD_FRAMES at least. */
const HOLD_MS = 150;
const HOLD_FRAMES = 3;

type At = { readonly post: string; readonly below: number } | { readonly post: string; readonly above: number } | { readonly share: number };
interface Place {
  readonly path: string;
  readonly width: number;
  readonly height: number;
  readonly at: At | null;
  /** The focused text field, where it is in view. */
  readonly field: HTMLElement | null;
}

let watching = 0;
let kept: Place | null = null;
/* Where the last turn left the page. */
let left: { readonly path: string; readonly y: number } | null = null;
let frame: number | null = null;
let grown: ResizeObserver | null = null;
let waiting: ReturnType<typeof setTimeout> | null = null;
let letGo: (() => void) | null = null;

/* What is fixed to the window (the Lens, the hand, the HUD) does not move with the window's scroll, and stands over the bars. */
function fixed(el: Element | null): boolean {
  return el !== null && (getComputedStyle(el).position === 'fixed' || fixed(el.parentElement));
}

/* Where the window shows the field: all of it that no keyboard covers, and for one in the page, from the bars to whatever stands at the foot. */
function room(field: Element): { readonly top: number; readonly foot: number } {
  const view = window.visualViewport;
  const [top, foot] = view && view.scale === 1 ? [view.offsetTop, view.offsetTop + view.height] : [0, window.innerHeight];
  return fixed(field) ? { top, foot } : { top: Math.max(toolbarHeight(), top), foot: Math.min(hudTopOf(window.innerHeight), foot) };
}

/* The focused text field, where more than a sliver of it shows there and in every box that scrolls or clips it. */
function fieldInView(): HTMLElement | null {
  const field = document.activeElement;
  if (!(field instanceof HTMLElement) || !isEditable(field)) return null;
  const r = field.getBoundingClientRect();
  let { top, foot } = room(field);
  for (let box = field.parentElement; box && box !== document.body; box = box.parentElement) {
    if (getComputedStyle(box).overflowY === 'visible') continue;
    const b = box.getBoundingClientRect();
    top = Math.max(top, b.top);
    foot = Math.min(foot, b.bottom);
  }
  return Math.min(r.bottom, foot) - Math.max(r.top, top) > SLIVER ? field : null;
}

function here(): Place {
  const id = postInView();
  const post = id === null ? null : document.getElementById(id);
  let at: At | null = null;
  if (post) {
    const r = post.getBoundingClientRect();
    const foot = toolbarHeight();
    at = r.top >= foot ? { post: post.id, below: r.top - foot } : { post: post.id, above: (foot - r.top) / r.height };
  } else if (window.scrollY > 0) at = { share: window.scrollY / document.documentElement.scrollHeight };
  return { path: window.location.pathname, width: window.innerWidth, height: window.innerHeight, at, field: fieldInView() };
}

function resized(place: Place): boolean {
  return window.innerWidth !== place.width || window.innerHeight !== place.height;
}

function record(): void {
  const now = here();
  const same = left !== null && kept !== null && left.path === now.path && left.y === window.scrollY;
  if (!same) left = null;
  kept = same ? { ...now, at: kept!.at } : now;
}

/*
 * Starts the wait for one size over again. The window has its new size a moment before its resize is heard, and a wait may end between the
 * two: kept then, the place would say it was taken at the new size, and the turn would look like none (#3174). So it waits on.
 */
function wait(): void {
  if (waiting !== null) clearTimeout(waiting);
  const { innerWidth, innerHeight } = window;
  waiting = setTimeout(() => {
    waiting = null;
    if (window.innerWidth === innerWidth && window.innerHeight === innerHeight) record();
    else wait();
  }, SETTLE_MS);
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
    /* Captured, since a box's own scroll does not bubble and may take a field out of view. */
    window.addEventListener('scroll', soon, { capture: true, passive: true });
    window.addEventListener('resize', wait);
    /* Something above the post that opens or closes moves it with no scroll, where the browser does not anchor the page. */
    grown = typeof ResizeObserver === 'function' ? new ResizeObserver(soon) : null;
    grown?.observe(document.body);
    /* A field takes focus, and a keyboard covers or uncovers it, with no scroll of the window. */
    document.addEventListener('focusin', soon);
    window.visualViewport?.addEventListener('resize', soon);
    window.visualViewport?.addEventListener('scroll', soon);
    record();
  }
  watching += 1;
  let mine = true;
  return () => {
    if (!mine) return;
    mine = false;
    watching -= 1;
    if (watching > 0) return;
    window.removeEventListener('scroll', soon, true);
    window.removeEventListener('resize', wait);
    grown?.disconnect();
    document.removeEventListener('focusin', soon);
    window.visualViewport?.removeEventListener('resize', soon);
    window.visualViewport?.removeEventListener('scroll', soon);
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

/* Into view in the scrollers it is in, then between the bars and whatever stands at the room's foot, by its nearest edge. */
function bring(field: HTMLElement): void {
  field.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
  if (fixed(field)) return;
  const r = field.getBoundingClientRect();
  const { top, foot } = room(field);
  const a = r.top - top;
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
  const field = kept.field !== null && kept.field === document.activeElement ? kept.field : null;
  /* A place kept on another page is none here. */
  const at = kept.path === path ? kept.at : null;
  if (!field && !at) return;
  kept = { path, width: window.innerWidth, height: window.innerHeight, at, field };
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
