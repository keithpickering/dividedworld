/**
 * Acceptance: the page's narrow layout follows its room (docs/plans/2026-12-30-landscape-phone-plan.md, Task 3). A is 844 by 390
 * and B 667 by 375. Held: the root's `data-kb-room`, and whether post 42's postbit stands beside its words or above them.
 */
import { expect, test, type Page } from '@playwright/test';

test.use({ reducedMotion: 'reduce', bypassCSP: true });

const A = { width: 844, height: 390 };
const B = { width: 667, height: 375 };
const UPRIGHT = { width: 390, height: 844 };
const THREAD = '/?fixture=boards&moment=03-react';

async function open(page: Page, window: { width: number; height: number }, size = 100): Promise<void> {
  await page.setViewportSize(window);
  await page.goto(THREAD);
  await expect(page.locator('#post-42 .kb-postbit')).toBeVisible();
  await page.evaluate(async (s) => {
    document.documentElement.setAttribute('data-kb-text-size', String(s));
    await document.fonts.ready;
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  }, size);
}

const mark = (page: Page) => page.locator(':root');

/** 'above' where the postbit ends before the words start, 'beside' where the words start before it ends. */
const postbit = (page: Page) => page.evaluate(() => {
  const bit = document.querySelector('#post-42 .kb-postbit')!.getBoundingClientRect();
  const words = document.querySelector('#post-42 [data-kb-content-area]')!.getBoundingClientRect();
  return bit.bottom <= words.top + 1 ? 'above' : 'beside';
});

for (const [width, height, room] of [[1280, 800, 'wide'], [641, 900, 'wide'], [640, 900, 'narrow'], [390, 844, 'narrow']] as const) {
  test(`${width} by ${height}: the root's room is ${room}`, async ({ page }) => {
    await open(page, { width, height });
    await expect(mark(page)).toHaveAttribute('data-kb-room', room);
  });
}

for (const [name, window, size, room] of [['A', A, 100, 'wide'], ['B', B, 100, 'narrow'], ['A', A, 200, 'narrow']] as const) {
  test(`at ${name}, ${size}% text, beside the side HUD the room is ${room}`, async ({ page }) => {
    await open(page, window, size);
    await expect(mark(page)).toHaveAttribute('data-kb-hud', 'side');
    await expect(mark(page)).toHaveAttribute('data-kb-room', room);
  });
}

test('turning upright and back keeps the room\'s mark current', async ({ page }) => {
  await open(page, A);
  await expect(mark(page)).toHaveAttribute('data-kb-room', 'wide');
  await page.setViewportSize(UPRIGHT);
  await expect(mark(page)).toHaveAttribute('data-kb-room', 'narrow');
  await page.setViewportSize(A);
  await expect(mark(page)).toHaveAttribute('data-kb-room', 'wide');
});

for (const [name, window, size] of [['B', B, 100], ['A', A, 200]] as const) {
  test(`at ${name}, ${size}% text, the postbit stands above the words`, async ({ page }) => {
    await open(page, window, size);
    await expect.poll(() => postbit(page)).toBe('above');
  });
}

test('[holds] at A, 100% text, the postbit stands beside the words', async ({ page }) => {
  await open(page, A);
  expect(await postbit(page)).toBe('beside');
});

test('[holds] at 1280 by 800 the postbit stands beside, and upright above', async ({ page }) => {
  await open(page, { width: 1280, height: 800 });
  expect(await postbit(page)).toBe('beside');
  await page.setViewportSize(UPRIGHT);
  await expect.poll(() => postbit(page)).toBe('above');
});
