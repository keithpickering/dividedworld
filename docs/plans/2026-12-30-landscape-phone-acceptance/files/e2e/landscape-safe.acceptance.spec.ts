/**
 * Acceptance: notches and rounded corners (docs/plans/2026-12-30-landscape-phone-plan.md, Task 8). The insets are the root's
 * `--kb-safe-*` lengths, set here on the root's own style as a phone's `env()` would give them. A is 844 by 390. Within 1px.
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
const LENS = '/?fixture=boards&story=boards-01-lens--lens-whoops-who';
const CONTROLS = 'a[href], button, select, input';

async function open(page: Page, window: Size, url = '/b/general', ready = '.kb-hud-hand'): Promise<void> {
  await page.setViewportSize(window);
  await page.goto(url);
  await expect(page.locator(ready).first()).toBeVisible();
  await settle(page);
}

async function insets(page: Page, px: { readonly left?: number; readonly right?: number; readonly bottom?: number }): Promise<void> {
  await page.evaluate((all) => {
    for (const [side, n] of Object.entries(all)) document.documentElement.style.setProperty(`--kb-safe-${side}`, `${n}px`);
    dispatchEvent(new Event('resize'));
  }, px);
  await settle(page);
}

/** The HUD's visible controls, by their boxes with their own transforms off, that leave [from, to] across. */
const outside = (page: Page, from: number, to: number) => page.evaluate(([min, max, selector]) => {
  const all = [...document.querySelectorAll<HTMLElement>(`.kb-hud :is(${selector as string})`)].filter((e) => e.checkVisibility({ visibilityProperty: true }) && e.getBoundingClientRect().width > 1);
  if (all.length === 0) return ['no control'];
  return all.filter((e) => {
    const was = e.style.transform;
    e.style.transform = 'none';
    const r = e.getBoundingClientRect();
    e.style.transform = was;
    return r.left < (min as number) - 1 || r.right > (max as number) + 1;
  }).map((e) => e.getAttribute('class') ?? e.tagName);
}, [from, to, CONTROLS] as const);

async function expectWideRail(page: Page): Promise<void> {
  await expectRail(page);
  await expect.poll(async () => Math.abs((await box(page, '.kb-hud')).width - 167), { message: 'the rail is 167 wide' }).toBeLessThanOrEqual(1);
}

test('the page asks for the whole screen, notch and corners included', async ({ page }) => {
  await open(page, A);
  const content = await page.locator('meta[name="viewport"]').getAttribute('content');
  expect(content).toMatch(/viewport-fit\s*=\s*cover/u);
});

test('at A with 47 at each side, the rail takes the left inset and the page ends clear of the right one', async ({ page }) => {
  await open(page, A);
  await insets(page, { left: 47, right: 47 });
  await expectWideRail(page);
  expect(await outside(page, 47, A.width), 'controls under the left inset').toEqual([]);
  await expect.poll(() => page.evaluate(() => {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;visibility:hidden;width:var(--kb-hud-side)';
    document.body.appendChild(probe);
    const width = probe.getBoundingClientRect().width;
    probe.remove();
    return Math.round(width);
  })).toBe(167);
  await expect.poll(async () => (await box(page, '.kb-page')).right).toBeLessThanOrEqual(798);
});

test('at A with 47 at each side, the Lens ends 8 left of the right inset', async ({ page }) => {
  await open(page, A, LENS, '.kb-float');
  await insets(page, { left: 47, right: 47 });
  await expectWideRail(page);
  await expect.poll(async () => Math.abs((await box(page, '.kb-float')).right - (797 - 8)), { message: 'the Lens ends at 789' }).toBeLessThanOrEqual(1);
});

test('upright with 34 at the foot, the HUD reaches the window\'s foot and Hand stands above the inset', async ({ page }) => {
  await open(page, UPRIGHT);
  await insets(page, { bottom: 34 });
  await expect.poll(async () => (await box(page, '.kb-hud-hand')).bottom, { message: 'Hand\'s foot' }).toBeLessThanOrEqual(811);
  expect(Math.abs((await box(page, '.kb-hud')).bottom - UPRIGHT.height)).toBeLessThanOrEqual(1);
});

test('at 1024 by 768 with 47 at each side, the HUD\'s controls and the page stay between the insets', async ({ page }) => {
  await open(page, { width: 1024, height: 768 });
  await insets(page, { left: 47, right: 47 });
  await expect.poll(() => outside(page, 47, 977), { message: 'controls under an inset' }).toEqual([]);
  const r = await box(page, '.kb-page');
  expect(r.left).toBeGreaterThanOrEqual(46);
  expect(r.right).toBeLessThanOrEqual(978);
});

test('at A with 47 at each side, the alerts page keeps Back and its heading clear, under a bar that spans the window', async ({ page }) => {
  await open(page, A, '/alerts', '.kb-glass-menu-back');
  await insets(page, { left: 47, right: 47 });
  await expect.poll(async () => (await box(page, '.kb-glass-menu-back')).left, { message: 'Back' }).toBeGreaterThanOrEqual(46);
  expect((await box(page, 'h1')).left, 'the heading').toBeGreaterThanOrEqual(46);
  const bar = await box(page, '.kb-glass-menu');
  expect(Math.abs(bar.left)).toBeLessThanOrEqual(1);
  expect(Math.abs(bar.right - A.width)).toBeLessThanOrEqual(1);
});

for (const window of [UPRIGHT, { width: 1280, height: 800 }]) {
  test(`[holds] with no inset the HUD at ${window.width} by ${window.height} spans the window and ends at its foot`, async ({ page }) => {
    await open(page, window);
    const hud = await box(page, '.kb-hud');
    expect(Math.abs(hud.left)).toBeLessThanOrEqual(1);
    expect(Math.abs(hud.width - window.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(hud.bottom - window.height)).toBeLessThanOrEqual(1);
  });
}
