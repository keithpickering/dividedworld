import { expect, test, type Page } from '@playwright/test';
import { windowPlace } from '../engine/ui/frame/window-place.ts';

/**
 * The board's window (docs/plans/2026-12-15-board-window-design.md, sections 1, 2 and 5): wider than 1280px a board page is a 1280px
 * framed window, centered, on the glass's plain ground, with no scrollbar drawn (the drawn one is a later task's); at 1280px and
 * narrower it is as it stands, the frame spanning the screen and the document's styled bar. The window's place is `windowPlace`'s.
 */
/* Playwright's headless Chromium starts with --hide-scrollbars, which hides the styled bar too; this spec keeps the bars, so a
   document bar that is meant not to show is proven by its width, not by the flag. The other flags are the config's. */
test.use({
  deviceScaleFactor: 1,
  launchOptions: { args: ['--font-render-hinting=none', '--disable-lcd-text', '--force-color-profile=srgb'], ignoreDefaultArgs: ['--hide-scrollbars'] },
});

const box = async (page: Page, selector: string) => {
  const b = await page.locator(selector).first().boundingBox();
  expect(b, selector).not.toBeNull();
  return b!;
};
const barWidth = (page: Page) => page.evaluate(() => window.innerWidth - document.documentElement.clientWidth);
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function openThread(page: Page): Promise<void> {
  await page.goto('/b/general');
  await page.getByRole('link', { name: 'The long one', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'The long one' })).toBeVisible();
}

for (const width of [2560, 1920, 1281]) {
  test.describe(`windowed, ${width}px wide`, () => {
    test.use({ viewport: { width, height: 900 } });

    test('the frame is the window\'s place, with the bars inside its edges, the column whole, no bar and no sideways scroll', async ({ page }) => {
      await openThread(page);
      const place = windowPlace(width, null);
      expect(place.windowed).toBe(true);
      const frame = await box(page, '.kb-frame');
      expect(frame.x).toBe(place.left);
      expect(frame.width).toBe(place.width);
      /* Left and right the frame wears 4px of the face; the bars stand inside them. */
      const edge = await page.locator('.kb-frame').evaluate((e) => { const c = getComputedStyle(e); return [c.borderLeftWidth, c.borderRightWidth, c.borderTopWidth, c.borderBottomWidth]; });
      expect(edge).toEqual(['4px', '4px', '0px', '0px']);
      for (const selector of ['.kb-titlebar', '.kb-tb']) {
        const b = await box(page, selector);
        expect(b.x, `${selector} left`).toBe(place.left + 4);
        expect(b.width, `${selector} width`).toBe(place.width - 8);
      }
      const column = await box(page, '.kb-frame > .kb-page');
      if (width >= 1920) expect(column.width).toBeCloseTo(1200, 0);
      expect(column.x).toBeGreaterThanOrEqual(place.left + 4);
      expect(column.x + column.width).toBeLessThanOrEqual(place.left + place.width - 4 - 16 + 0.5);
      /* No bar is drawn by the document, and nothing scrolls sideways. */
      expect(await barWidth(page)).toBe(0);
      expect(await overflow(page)).toBe(0);
      /* The HUD is glass over the desktop and spans the screen. */
      const hud = await box(page, '.kb-hud');
      expect(hud.x).toBe(0);
      expect(hud.width).toBe(width);
    });

    test('the window stays a window while the page is long, and a long page scrolls by wheel', async ({ page }) => {
      await openThread(page);
      await page.mouse.move(width / 2, 400);
      await page.mouse.wheel(0, 600);
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
      expect(await barWidth(page)).toBe(0);
    });
  });
}

for (const width of [1280, 390]) {
  test.describe(`maximized, ${width}px wide`, () => {
    test.use({ viewport: { width, height: 900 } });

    test('the frame spans the screen with no border, and the document\'s bar is the styled one', async ({ page }) => {
      await openThread(page);
      const frame = await box(page, '.kb-frame');
      expect(frame.x).toBe(0);
      /* The screen's width is what the document's bar leaves: the frame is all of it. */
      const client = await page.evaluate(() => document.documentElement.clientWidth);
      expect(frame.width).toBe(client);
      const edge = await page.locator('.kb-frame').evaluate((e) => { const c = getComputedStyle(e); return [c.borderLeftWidth, c.borderRightWidth]; });
      expect(edge).toEqual(['0px', '0px']);
      await page.evaluate(() => { document.body.style.minHeight = '4000px'; });
      /* A phone's bar is the device's overlay one where it has no room for a classic bar; the styled one is 16px wherever a bar is drawn. */
      expect(await barWidth(page)).toBe(16);
      expect(await overflow(page)).toBe(0);
      expect((await box(page, '.kb-hud')).width).toBe(client);
    });
  });
}
