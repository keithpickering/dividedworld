import { expect, test, type Page } from '@playwright/test';

/**
 * The Windows 95 scrollbar (the window-titlebar design, section 7): on a board page the document's scrollbar is 16px wide, drawn with
 * ::-webkit-scrollbar (engine/ui/frame/scrollbar.css); a glass page keeps the browser's own. The browser's default width is read from a
 * bare page with no stylesheet, in the same browser run, so the test holds on any platform.
 */
/* Playwright's headless Chromium starts with --hide-scrollbars, which hides the styled bar too; this spec keeps the bars. The other flags are the config's. */
test.use({
  deviceScaleFactor: 1,
  viewport: { width: 1000, height: 500 },
  launchOptions: { args: ['--font-render-hinting=none', '--disable-lcd-text', '--force-color-profile=srgb'], ignoreDefaultArgs: ['--hide-scrollbars'] },
});

const barWidth = (page: Page): Promise<number> => page.evaluate(() => window.innerWidth - document.documentElement.clientWidth);

async function browserDefault(page: Page): Promise<number> {
  await page.setContent('<!doctype html><html><body><div style="height:4000px">tall</div></body></html>');
  return barWidth(page);
}

test('a board page draws the 16px scrollbar', async ({ page }, testInfo) => {
  await page.goto('/b/general');
  await expect(page.locator('.kb-frame')).toBeVisible();
  await page.evaluate(() => { document.body.style.minHeight = '4000px'; });
  expect(await barWidth(page)).toBe(16);
  await page.screenshot({ path: testInfo.outputPath('scrollbar.png'), clip: { x: 1000 - 120, y: 0, width: 120, height: 500 } });
});

test('a glass page keeps the browser default scrollbar', async ({ page }) => {
  const dflt = await browserDefault(page);
  await page.goto('/settings');
  await expect(page.locator('.kb-frame')).toHaveCount(0);
  await page.evaluate(() => { document.body.style.minHeight = '4000px'; });
  expect(await barWidth(page)).toBe(dflt);
});

test('on a board page the glass laid over the body keeps its themed colors, and the frame leaves them', async ({ page }) => {
  await page.goto('/b/general');
  await expect(page.locator('.kb-frame')).toBeVisible();
  const colors = await page.evaluate(() => {
    const outside = document.body.appendChild(document.createElement('div'));
    const inside = document.querySelector('.kb-frame')!.appendChild(document.createElement('div'));
    return [getComputedStyle(outside).scrollbarColor, getComputedStyle(inside).scrollbarColor, getComputedStyle(document.documentElement).scrollbarColor];
  });
  expect(colors[0]).not.toBe('auto');
  expect(colors[1]).toBe('auto');
  expect(colors[2]).toBe('auto');
});

test('windowed (1400 wide) the document\'s own bar takes no width: the window draws its own', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 500 });
  await page.goto('/b/general');
  await expect(page.locator('.kb-frame')).toBeVisible();
  await page.evaluate(() => { document.body.style.minHeight = '4000px'; });
  expect(await barWidth(page)).toBe(0);
  await expect(page.locator('.kb-wsb')).toBeVisible();
});
