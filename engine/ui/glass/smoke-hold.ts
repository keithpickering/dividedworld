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
 *
 * A pause is not enough for the GPU (#1505): a paused animation keeps its layer composited, so a window that mounts under a modal (the modal's own)
 * asks the GPU for a full set of new textures, a layer and a mask each, at the moment the modal opens, and a tile memory already spent drops tiles of
 * what is on the screen. So Smoke.tsx, which reads `useSmokeHeld`, draws a held layer where the drift stood with no animation and no `will-change`
 * (base.css): the layers stop being compositor layers and are painted into the layer of the window that holds them, and the drift's frame is
 * `driftOffset`, the animation's own curve, so nothing jumps either way.
 *
 * A hold says what it covers (`SmokeHold`): *full* for a layer that hides every window, *modal* (with the layer's own name) for one that is drawn on. The still
 * masks hold under either, as above. The haze's loop (glass/haze-motion.ts) reads which canvases are held (`isLayerHeld`), and pauses its video under a full hold.
 * The drift's clock and `driftOffset` go when the loop replaces the slide (the plan's Task 6).
 */
import { useSyncExternalStore } from 'react';

/** The root's mark while the smoke is held. */
export const HELD = 'data-kb-smoke-held';

const now = () => (typeof performance === 'undefined' ? 0 : performance.now());

let holds = 0;
const listeners = new Set<() => void>();
const emit = () => { for (const l of listeners) l(); };
/** Milliseconds spent held before the current hold began, and when the current hold began. */
let heldBefore = 0;
let heldSince = 0;

/**
 * What a hold covers (the haze in motion design, 2.6). A *full* hold is a layer that hides every window (the pack opening, the Reveal): nothing is seen
 * moving, so every canvas holds and the loop's video pauses. A *modal* hold is a layer that covers the page but is itself drawn on: every canvas that is
 * not inside the modal's own `layer` holds its frame, and the video plays on for the canvases inside it. `layer` names the modal as a subscriber to the
 * loop (glass/haze-motion.ts) names the layer it belongs to; the page's is `PAGE_LAYER`. The still masks hold under either kind, as 2a's do.
 */
export type SmokeHold = { readonly kind: 'full' } | { readonly kind: 'modal'; readonly layer: string };

/** The layer of everything that is not inside a modal. */
export const PAGE_LAYER = 'page';

/** The holds standing, oldest first. A modal's own layer is the newest modal hold's: a modal opened over another covers it. */
const standing: SmokeHold[] = [];
const changes = new Set<() => void>();

/**
 * Whether a canvas on `layer` is held now: any full hold holds it; under modal holds it is held unless it is inside the newest modal's layer; with no hold
 * it is not held.
 */
export function isLayerHeld(layer: string): boolean {
  if (standing.length === 0) return false;
  if (standing.some((h) => h.kind === 'full')) return true;
  const top = standing[standing.length - 1] as { readonly layer: string };
  return top.layer !== layer;
}

/** Whether a full hold stands (the loop's video pauses then, whoever is subscribed). */
export function isFullyHeld(): boolean { return standing.some((h) => h.kind === 'full'); }

/** Calls `listener` each time a hold is taken or let go, of either kind; returns the way to stop. */
export function onHoldsChange(listener: () => void): () => void {
  changes.add(listener);
  return () => { changes.delete(listener); };
}

/** Holds the smoke (a full hold unless it says otherwise); returns the release, which lets go once and no more. */
export function holdSmoke(hold: SmokeHold = { kind: 'full' }): () => void {
  standing.push(hold);
  if (holds++ === 0) {
    heldSince = now();
    if (typeof document !== 'undefined') document.documentElement.setAttribute(HELD, '');
    emit();
  }
  for (const l of changes) l();
  let done = false;
  return () => {
    if (done) return;
    done = true;
    standing.splice(standing.indexOf(hold), 1);
    if (--holds === 0) {
      heldBefore += now() - heldSince;
      if (typeof document !== 'undefined') document.documentElement.removeAttribute(HELD);
      emit();
    }
    for (const l of changes) l();
  };
}

/** The smoke's clock, in seconds: the page's time with the time spent held taken out. */
export function smokeClock(): number {
  const held = heldBefore + (holds > 0 ? now() - heldSince : 0);
  return (now() - held) / 1000;
}

/** Whether the smoke is held now, followed as it changes. */
export function useSmokeHeld(): boolean {
  return useSyncExternalStore(
    (listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    () => holds > 0,
    () => false,
  );
}

/**
 * Where a layer of drift `seconds` and `travel` stands at smoke-clock time `clock`, in pixels from its start (0 to `travel`, drawn leftward): the drift's own curve,
 * base.css's `kb-field-drift` (`ease-in-out`, cubic-bezier(.42, 0, .58, 1)) there and back (`infinite alternate`), each layer's phase being the clock modulo its two
 * runs (Smoke.tsx stamps every layer so). The curve is symmetric, so a run back is the run there played backward.
 */
export function driftOffset(seconds: number, travel: number, clock: number): number {
  const run = 2 * seconds;
  const phase = ((clock % run) + run) % run;
  const along = phase < seconds ? phase / seconds : 2 - phase / seconds;
  return travel * easeInOut(along);
}

/** cubic-bezier(.42, 0, .58, 1) as CSS draws it: x solved by bisection, then y. */
function easeInOut(x: number): number {
  const x1 = 0.42, y1 = 0, x2 = 0.58, y2 = 1;
  const bez = (t: number, a: number, b: number) => 3 * a * t * (1 - t) * (1 - t) + 3 * b * t * t * (1 - t) + t * t * t;
  let lo = 0, hi = 1;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (bez(mid, x1, x2) < x) lo = mid; else hi = mid;
  }
  return bez((lo + hi) / 2, y1, y2);
}
