/**
 * The smoke's hold (#1495, the owner's answer of 2026-12-08): while a modal layer covers the page (the pack opening, a
 * glass overlay, a board's modal), the haze stops where it was. The drifting layers are the dearest thing the glass
 * draws each frame, and under a layer that hides the page nobody sees them move. The resting look is unchanged.
 *
 * A hold is a mark on the root, `data-kb-smoke-held`, which base.css turns into `animation-play-state: paused` on every
 * layer: a pause keeps the drift's current frame, so nothing jumps when it resumes. Holds nest; the mark stands until
 * the last is let go.
 *
 * The drift is one clock (Smoke.tsx): a layer first drawn at page-time t starts at phase t, so every window is at the
 * same point of its run. A pause makes the paused layers lag the page's time by as long as they stood, so the clock
 * stands still with them, and `smokeClock()` is the page's time less every hold so far.
 */

/** The root's mark while the smoke is held. */
export const HELD = 'data-kb-smoke-held';

const now = () => (typeof performance === 'undefined' ? 0 : performance.now());

let holds = 0;
/** Milliseconds spent held before the current hold began, and when the current hold began. */
let heldBefore = 0;
let heldSince = 0;

/** Holds the smoke; returns the release, which lets go once and no more. */
export function holdSmoke(): () => void {
  if (holds++ === 0) {
    heldSince = now();
    if (typeof document !== 'undefined') document.documentElement.setAttribute(HELD, '');
  }
  let done = false;
  return () => {
    if (done) return;
    done = true;
    if (--holds === 0) {
      heldBefore += now() - heldSince;
      if (typeof document !== 'undefined') document.documentElement.removeAttribute(HELD);
    }
  };
}

/** The smoke's clock, in seconds: the page's time with the time spent held taken out. */
export function smokeClock(): number {
  const held = heldBefore + (holds > 0 ? now() - heldSince : 0);
  return (now() - held) / 1000;
}
