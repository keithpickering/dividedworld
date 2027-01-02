/**
 * Acceptance: the Lens beside the page (docs/plans/2026-12-30-landscape-phone-plan.md, Task 4). A is 844 by 390 and B 667 by 375.
 * The Lens story opens with the Lens (`.kb-float`) on post 41; the thread's post 42 has Report. Lengths hold within 1px.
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
const THREAD = '/?fixture=boards&moment=03-react';

async function open(page: Page, window: Size, size = 100, url = LENS, ready = '.kb-float'): Promise<void> {
  await page.setViewportSize(window);
  await page.goto(url);
  await expect(page.locator(ready).first()).toBeVisible();
  await textSize(page, size);
}

const wholeBox = async (page: Page) => {
  const r = await box(page, '.kb-float');
  return [r.left, r.top, r.width, r.height].map(Math.round);
};

async function expectBox(page: Page, left: number, top: number, width: number, height: number): Promise<void> {
  await expect.poll(async () => {
    const got = await wholeBox(page);
    return [left, top, width, height].every((want, i) => Math.abs(got[i]! - want) <= 1) ? 'as said' : got.join(', ');
  }, { message: `the Lens's box is ${left}, ${top}, ${width} by ${height}` }).toBe('as said');
}

for (const [name, window, size, want] of [['A', A, 100, [496, 8, 340, 374]], ['B', B, 100, [379, 8, 280, 359]], ['A', A, 200, [184, 8, 652, 374]]] as const) {
  test(`at ${name}, ${size}% text, the Lens stands at ${want.join(', ')}`, async ({ page }) => {
    await open(page, window, size);
    await expectRail(page);
    await expectBox(page, want[0], want[1], want[2], want[3]);
  });
}

test('at A the page and the bars end at the Lens, nothing scrolls sideways and the mark is in view', async ({ page }) => {
  await open(page, A);
  await expectRail(page);
  await expectBox(page, 496, 8, 340, 374);
  const edge = (await box(page, '.kb-float')).left;
  for (const selector of ['.kb-page', '.kb-titlebar', '.kb-tb']) {
    await expect.poll(async () => (await box(page, selector)).right, { message: selector }).toBeLessThanOrEqual(edge + 1);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await expect.poll(async () => {
    const r = await box(page, '#post-41 .kb-mark[aria-expanded="true"]');
    return r.left >= -1 && r.top >= -1 && r.right <= A.width + 1 && r.bottom <= A.height + 1;
  }, { message: 'the mark that opened it is whole in the window' }).toBe(true);
});

test('at A the room is narrow while the Lens stands beside the page, and wide once it closes', async ({ page }) => {
  await open(page, A);
  await expect(page.locator(':root')).toHaveAttribute('data-kb-room', 'narrow');
  await page.locator('.kb-float').getByRole('button', { name: 'Close', exact: true }).press('Enter');
  await expect(page.locator('.kb-float')).toHaveCount(0);
  await expect(page.locator(':root')).toHaveAttribute('data-kb-room', 'wide');
});

test('at A, 200% text, Tab stays out of the frame and reaches the HUD while the Lens is open; closing gives the frame back', async ({ page }) => {
  test.setTimeout(90_000);
  await open(page, A, 200);
  await expectRail(page);
  await page.locator('.kb-float [role="dialog"]').focus();
  const seen = { hud: false, frame: [] as string[] };
  for (let i = 0; i < 150; i += 1) {
    await page.keyboard.press('Tab');
    const at = await page.evaluate(() => {
      const e = document.activeElement!;
      if (e.closest('.kb-hud')) return 'hud';
      /* What the HUD keeps beside itself in the frame is not the page. */
      if (e.closest('.kb-hand-drawer, .kb-hand-peek, .kb-toasts, .kb-toasts-live, .kb-window-status, .kb-float')) return '';
      return e.closest('.kb-frame') ? `frame: ${e.tagName} ${e.getAttribute('class') ?? ''}` : '';
    });
    if (at === 'hud') seen.hud = true;
    else if (at !== '') { seen.frame.push(at); break; }
  }
  expect(seen.frame, 'focus moved into the frame').toEqual([]);
  expect(seen.hud, 'Tab reaches the HUD').toBe(true);
  await page.locator('.kb-float').getByRole('button', { name: 'Close', exact: true }).press('Enter');
  await expect(page.locator('.kb-float')).toHaveCount(0);
  const link = page.locator('.kb-page a[href]').first();
  await link.focus();
  await expect(link).toBeFocused();
});

