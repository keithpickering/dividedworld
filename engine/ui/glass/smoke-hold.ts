/**
 * The smoke's hold (#1495, the owner's answer of 2026-12-08; the haze in motion design, 2.6): while a layer covers the page (the pack opening, a glass
 * overlay, a board's modal), the haze under it holds. The resting look is unchanged.
 *
 * A hold is a mark on the root, `data-kb-smoke-held`, which base.css uses to hide the page's still masks under a modal (the page is dimmed and held, and
 * its tiles go back to the compositor, #1505). The still masks stand still and are no compositor layers whether held or not (Smoke.tsx), so a hold has
 * nothing to pause or freeze in them. Holds nest; the mark stands until the last is let go.
 *
 * A hold says what it covers (`SmokeHold`): *full* for a layer that hides every window, *modal* for one that is drawn on. The haze's loop (glass/haze-motion.ts)
 * reads which canvases are held (`isLayerHeld`), tells each canvas when it is held and when it is let go, and pauses its video under a full hold.
 */
/** The root's mark while the smoke is held. */
export const HELD = 'data-kb-smoke-held';

let holds = 0;

/**
 * What a hold covers (the haze in motion design, 2.6, as the owner's answer to #1528 amended it). A *full* hold is a layer that hides every window (the pack
 * opening, the Reveal): nothing is seen moving, so every canvas holds and the loop's video pauses. A *modal* hold is a layer that covers the page but is itself drawn
 * on: the page is bare ground behind it (as 2a's is), so the page's canvas is held (hidden, drawing nothing), and every other canvas (the menu bar's, the HUD's,
 * a popover's, a window dimmed under the scrim, the modal's own) is in view and keeps playing, the video with it. No visible canvas holds a frozen frame. When a
 * hold ends, each canvas it held fades in at the video's current frame (haze-motion.ts `subscribe`'s `onHold`, MotionCanvas.tsx, base.css).
 */
export type SmokeHold = { readonly kind: 'full' } | { readonly kind: 'modal' };

/** The layer of the page's own canvas: the one a modal hold holds. */
export const PAGE_LAYER = 'page';

/** The layer of every other canvas: held only by a full hold. */
export const CHROME_LAYER = 'chrome';

/** The holds standing, oldest first. */
const standing: SmokeHold[] = [];
const changes = new Set<() => void>();

/** Whether a canvas on `layer` is held now: a full hold holds every canvas; a modal hold holds the page's alone; with no hold none is held. */
export function isLayerHeld(layer: string): boolean {
  if (standing.length === 0) return false;
  return standing.some((h) => h.kind === 'full') || layer === PAGE_LAYER;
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
