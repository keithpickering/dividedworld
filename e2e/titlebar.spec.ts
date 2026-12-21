import { copyFileSync } from 'node:fs';
import { expect, test, type Page, type TestInfo } from '@playwright/test';

/**
 * The window title bar end to end (docs/plans/2026-12-10-window-titlebar-plan.md, Task 8), on the demo world, signed in: the bar is drawn and says the
 * page's title, which is also document.title; a move to a board changes both; Close opens My characters; Maximize is Full Screen where the browser lets
 * it; on a phone the bar scrolls away and the toolbar holds at the top; and the bar goes gray while a modal is open (the React picker, from a post).
 * Set KB_SHOTS to a folder and the screenshots are copied there too (a test-only convenience; CI writes nothing outside the repo).
 */
test.use({ deviceScaleFactor: 2, viewport: { width: 1280, height: 800 } });

const SITE = 'Divided World';
const bar = (page: Page) => page.locator('.kb-titlebar');
const barTitle = (page: Page) => page.locator('.kb-titlebar-title');

async function shot(page: Page, testInfo: TestInfo, name: string, target?: Parameters<Page['screenshot']>[0]) {
  const path = testInfo.outputPath(`${name}.png`);
  await page.screenshot({ path, ...target });
  const out = process.env.KB_SHOTS;
  if (out) copyFileSync(path, `${out}/${name}.png`);
}

