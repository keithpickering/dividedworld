/**
 * Bringing an element clear of what covers the window's edges. The page declares what covers them on the root: `scroll-padding-top` (the sticky menu bar,
 * glass/shell.css) and `scroll-padding-bottom` (the HUD, and any dock a card's screen sets over the foot while it is open). The clear area is what lies
 * between them. An element not wholly inside it is scrolled so its top is at the clear area's top; one taller than the area gets the same, which is as
 * much of it as can be shown. One whose top is already there is left alone, so asking again does not jiggle the page.
 *
 * The scroll is instant under every motion setting, and `'instant'` rather than `'auto'`, which would defer to a `scroll-behavior` the root might be given. A press
 * while the page is still moving lands on whatever is under the pointer then, which may not be the post (owner's answer on issue #592, item 2).
 *
 * Card-agnostic: a card's play on a post (play.tsx) and an instance's own draw mode both call it, once the screen that covers the edge is mounted.
 */
import { clearView, framedNow } from './framed.ts';

/** How far from the clear area's top an element's top may be and still count as there, px. */
const AT_TOP_PX = 2;

const px = (value: string): number => {
  const n = parseFloat(value);
  return Number.isFinite(n) ? n : 0;
};

export function bringClear(el: Element): void {
  if (typeof el.scrollIntoView !== 'function') return;
  const pad = getComputedStyle(document.documentElement);
  const top = px(pad.scrollPaddingTop);
  const bottom = window.innerHeight - px(pad.scrollPaddingBottom);
  const rect = el.getBoundingClientRect();
  if (Math.abs(rect.top - top) <= AT_TOP_PX) return;
  if (rect.top >= top && rect.bottom <= bottom) return;
  el.scrollIntoView({ block: 'start', behavior: 'instant' });
}

/** The content area of the post numbered `seq` on the page, or null where it is not drawn. */
export function contentAreaOfPost(seq: number | null | undefined): Element | null {
  return seq === null || seq === undefined ? null : document.querySelector(`#post-${seq} .kb-act-main`);
}

/**
 * Bring a post's content area into view for the caster's own play, only where it is not already framed (`framedNow` against the clear view, the test the landing's own watch
 * makes): a post already framed keeps the page where it is, since nothing hides its landing. Returns whether the page was scrolled. Instant, as `bringClear` is.
 */
export function bringFramed(area: Element | null): boolean {
  if (area === null || typeof area.scrollIntoView !== 'function') return false;
  const rect = area.getBoundingClientRect();
  if (framedNow({ top: rect.top, bottom: rect.bottom }, clearView())) return false;
  /* Straight to the clear view's top, not through `bringClear`: its clear area ends at the bottom padding alone, and the HUD can stand taller than that, which the landing's watch counts. */
  area.scrollIntoView({ block: 'start', behavior: 'instant' });
  return true;
}
