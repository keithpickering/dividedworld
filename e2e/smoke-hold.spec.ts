import { expect, test, type Page } from '@playwright/test';

/**
 * The haze under a layer that covers the page (#1495, the owner's answer of 2026-12-08; engine/ui/glass/smoke-hold.ts): while the pack opening is up the root is
 * marked held, and when it is gone the mark is gone. The still masks stand still throughout (the haze in motion, 2.3): none slides, none is animated, and none is a
 * compositor layer, held or not. The machine is the board story of the packs, the root marked for Smooth the way Settings marks it.
 */
test.use({ bypassCSP: true, reducedMotion: 'no-preference' });

type Layer = { id: string; animation: string; willChange: string; x: number };

/** Each still layer's (named once, as it is first seen) animation, will-change and where it stands. */
const layers = (page: Page): Promise<Layer[]> => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.kb-smoke-layer')].map((el, n) => {
  el.dataset.holdId ??= `${n}-${Math.random()}`;
  const cs = getComputedStyle(el);
  return { id: el.dataset.holdId, animation: cs.animationName, willChange: cs.willChange, x: new DOMMatrix(cs.transform).m41 };
}));

test('the pack opening holds the haze, whose still masks stand still and are no compositor layers before, during and after', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1080 });
  await page.goto('/?fixture=boards&story=boards-booster-packs--machine');
  await page.evaluate(() => { document.documentElement.setAttribute('data-kb-motion', 'full'); document.documentElement.setAttribute('data-kb-motion-feel', 'smooth'); });
  await expect.poll(async () => (await layers(page)).length).toBeGreaterThan(0);
  const stands = (ls: Layer[]) => expect(ls.filter((l) => l.animation !== 'none' || l.willChange !== 'auto' || l.x !== 0), 'layers that move or are composited').toEqual([]);
  stands(await layers(page));

  const slot = page.getByRole('button', { name: /^Buy Booster, 3\.00 orbs/ });
  await slot.click();
  await page.getByRole('button', { name: 'Buy Booster · 3.00' }).click();
  await expect(page.getByRole('dialog', { name: 'Opening a Booster' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-kb-smoke-held', '');
  stands(await layers(page));
  await page.waitForTimeout(700);
  stands(await layers(page));

  await page.keyboard.press('Escape');
  await expect(page.locator('.kb-opening-layer')).toHaveCount(0, { timeout: 5000 });
  await expect(page.locator('html')).not.toHaveAttribute('data-kb-smoke-held', '');
  stands(await layers(page));
});
