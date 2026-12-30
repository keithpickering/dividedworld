/**
 * The phone's HUD bar is cut to the glass's tab by a `clip-path` whose foot is the bar's own bottom. A focus ring
 * reaches `outline-offset` plus `outline-width` past a control, so the last row's controls need that much room
 * under them inside the bar, or the ring is cut at the foot (the phone HUD tab plan, Task 1's quality review).
 */
import { expect, test } from '@playwright/test';

test.use({ reducedMotion: 'reduce', bypassCSP: true });

/** The bar's focusable controls: the avatar's button, the mask picker, the bell's link, Menu and Hand. */
const CONTROLS = ['kb-hud-alerts', 'kb-hud-avatar', 'kb-hud-hand', 'kb-hud-menu', 'kb-hud-swap'] as const;
/** One layout unit: Chrome snaps layout boxes to 1/64 px, so two edges that meet exactly can read up to that far apart. */
const LAYOUT_UNIT = 1 / 64;

const WITHIN_PHONE = '/?fixture=boards&story=boards-00-hud-past-the-cap--within-the-cap-phone';

for (const size of ['100', '150', '200']) {
  test(`phone, within the cap, text ${size}%: a focus ring on the avatar, picker, bell, Menu and Hand clears the bar's cut at the foot`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(WITHIN_PHONE);
    await expect(page.locator('.kb-hud')).toBeVisible();
    if (size !== '100') await page.evaluate((s) => document.documentElement.setAttribute('data-kb-text-size', s), size);
    expect(await page.locator('.kb-hud-orbs-note').count(), 'nothing is past the cap').toBe(0);
    const seen = new Set<string>();
    for (let i = 0; i < 60 && seen.size < CONTROLS.length; i++) {
      await page.keyboard.press('Tab');
      const r = await page.evaluate((controls) => {
        const e = document.activeElement as HTMLElement | null;
        const bar = document.querySelector('.kb-hud-bar');
        if (!e || !bar || !e.matches(':focus-visible') || !e.closest('.kb-hud-bar')) return null;
        const cs = getComputedStyle(e);
        const reach = parseFloat(cs.outlineOffset) + parseFloat(cs.outlineWidth);
        const name = controls.find((c) => e.closest(`.${c}`)) ?? '';
        return { name, ringBottom: e.getBoundingClientRect().bottom + reach, barBottom: bar.getBoundingClientRect().bottom, reach };
      }, [...CONTROLS]);
      if (!r || !r.name || seen.has(r.name)) continue;
      seen.add(r.name);
      expect(r.reach, `${r.name} ring reach`).toBeGreaterThanOrEqual(6);
      expect(r.ringBottom, `${r.name}: the ring's foot is inside the bar's cut (${r.barBottom - r.ringBottom}px to spare)`).toBeLessThanOrEqual(r.barBottom + LAYOUT_UNIT);
    }
    expect([...seen].sort()).toEqual([...CONTROLS]);
  });
}
