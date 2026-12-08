import type { Locator, Page } from '@playwright/test';

/**
 * The measurements the specs that hold a card to a post's box share (e2e/season-two-cards.spec.ts, e2e/origin-effects.spec.ts, e2e/spun-thread-cards.spec.ts): an element's boxes in the viewport, frames to wait
 * for, the heads' sampler and the terminal's typed count. Here and not in a spec because a spec that imports another spec runs all of its tests too.
 */

export interface Rect { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number }
export const SIDES = ['left', 'top', 'right', 'bottom'] as const;

/** An element's border box in the viewport. */
export const borderBox = (el: Locator): Promise<Rect> => el.evaluate((e) => {
  const r = e.getBoundingClientRect();
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
});
/** An element's padding box in the viewport: its border box inside its borders. */
export const padBox = (el: Locator): Promise<Rect> => el.evaluate((e) => {
  const r = e.getBoundingClientRect();
  return { left: r.left + e.clientLeft, top: r.top + e.clientTop, right: r.left + e.clientLeft + e.clientWidth, bottom: r.top + e.clientTop + e.clientHeight };
});
export const centerOf = async (el: Locator) => { const r = await borderBox(el); return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 }; };

/** `n` animation frames: what a render that follows a press needs before a case reads that nothing changed. */
export const frames = (page: Page, n = 3) => page.evaluate((k) => new Promise<void>((done) => { let i = 0; const tick = () => (++i >= k ? done() : requestAnimationFrame(tick)); requestAnimationFrame(tick); }), n);

/**
 * Every Heads Will Roll head inside `area` against the area's padding box, each frame for `ms` in the page: how far past a border the worst frame was (px), how far a head moved from where it began, the frames read and the heads.
 * `area` is a selector for the content area (a post's body in a thread, the ORIGIN box's area in the box) and the heads are those inside it.
 */
export const sampleHeads = (page: Page, area: string, ms: number) => page.evaluate(([areaSelector, span]) => new Promise<{ worst: number; moved: number; frames: number; heads: number }>((done) => {
  const areaEl = document.querySelector(areaSelector)!;
  const list = [...areaEl.querySelectorAll('.dw-hwr-head')];
  const past = () => { const a = areaEl.getBoundingClientRect(); const l = a.left + areaEl.clientLeft, t = a.top + areaEl.clientTop, r = l + areaEl.clientWidth, b = t + areaEl.clientHeight; return Math.max(0, ...list.flatMap((h) => { const q = h.getBoundingClientRect(); return [l - q.left, t - q.top, q.right - r, q.bottom - b]; })); };
  const start = list.map((h) => { const q = h.getBoundingClientRect(); return [q.left, q.top] as const; });
  let worst = 0, count = 0, moved = 0;
  const began = performance.now();
  const tick = () => {
    worst = Math.max(worst, past()); count++;
    moved = Math.max(moved, ...list.map((h, i) => { const q = h.getBoundingClientRect(); return Math.hypot(q.left - start[i]![0], q.top - start[i]![1]); }));
    if (performance.now() - began < span) requestAnimationFrame(tick); else done({ worst, moved, frames: count, heads: list.length });
  };
  requestAnimationFrame(tick);
}), [area, ms] as const);

/** The characters Console Slog has typed: its output, less the hidden rest and the cursor. */
export const slogTyped = (out: Locator) => out.evaluate((el) => [...el.childNodes].filter((n) => !(n instanceof Element && (n.hasAttribute('data-kb-slog-rest') || n.hasAttribute('data-kb-cursor')))).map((n) => n.textContent ?? '').join('').length);