test('[holds] at A, Esc and Close each close the Lens and give focus back to the mark that was pressed', async ({ page }) => {
  await open(page, A);
  const float = page.locator('.kb-float');
  await float.getByRole('button', { name: 'Close', exact: true }).press('Enter');
  await expect(float).toHaveCount(0);
  const mark = page.locator('#post-41 .kb-mark[data-kb-card="whoops"]');
  await mark.press('Enter');
  await expect(float).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(float).toHaveCount(0);
  await expect(mark).toBeFocused();
  await mark.press('Enter');
  await expect(float).toBeVisible();
  await float.getByRole('button', { name: 'Close', exact: true }).press('Enter');
  await expect(float).toHaveCount(0);
  await expect(mark).toBeFocused();
});

test('at A, Report opens in the Lens at the same box, and a turn there and back keeps its words and its box', async ({ page }) => {
  await open(page, A, 100, THREAD, '#post-42');
  await expectRail(page);
  await page.locator('#post-42').getByRole('button', { name: 'Report', exact: true }).press('Enter');
  const words = page.locator('.kb-float textarea');
  await expect(words).toBeVisible();
  await expectBox(page, 496, 8, 340, 374);
  await words.fill('words held across a turn');
  await page.setViewportSize(UPRIGHT);
  await expect(page.locator(':root')).not.toHaveAttribute('data-kb-hud', /.*/u);
  await expect(words).toHaveValue('words held across a turn');
  await page.setViewportSize(A);
  await expectRail(page);
  await expect(words).toHaveValue('words held across a turn');
  await expectBox(page, 496, 8, 340, 374);
});

test('with the visual viewport 200 tall at A, the Lens ends at 192', async ({ page }) => {
  await page.addInitScript(() => {
    const view = Object.assign(new EventTarget(), { width: 844, height: 200, offsetTop: 0, offsetLeft: 0, pageTop: 0, pageLeft: 0, scale: 1 });
    Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => view });
  });
  await open(page, A);
  await expectRail(page);
  await page.evaluate(() => visualViewport!.dispatchEvent(new Event('resize')));
  await expect.poll(async () => Math.abs((await box(page, '.kb-float')).bottom - 192), { message: 'the Lens\'s foot is at 192' }).toBeLessThanOrEqual(1);
});

test('[holds] upright the Lens is a sheet on the HUD', async ({ page }) => {
  await open(page, UPRIGHT);
  await expect(page.locator(':root')).toHaveAttribute('data-kb-float', 'sheet');
  await expect.poll(async () => {
    const [r, hud] = [await box(page, '.kb-float'), await box(page, '.kb-hud')];
    return Math.abs(r.left) <= 1 && Math.abs(r.width - UPRIGHT.width) <= 1 && Math.abs(r.bottom - hud.top) <= 1;
  }).toBe(true);
});

test('[holds] at 1280 by 800 the Lens is a dock at the right', async ({ page }) => {
  await open(page, { width: 1280, height: 800 });
  await expect(page.locator(':root')).toHaveAttribute('data-kb-float', 'dock');
  await expect.poll(async () => {
    const [r, hud, bar] = [await box(page, '.kb-float'), await box(page, '.kb-hud'), await box(page, '.kb-tb')];
    return Math.abs(r.right - (1280 - 16)) <= 1 && r.left > 640 && Math.abs(r.top - (bar.bottom + 16)) <= 1 && Math.abs(r.bottom - (hud.top - 16)) <= 1;
  }).toBe(true);
});
