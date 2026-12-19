import { expect, test, type Page } from '@playwright/test';

/**
 * The window toy's own cases, beside its acceptance specs (docs/plans/2026-12-19-window-toy-plan.md). Read on the demo world, signed in, at 1280 by 800.
 */
test.use({ viewport: { width: 1280, height: 800 } });
test.setTimeout(90_000);

const caption = (page: Page, name: string) => page.locator('.kb-titlebar').first().getByRole('group', { name: 'Window' }).getByRole('button', { name });

/** The page scrolled down in steps a reader's wheel would make, so each post on the way comes into view. */

/** The board, scrolled to some y, and the thread opened from it; returns the y the board was left at. */
async function boardThenThread(page: Page): Promise<number> {
  await page.goto('/b/general');
  const board = page.url();
  await expect(page.getByRole('link', { name: 'The long one' }).first()).toBeVisible({ timeout: 20_000 });
  await page.evaluate(() => window.scrollTo(0, 220));
  /* The link is brought into view first and the place read after, since a click that must scroll to it would move the board: the y is the one the board is left at, not assumed. */
  await page.getByRole('link', { name: 'The long one' }).first().scrollIntoViewIfNeeded();
  const y = await page.evaluate(() => window.scrollY);
  expect(y).toBeGreaterThan(0);
  await page.getByRole('link', { name: 'The long one' }).first().click({ timeout: 20_000 });
  await page.waitForURL((u) => u.toString() !== board, { timeout: 20_000 });
  await expect(page.locator('main.kb-page')).toBeVisible();
  return y;
}

test('Back after Back alone restores the board\'s scroll (the baseline the toy must keep)', async ({ page }) => {
  const y = await boardThenThread(page);
  await page.goBack();
  await expect(page.getByRole('link', { name: 'The long one' }).first()).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => page.evaluate(() => window.scrollY), { timeout: 5_000 }).toBeGreaterThan(y - 4);
  expect(Math.abs((await page.evaluate(() => window.scrollY)) - y)).toBeLessThanOrEqual(4);
});

test('Minimize in the thread, then Back: the board is open at the scroll it was left at', async ({ page }) => {
  const y = await boardThenThread(page);
  await caption(page, 'Minimize').click();
  await expect(page.locator('html')).toHaveAttribute('data-kb-window', 'minimized');
  await page.goBack();
  await expect(page.locator('html')).not.toHaveAttribute('data-kb-window', /.*/u);
  await expect(page.getByRole('link', { name: 'The long one' }).first()).toBeVisible({ timeout: 20_000 });
  await expect.poll(async () => Math.abs((await page.evaluate(() => window.scrollY)) - y), { timeout: 5_000 }).toBeLessThanOrEqual(4);
});

test('A modal opened from the HUD while away, then closed, leaves the taskbar item working', async ({ page }) => {
  await page.goto('/b/general');
  await page.waitForFunction(() => '__kbFake' in globalThis);
  await caption(page, 'Minimize').click();
  await expect(page.locator('html')).toHaveAttribute('data-kb-window', 'minimized');
  const opener = page.locator('.kb-hud button.kb-hud-turn, .kb-hud button.kb-hud-secret').first();
  await opener.click({ timeout: 10_000 });
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.locator('button.kb-taskbar-item').click();
  await expect(page.locator('html')).not.toHaveAttribute('data-kb-window', /.*/u);
  await expect(page.locator('main.kb-page')).toBeVisible();
});
