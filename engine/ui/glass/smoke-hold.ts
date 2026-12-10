/**
 * The smoke's hold (#1495, the owner's answer of 2026-12-08; the haze in motion design, 2.6): while a layer covers the page (the pack opening, a glass
 * overlay, a board's modal), the haze under it holds. The resting look is unchanged.
 *
 * A hold is a mark on the root, `data-kb-smoke-held`, which base.css uses to hide the page's still masks under a modal (the page is dimmed and held, and
 * its tiles go back to the compositor, #1505). The still masks stand still and are no compositor layers whether held or not (Smoke.tsx), so a hold has
 * nothing to pause or freeze in them. Holds nest; the mark stands until the last is let go.
 *
 * A hold says what it covers (`SmokeHold`): *full* for a layer that hides every window, *modal* (with the layer's own name) for one that is drawn on. The haze's
 * loop (glass/haze-motion.ts) reads which canvases are held (`isLayerHeld`), keeps each held canvas's last frame, and pauses its video under a full hold.
 */
/** The root's mark while the smoke is held. */
export const HELD = 'data-kb-smoke-held';

let holds = 0;

/**
 * What a hold covers (the haze in motion design, 2.6). A *full* hold is a layer that hides every window (the pack opening, the Reveal): nothing is seen
 * moving, so every canvas holds and the loop's video pauses. A *modal* hold is a layer that covers the page but is itself drawn on: every canvas that is
 * not inside the modal's own `layer` holds its frame, and the video plays on for the canvases inside it. `layer` names the modal as a subscriber to the
 * loop (glass/haze-motion.ts) names the layer it belongs to; the page's is `PAGE_LAYER`. The still masks hold under either kind, as 2a's do.
 */
export type SmokeHold = { readonly kind: 'full' } | { readonly kind: 'modal'; readonly layer: string };

/** The layer of everything that is not inside a modal. */
export const PAGE_LAYER = 'page';

/** The mark a modal's overlay carries with its layer's name, for a window drawn in the modal but not in its React tree (a float hosted beside its box) to find the layer by. */
export const SMOKE_LAYER_ATTR = 'data-kb-smoke-layer';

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
  if (holds++ === 0 && typeof document !== 'undefined') document.documentElement.setAttribute(HELD, '');
  for (const l of changes) l();
  let done = false;
  return () => {
    if (done) return;
    done = true;
    standing.splice(standing.indexOf(hold), 1);
    if (--holds === 0 && typeof document !== 'undefined') document.documentElement.removeAttribute(HELD);
    for (const l of changes) l();
  };
}
