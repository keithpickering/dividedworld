/**
 * A sign-in lands in one move (docs/plans/2026-12-29-one-move-in-design.md, section 3), in a real browser with the theme's file late:
 * every frame that holds the board's "Index" heading is in the player's theme, and the menu bar never holds a tab on the way.
 */
import { expect, test, type Page } from '@playwright/test';

const EMAIL = 'demo-player@example.test';
const TEST_CODE = '123456';
const MIDNIGHT = '**/assets/midnight-*.css';

interface Frame { index: boolean; color: string; tabs: string[] }

async function record(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { __frames: unknown[] };
    w.__frames = [];
    const tick = () => {
      w.__frames.push({
        index: Array.from(document.querySelectorAll('h1')).some((h) => h.textContent?.trim() === 'Index'),
        color: getComputedStyle(document.documentElement).getPropertyValue('--kb-page-bg').trim(),
        tabs: Array.from(document.querySelectorAll('nav[aria-label="Menu"] a'), (a) => a.textContent ?? '').filter((words) => !words.startsWith('Back to the board')),
      });
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

const color = (page: Page) => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--kb-page-bg').trim());
const theme = (page: Page) => page.locator('html');

test('a sign-in by code draws the board in the player\'s theme, with no tab on the way', async ({ page }) => {
  await page.goto('/settings?section=board');
  await page.getByRole('radio', { name: /Midnight/u }).focus();
  await page.keyboard.press('Space');
  await expect(page.getByText('Saved to your account.')).toBeVisible();
  await expect(theme(page)).toHaveAttribute('data-kb-theme', 'midnight');
  const midnight = await color(page);
  await page.getByRole('navigation', { name: 'Settings sections' }).getByRole('link', { name: 'Account' }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(theme(page)).toHaveAttribute('data-kb-theme', 'house');
  /* A load would start the demo world over, signed in: the HUD's own link is the way. Routing also keeps the HTTP cache out of it. */
  let asked = 0;
  await page.route(MIDNIGHT, async (route) => {
    asked += 1;
    await new Promise((r) => setTimeout(r, 1_500));
    await route.continue();
  });
  await page.getByRole('region', { name: 'Game HUD' }).getByRole('link', { name: 'Sign in' }).click();
  await page.getByLabel('Email address').fill(EMAIL);
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Code from the email')).toBeFocused();
  await record(page);
  await page.keyboard.type(TEST_CODE);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('region', { name: 'Game HUD' }).getByRole('combobox', { name: 'Swap mask' })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole('heading', { level: 1, name: 'Index' })).toBeVisible();
  await page.waitForTimeout(300);
  const frames = await page.evaluate(() => (window as unknown as { __frames: Frame[] }).__frames);
  const withIndex = frames.filter((f) => f.index);
  expect(asked, 'Midnight\'s file was asked for').toBeGreaterThan(0);
  expect(withIndex.length, 'frames with the Index heading').toBeGreaterThan(0);
  /* Soft, so a run that breaks one still says whether the other holds. */
  expect.soft([...new Set(withIndex.map((f) => f.color))]).toEqual([midnight]);
  expect.soft([...new Set(frames.flatMap((f) => f.tabs))], 'menu bar tabs').toEqual([]);
});
