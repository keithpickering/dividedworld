import { expect, test, type Page } from '@playwright/test';
import { loadFaces } from './fonts.ts';
import { settled } from './settled.ts';

/**
 * Where a board starts when it is reached from the glass (#1838). The app's shell swaps the glass page for the board's frame, and the glass page is
 * lifted out of the layout for its exit (engine/ui/glass/Held.tsx), so the board would keep the window's leftover scroll: with no kept place it starts
 * at its top (engine/ui/frame/Frame.tsx), and with one on a page with no posts it gets its scroll back (engine/ui/glass/back.ts, restoreScroll), by
 * Escape as by the menu bar's Back. Only a browser has the three together: the crossing, the board's document loading before the router moves to it,
 * and Escape's keydown still on its way up to the window as Back starts the restore.
 */
test.use({ viewport: { width: 1440, height: 500 }, deviceScaleFactor: 1 });

const scrollY = (page: Page) => page.evaluate(() => window.scrollY);

/**
 * Opens `path` and waits until its page is drawn taller than `rise` beyond the window, so it can be scrolled, and is at its own height: a face that arrives after the scroll sets the words
 * again, the front page is 25 px shorter, and its foot is no longer where the scroll kept for it was read (#2000).
 */
async function open(page: Page, path: string, rise: number) {
  await page.goto(path);
  await page.waitForFunction(() => '__kbFake' in globalThis);
  await page.waitForFunction((r) => document.documentElement.scrollHeight - window.innerHeight > r, rise);
  await loadFaces(page);
  await settled(page, { loops: true });
}

/** Scrolls to the page's foot and waits for the window to say so. */
async function toFoot(page: Page): Promise<number> {
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect.poll(() => scrollY(page)).toBeGreaterThan(0);
  return scrollY(page);
}

test('a glass page opened by its address, left from its foot by Escape: the board starts at its top', async ({ page }) => {
  await open(page, '/guide', 1000);
  await toFoot(page);
  await page.keyboard.press('Escape');
  await page.waitForURL((u) => u.pathname === '/');
  await expect(page.getByRole('main')).toBeVisible();
  /* Held for a while, not read once: the board's content drawing late must not leave it anywhere else. */
  await expect.poll(() => scrollY(page), { timeout: 3000 }).toBe(0);
  await page.waitForTimeout(1000);
  expect(await scrollY(page)).toBe(0);
});

for (const by of ['Escape', 'the Back button'] as const) {
  test(`a board with no posts, left scrolled for the glass, gets its scroll back by ${by}`, async ({ page }) => {
    await open(page, '/', 300);
    const kept = await toFoot(page);
    await page.locator('a[href="/license"]').first().click();
    await page.waitForURL((u) => u.pathname === '/license');
    await expect(page.getByRole('navigation', { name: 'Menu' })).toBeVisible();
    if (by === 'Escape') await page.keyboard.press('Escape');
    else await page.getByRole('link', { name: /Back to the board/u }).click();
    await page.waitForURL((u) => u.pathname === '/');
    await expect.poll(() => scrollY(page), { timeout: 10_000 }).toBe(kept);
    await page.waitForTimeout(1000);
    expect(await scrollY(page)).toBe(kept);
  });
}
