import type { Locator } from '@playwright/test';

/**
 * Brings a post's content area to the middle of the part of the window nothing covers (the root's scroll padding at the top; at the foot the larger of its scroll padding and the HUD, as clearView reads them), so the post is
 * framed (engine/ui/cards/framed.ts) and an effect that starts on sight starts: `scrollIntoView({ block: 'center' })` alone centers it in the whole window,
 * and with a tall HUD that can leave a short post part under it.
 */
export const frameArea = (area: Locator) => area.evaluate((el) => {
  el.scrollIntoView({ block: 'center' });
  const root = document.documentElement;
  const top = Number.parseFloat(getComputedStyle(root).scrollPaddingTop) || 0;
  const hud = Number.parseFloat(root.style.getPropertyValue('--kb-hud-measured')) || 0;
  const foot = Math.max(Number.parseFloat(getComputedStyle(root).scrollPaddingBottom) || 0, hud);
  const r = el.getBoundingClientRect();
  window.scrollBy(0, (r.top + r.bottom) / 2 - (top + window.innerHeight - foot) / 2);
});
