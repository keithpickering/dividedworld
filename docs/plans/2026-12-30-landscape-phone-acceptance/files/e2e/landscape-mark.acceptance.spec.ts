/**
 * Acceptance: the side HUD's marks on the root (docs/plans/2026-12-30-landscape-phone-plan.md, Task 1). Held: a phone held
 * sideways has `data-kb-hud="side"` and the phone layout, followed through a turn and a change of text size without a reload.
 */
import { expect, test, type Page } from '@playwright/test';

test.use({ reducedMotion: 'reduce', bypassCSP: true });

async function open(page: Page, width: number, height: number): Promise<void> {
  await page.setViewportSize({ width, height });
  await page.goto('/b/general');
  await expect(page.locator('.kb-hud-hand')).toBeVisible();
}

const root = (page: Page) => page.locator(':root');
const textSize = (page: Page, size: string | null) => page.evaluate((s) => {
  if (s === null) document.documentElement.removeAttribute('data-kb-text-size');
  else document.documentElement.setAttribute('data-kb-text-size', s);
}, size);

for (const [width, height] of [[844, 390], [1280, 450]] as const) {
  test(`${width} by ${height}: the root is marked for the side HUD, in the phone layout`, async ({ page }) => {
    await open(page, width, height);
    await expect(root(page)).toHaveAttribute('data-kb-hud', 'side');
    await expect(root(page)).toHaveAttribute('data-kb-layout', 'phone');
  });
}

test('turning upright takes the mark off, and turning back puts it on, with no reload', async ({ page }) => {
  await open(page, 844, 390);
  await expect(root(page)).toHaveAttribute('data-kb-hud', 'side');
  await page.evaluate(() => { (window as unknown as { same: boolean }).same = true; });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(root(page)).not.toHaveAttribute('data-kb-hud', /.*/u);
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(root(page)).toHaveAttribute('data-kb-hud', 'side');
  expect(await page.evaluate(() => (window as unknown as { same?: boolean }).same)).toBe(true);
});

test('at 844 by 560, 200% text adds the mark and taking it off removes it', async ({ page }) => {
  await open(page, 844, 560);
  await expect(root(page)).not.toHaveAttribute('data-kb-hud', /.*/u);
  await textSize(page, '200');
  await expect(root(page)).toHaveAttribute('data-kb-hud', 'side');
  await textSize(page, null);
  await expect(root(page)).not.toHaveAttribute('data-kb-hud', /.*/u);
});

for (const [width, height] of [[1280, 800], [1024, 768]] as const) {
  test(`[holds] ${width} by ${height} has no side HUD mark`, async ({ page }) => {
    await open(page, width, height);
    await expect(root(page)).not.toHaveAttribute('data-kb-hud', /.*/u);
  });
}
