/**
 * Acceptance: toasts, tips, the glass menu bar and Tag Up's tools beside the side HUD (docs/plans/2026-12-30-landscape-phone-plan.md,
 * Task 7). A is 844 by 390 and B 667 by 375. Lengths hold within 1px.
 */

import { expect, test, type Page } from '@playwright/test';

test.use({ reducedMotion: 'reduce', bypassCSP: true });

type Size = { readonly width: number; readonly height: number };
const A: Size = { width: 844, height: 390 };
const B: Size = { width: 667, height: 375 };

const settle = (page: Page) => page.evaluate(async () => {
  await document.fonts.ready;
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
});

async function textSize(page: Page, size: number): Promise<void> {
  await page.evaluate((s) => document.documentElement.setAttribute('data-kb-text-size', String(s)), size);
  await settle(page);
}

/** An element's box, as drawn. */
const box = (page: Page, selector: string) => page.locator(selector).first().evaluate((e) => {
  const r = e.getBoundingClientRect();
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
});

/** Waits for the side HUD: the root's mark, and the HUD standing at the left, the window's height. */
async function expectRail(page: Page): Promise<void> {
  await expect(page.locator(':root')).toHaveAttribute('data-kb-hud', 'side');
  const height = page.viewportSize()!.height;
  await expect.poll(async () => {
    const r = await box(page, '.kb-hud');
    return Math.abs(r.left) <= 1 && Math.abs(r.top) <= 1 && Math.abs(r.height - height) <= 1 && r.width < page.viewportSize()!.width / 2;
  }, { message: 'the HUD stands at the left, as tall as the window' }).toBe(true);
}

const UPRIGHT: Size = { width: 390, height: 844 };
const SIZES = [[A, 100], [A, 200], [B, 100], [B, 200]] as const;
const TIPS = '/?fixture=boards&story=boards-14-tips--tour-hand-phone';
const LENS = '/?fixture=boards&story=boards-01-lens--lens-whoops-who';
const DRAWING = '/?fixture=boards&story=boards-01-graffiti-wall--drawing';

async function open(page: Page, window: Size, url: string, ready: string, size = 100): Promise<void> {
  await page.setViewportSize(window);
  await page.goto(url);
  await expect(page.locator(ready).first()).toBeVisible();
  await textSize(page, size);
}

test('the tip stands right of the rail, whole, with its buttons in reach, at A and B at 100 and 200% text', async ({ page }) => {
  test.setTimeout(120_000);
  for (const [window, size] of SIZES) {
    const at = `${window.width}px at ${size}%`;
    await open(page, window, TIPS, '.kb-tips-panel', size);
    await page.evaluate(() => dispatchEvent(new Event('resize')));
    await settle(page);
    await expectRail(page);
    const rail = (await box(page, '.kb-hud')).right;
    await expect.poll(async () => {
      const r = await box(page, '.kb-tips-panel');
      return r.left >= rail - 1 && r.top >= -1 && r.right <= window.width + 1 && r.bottom <= window.height + 1;
    }, { message: `${at}: the tip is whole in the window, right of the rail` }).toBe(true);
    for (const name of ['Got it', 'Skip all tips']) {
      const own = await page.locator('.kb-tips-panel').getByRole('button', { name }).evaluate((e) => {
        const r = e.getBoundingClientRect();
        const inside = r.top >= -1 && r.bottom <= innerHeight + 1 && r.left >= -1 && r.right <= innerWidth + 1;
        return inside && e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
      });
      expect(own, `${at}: ${name} is in view without scrolling`).toBe(true);
    }
    expect((await box(page, '.kb-tips-words')).height, `${at}: the words' room`).toBeGreaterThanOrEqual(47);
  }
});

test('at A the toasts stand in the room, 360 wide at most and 8 from the right, and Tag Up\'s dock right of the rail', async ({ page }) => {
  test.setTimeout(60_000);
  await open(page, A, '/b/general', '.kb-hud-hand');
  await expectRail(page);
  const rail = (await box(page, '.kb-hud')).right;
  await expect.poll(async () => {
    const r = await box(page, '.kb-toasts');
    return r.width <= 361 && Math.abs(r.right - (A.width - 8)) <= 1 && r.left >= rail - 1 && r.top >= -1 && r.bottom <= A.height + 1;
  }, { message: 'the toasts\' box' }).toBe(true);
  await open(page, A, DRAWING, '.kb-graffiti-dock');
  await expectRail(page);
  await expect.poll(async () => {
    const [d, hud] = [await box(page, '.kb-graffiti-dock'), await box(page, '.kb-hud')];
    return d.left >= hud.right - 1 && d.top >= -1 && d.right <= A.width + 1 && d.bottom <= A.height + 1;
  }, { message: 'the dock is whole in the window, right of the rail' }).toBe(true);
});

test('[holds] upright the toasts run from 16 to 16 across the window', async ({ page }) => {
  await open(page, UPRIGHT, '/b/general', '.kb-hud-hand');
  const r = await box(page, '.kb-toasts');
  expect(Math.abs(r.left - 16)).toBeLessThanOrEqual(1);
  expect(Math.abs(r.right - (UPRIGHT.width - 16))).toBeLessThanOrEqual(1);
});

test('at A the toasts end left of the Lens', async ({ page }) => {
  await open(page, A, LENS, '.kb-float');
  await expectRail(page);
  await expect.poll(async () => (await box(page, '.kb-toasts')).right - (await box(page, '.kb-float')).left).toBeLessThanOrEqual(1);
});

const BACK = '.kb-glass-menu-back';
const CURRENT = '.kb-glass-menu-tab[aria-current="page"]';

test('at A the menu bar is 84 tall at most', async ({ page }) => {
  await open(page, A, '/alerts', CURRENT);
  await expect.poll(async () => (await box(page, '.kb-glass-menu')).height).toBeLessThanOrEqual(85);
});

test('at A and B, 100 and 200% text, Back and the current tab share a row, whole, with nothing scrolling sideways', async ({ page }) => {
  test.setTimeout(90_000);
  for (const [window, size] of SIZES) {
    const at = `${window.width}px at ${size}%`;
    await open(page, window, '/alerts', CURRENT, size);
    await expect.poll(async () => {
      const [back, tab] = [await box(page, BACK), await box(page, CURRENT)];
      const row = Math.abs((back.top + back.bottom) / 2 - (tab.top + tab.bottom) / 2) <= 4;
      const whole = [back, tab].every((r) => r.left >= -1 && r.top >= -1 && r.right <= window.width + 1 && r.bottom <= window.height + 1);
      return row && whole;
    }, { message: `${at}: one row, whole in the window` }).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${at}: sideways`).toBeLessThanOrEqual(0);
  }
});

test('[holds] upright Back and the tabs stand on two rows', async ({ page }) => {
  await open(page, UPRIGHT, '/alerts', CURRENT);
  const [back, tab] = [await box(page, BACK), await box(page, CURRENT)];
  expect(back.bottom).toBeLessThanOrEqual(tab.top + 1);
});
