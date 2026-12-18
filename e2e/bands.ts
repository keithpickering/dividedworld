import type { Locator } from '@playwright/test';
import type { EffectBand } from '../engine/ui/cards/effect-bands.ts';

/**
 * Where a card's pieces are drawn (engine/ui/cards/effect-bands.ts; docs/plans/2026-12-18-effect-bands-design.md): not in the card's host but in a
 * slot of a band layer (`div[data-kb-band]`), a direct child of the content area the host stands in, so a spec that looked for a piece under the host
 * finds nothing there. `inBand` is the piece found where it now lives: in `band`'s layer of the nearest content area above `host`, the area `bodyOf`
 * finds (engine/ui/cards/body.ts). A spun thread's ORIGIN box is an area of its own, inside the opening post's, and its pieces are in its own layers,
 * never in the opening post's, which the `:scope >` keeps apart. Inside a page's own script the same lookup is
 * `(host.closest('[data-kb-content-area]') ?? host).querySelector(':scope > [data-kb-band="<band>"] <css>')`.
 */
export function areaOf(host: Locator): Locator {
  return host.locator('xpath=ancestor::*[@data-kb-content-area][1]');
}

export function inBand(host: Locator, band: EffectBand, css: string): Locator {
  return areaOf(host).locator(`:scope > [data-kb-band="${band}"] ${css}`);
}
