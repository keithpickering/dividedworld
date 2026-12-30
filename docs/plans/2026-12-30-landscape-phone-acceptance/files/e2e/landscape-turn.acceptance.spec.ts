/**
 * Acceptance: turning the phone keeps the reader's place (docs/plans/2026-12-30-landscape-phone-plan.md, Task 9). A is 844 by 390
 * and upright 390 by 844, on the thread.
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
const THREAD = '/?fixture=boards&moment=03-react';

async function open(page: Page, window: Size): Promise<void> {
  await page.setViewportSize(window);
  await page.goto(THREAD);
  await expect(page.locator('#post-42')).toBeVisible();
  await settle(page);
}

const top = async (page: Page) => (await box(page, '#post-42')).top;

/** Scrolls until post 42's top is 60 below the window's. */
async function place(page: Page): Promise<void> {
  await page.evaluate(() => window.scrollBy(0, document.querySelector('#post-42')!.getBoundingClientRect().top - 60));
  await settle(page);
  expect(Math.abs(await top(page) - 60)).toBeLessThanOrEqual(1);
}

async function turn(page: Page, to: Size): Promise<void> {
  await page.setViewportSize(to);
  await settle(page);
}

const expectHeld = (page: Page, when: string) => expect.poll(async () => {
  const at = await top(page);
  return at >= 36 && at <= 84 ? 'held' : `post 42's top is at ${at}`;
}, { message: when }).toBe('held');

for (const [name, from, to] of [['A to upright and back', A, UPRIGHT], ['upright to A and back', UPRIGHT, A]] as const) {
  test(`turning from ${name} keeps post 42 where it was`, async ({ page }) => {
    await open(page, from);
    await place(page);
    await turn(page, to);
    await expectHeld(page, 'after the turn');
    await turn(page, from);
    await expectHeld(page, 'after turning back');
  });
}

for (const motion of ['reduce', 'no-preference'] as const) {
  test(`with motion ${motion}, the page is at its place 200ms after the turn and does not move again`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: motion });
    await open(page, A);
    await place(page);
    await page.setViewportSize(UPRIGHT);
    await page.waitForTimeout(200);
    const first = await top(page);
    await page.waitForTimeout(800);
    expect(Math.abs(await top(page) - first), 'it moved again').toBeLessThanOrEqual(1);
    expect(first).toBeGreaterThanOrEqual(36);
    expect(first).toBeLessThanOrEqual(84);
  });
}

test('[holds] a text box typed in at A keeps focus and its words, in view above the HUD, after turning upright', async ({ page }) => {
  await open(page, A);
  const words = page.getByRole('textbox', { name: 'Your reply' });
  await words.fill('held through the turn');
  await words.focus();
  await words.evaluate((e) => e.scrollIntoView({ block: 'center' }));
  await turn(page, UPRIGHT);
  await expect(words).toBeFocused();
  await expect(words).toHaveValue('held through the turn');
  await expect.poll(async () => {
    const [r, hud] = [(await words.boundingBox())!, await box(page, '.kb-hud')];
    return r.y >= -1 && r.y + r.height <= hud.top + 1;
  }).toBe(true);
});

test('[holds] the open hand stays open through a turn upright and back', async ({ page }) => {
  await open(page, A);
  await page.locator('.kb-hud-hand').press('Enter');
  const drawer = page.locator('.kb-hand-drawer');
  await expect(drawer).toBeVisible();
  await turn(page, UPRIGHT);
  await expect(drawer).toBeVisible();
  await turn(page, A);
  await expect(drawer).toBeVisible();
});
