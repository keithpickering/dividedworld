/**
 * The page's room in a browser (engine/ui/room.ts), for what only a page can show: the mark is on pages that draw no thread, and
 * beside the rail the screens that fold narrow scroll nowhere sideways and the words a component picks agree with the stylesheets.
 */
import { expect, test, type Page } from '@playwright/test';

test.use({ reducedMotion: 'reduce', bypassCSP: true });

const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('pages with no thread are marked too, sideways and upright', async ({ page }) => {
  for (const path of ['/welcome', '/settings']) {
    await page.setViewportSize({ width: 844, height: 390 });
    await page.goto(path);
    await expect(page.locator(':root'), path).toHaveAttribute('data-kb-room', 'wide');
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator(':root'), path).toHaveAttribute('data-kb-room', 'narrow');
  }
});

test('at 667 by 375 the room is narrow: a post\'s date is the narrow one and no screen scrolls sideways', async ({ page }) => {
  /* A narrow date drops the year only within that year, and the post is from October 2026. */
  await page.clock.setFixedTime(new Date('2026-12-31T12:00:00Z'));
  await page.setViewportSize({ width: 667, height: 375 });
  await page.goto('/?fixture=boards&moment=03-react');
  await expect(page.locator(':root')).toHaveAttribute('data-kb-room', 'narrow');
  /* The window is over 40em, so only the room makes this date drop its year. */
  const date = page.locator('#post-42 time').first();
  await expect(date).not.toContainText(/\b20\d\d\b/u);
  const profile = await page.locator('#post-42 .kb-postbit a[href^="/c/"]').first().getAttribute('href');
  for (const path of [null, '/b/general', '/', profile!]) {
    if (path !== null) await page.goto(path);
    await expect(page.locator('.kb-page h1, .kb-page h2').first()).toBeVisible();
    await expect(page.locator(':root'), path ?? 'the thread').toHaveAttribute('data-kb-room', 'narrow');
    expect(await sideways(page), path ?? 'the thread').toBeLessThanOrEqual(0);
  }
});
