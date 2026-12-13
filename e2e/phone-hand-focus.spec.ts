/**
 * The hand's sheet on the phone ends at the shoulder line and is cut along the tab (the phone HUD tab plan, Task 3). At large text the sheet scrolls, and
 * Tab to the Vending Machine button brings it into view: the scroll leaves the room `scroll-padding-bottom` gives (the tab's height and the glass's medium
 * space), so the button's foot, and its focus ring past that, stand above the tab's top and are not cut by the notch.
 */
import { expect, test } from '@playwright/test';

test.use({ bypassCSP: true, viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', hasTouch: true });

const MOMENT = '/?fixture=boards&moment=02-phone';

for (const size of ['100', '200']) {
  test(`phone, text ${size}%, hand open: Tab to the Vending Machine button leaves its foot and its focus ring above the tab's top`, async ({ page }) => {
    await page.goto(MOMENT);
    const button = page.getByRole('button', { name: /^Hand, \d+ postcards?/ });
    await expect(button).toBeVisible({ timeout: 10_000 });
    const hand = page.getByRole('dialog', { name: 'Your hand' });
    if (!(await hand.isVisible())) await button.click();
    await expect(hand).toBeVisible();
    await expect(hand).not.toHaveAttribute('data-kb-dealing', '', { timeout: 10_000 });
    if (size !== '100') await page.evaluate((s) => document.documentElement.setAttribute('data-kb-text-size', s), size);
    let reached = false;
    for (let i = 0; i < 40 && !reached; i++) {
      await page.keyboard.press('Tab');
      reached = await page.evaluate(() => (document.activeElement as HTMLElement | null)?.textContent?.trim() === 'Vending Machine');
    }
    expect(reached, 'Tab reaches the Vending Machine button').toBe(true);
    const r = await page.evaluate(() => {
      const e = document.activeElement as HTMLElement;
      const cs = getComputedStyle(e);
      const reach = e.matches(':focus-visible') ? parseFloat(cs.outlineOffset) + parseFloat(cs.outlineWidth) : 0;
      const tabTop = document.querySelector('.kb-hud-bar')!.getBoundingClientRect().top;
      return { foot: e.getBoundingClientRect().bottom, reach, tabTop };
    });
    expect(r.reach, 'the ring is drawn').toBeGreaterThan(0);
    expect(r.foot + r.reach, `the button's foot and its ring (${JSON.stringify(r)}) stand above the tab's top`).toBeLessThanOrEqual(r.tabTop);
  });
}