async function openThread(page: Page) {
  await page.goto('/b/general');
  await page.getByRole('link', { name: 'Who keeps reacting with a thumbs up?', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Who keeps reacting with a thumbs up?' })).toBeVisible();
}

test('the bar is drawn, and document.title and the bar say the thread\'s title', async ({ page }, testInfo) => {
  await openThread(page);
  await expect(bar(page)).toBeVisible();
  const expected = `Who keeps reacting with a thumbs up? - ${SITE}`;
  await expect.poll(() => page.title()).toBe(expected);
  await expect(barTitle(page)).toHaveText(expected);
  await expect(bar(page)).toHaveAttribute('data-kb-active', 'true');
  expect((await bar(page).boundingBox())!.y).toBe(0);
  await shot(page, testInfo, 'titlebar-wide', { clip: { x: 0, y: 0, width: 1280, height: 120 } });
});

test('the icon sits inside the gradient strip, the three buttons touch', async ({ page }) => {
  await openThread(page);
  const box = async (sel: string) => (await page.locator(sel).first().boundingBox())!;
  const b = await box('.kb-titlebar');
  const icon = page.locator('.kb-titlebar-icon');
  if (await icon.count()) {
    const i = await box('.kb-titlebar-icon');
    /* The strip is inside the 1px top and left bevel and the 1px padding. */
    expect(i.y).toBeGreaterThanOrEqual(b.y + 2);
    expect(i.y + i.height).toBeLessThanOrEqual(b.y + b.height - 1);
    expect(i.x).toBeGreaterThanOrEqual(b.x + 3);
  }
  const buttons = page.locator('.kb-titlebar-btn');
  if (await buttons.count() >= 3) {
    const [min, max, close] = [await buttons.nth(0).boundingBox(), await buttons.nth(1).boundingBox(), await buttons.nth(2).boundingBox()];
    expect(max!.x - (min!.x + min!.width)).toBe(0);
    expect(close!.x - (max!.x + max!.width)).toBe(0);
  }
});

test('moving to a board changes both', async ({ page }) => {
  await openThread(page);
  const before = await page.title();
  await page.locator('.kb-nav').getByRole('link', { name: 'General', exact: true }).click();
  await expect(page).toHaveURL(/\/b\/general$/u);
  await expect.poll(() => page.title()).not.toBe(before);
  const now = await page.title();
  expect(now).toMatch(new RegExp(` - ${SITE}$`, 'u'));
  await expect(barTitle(page)).toHaveText(now);
});

test('Close closes the window at the Index; it no longer opens My characters (the HUD\'s Menu does)', async ({ page }) => {
  await openThread(page);
  await bar(page).getByRole('button', { name: 'Close' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-kb-window', 'closed');
  expect(new URL(page.url()).pathname).toBe('/');
  await expect(page.locator('button.kb-desktop-icon')).toBeFocused();
});

test('Maximize enters full screen where the run allows it', async ({ page }) => {
  await openThread(page);
  const supported = await page.evaluate(() => document.fullscreenEnabled);
  test.skip(!supported, 'this headless browser reports document.fullscreenEnabled false');
  await bar(page).getByRole('button', { name: 'Maximize' }).click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null), { timeout: 5_000, message: 'full screen entered' }).toBe(true);
  await expect(bar(page).getByRole('button', { name: 'Restore' })).toBeVisible();
});

test.describe('a phone', () => {
  test.use({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });

  test('the bar scrolls away and the toolbar holds at the top', async ({ page }, testInfo) => {
    await openThread(page);
    await page.evaluate(() => { document.body.style.minHeight = '4000px'; });
    await page.evaluate(() => window.scrollTo(0, 0));
    const top = await bar(page).boundingBox();
    const tb0 = await page.locator('.kb-tb').boundingBox();
    expect(top!.y).toBe(0);
    expect(tb0!.y).toBeCloseTo(top!.height, 0);
    await shot(page, testInfo, 'titlebar-phone', { clip: { x: 0, y: 0, width: 390, height: 140 } });
    await page.evaluate(() => window.scrollTo(0, 600));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(500);
    const gone = await bar(page).boundingBox();
    /* The toolbar is sticky, and a scroll down slides it up by its height less a 1px sliver (toolbar.css), so it is still the window's top edge; a scroll up brings it back whole. */
    expect(gone!.y + gone!.height, 'the bar is above the window').toBeLessThanOrEqual(0);
    await expect.poll(async () => { const b = (await page.locator('.kb-tb').boundingBox())!; return b.y + b.height; }, { message: 'the toolbar has slid up, its 1px sliver at the window\'s top' }).toBeCloseTo(1, 0);
    await page.evaluate(() => window.scrollBy(0, -40));
    await expect.poll(async () => (await page.locator('.kb-tb').boundingBox())!.y, { message: 'the toolbar is back, held at the window\'s top' }).toBe(0);
    expect((await bar(page).boundingBox())!.y + (await bar(page).boundingBox())!.height, 'the bar is still scrolled away').toBeLessThanOrEqual(0);
  });

  test('Settings\' preview bar is the phone\'s height, its buttons inside it', async ({ page }) => {
    /* The glass draws no toolbar, so nothing sets --kb-titlebar-height on the root there: the preview's bar finds its own phone height. */
    await page.goto('/settings?section=board');
    const preview = page.locator('.kb-acct-titlebar-preview .kb-titlebar');
    await preview.scrollIntoViewIfNeeded();
    const barBox = (await preview.boundingBox())!;
    expect(barBox.height).toBeCloseTo(20, 0);
    for (const b of await preview.locator('.kb-titlebar-btn').all()) {
      const box = (await b.boundingBox())!;
      expect(box.height).toBeCloseTo(16, 0);
      expect(box.y).toBeGreaterThanOrEqual(barBox.y);
      expect(box.y + box.height).toBeLessThanOrEqual(barBox.y + barBox.height);
    }
  });
});

test('the bar goes gray while a modal is open', async ({ page }, testInfo) => {
  await openThread(page);
  await expect(bar(page)).toHaveAttribute('data-kb-active', 'true');
  await page.locator('#post-3').getByRole('button', { name: 'React' }).click();
  await expect(page.getByRole('dialog', { name: /^React to / })).toBeVisible();
  await expect(bar(page)).toHaveAttribute('data-kb-active', 'false');
  await shot(page, testInfo, 'titlebar-inactive', { clip: { x: 0, y: 0, width: 1280, height: 120 } });
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: /^React to / })).toHaveCount(0);
  await expect(bar(page)).toHaveAttribute('data-kb-active', 'true');
});

test('Settings\' Title bar row', async ({ page }, testInfo) => {
  await page.goto('/settings?section=board');
  const row = page.getByRole('group', { name: 'Title bar' });
  await expect(row).toBeVisible();
  await row.scrollIntoViewIfNeeded();
  const path = testInfo.outputPath('titlebar-settings.png');
  await row.screenshot({ path });
  if (process.env.KB_SHOTS) copyFileSync(path, `${process.env.KB_SHOTS}/titlebar-settings.png`);
});
