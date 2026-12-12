/**
 * Acceptance: the hand's sheet meets the shoulders (docs/plans/2026-12-12-phone-hud-tab-plan.md, Task 3). Written
 * from the plan's Spec before the code; laid in unchanged by the build.
 *
 * CAP_PHONE at 390 by 844 with reduced motion; the Hand button is pressed and `.kb-hand-drawer` is waited for until
 * visible. `sheet` is the drawer's box and `hud` is measured while it is open. "Inside X" is document.elementFromPoint
 * with closest(X); the tolerance is 1px unless given.
 */
import { expect, test, type Page } from '@playwright/test';

test.use({ reducedMotion: 'reduce', bypassCSP: true });

const CAP_PHONE = '/?fixture=boards&story=boards-00-hud-past-the-cap--past-the-cap-phone';

async function openHand(page: Page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(CAP_PHONE);
  await expect(page.locator('.kb-hud')).toBeVisible();
  await page.locator('.kb-hud-hand').click();
  await expect(page.locator('.kb-hand-drawer')).toBeVisible();
}

async function boxes(page: Page) {
  return page.evaluate(() => {
    const top = (s: string) => document.querySelector(s)?.getBoundingClientRect() ?? null;
    return { hudTop: top('.kb-hud')!.top, sheetTop: top('.kb-hand-drawer')!.top, sheetBottom: top('.kb-hand-drawer')!.bottom, vendingBottom: top('.kb-hand-vending')?.bottom ?? null };
  });
}

function inside(page: Page, x: number, y: number, selector: string) {
  return page.evaluate(([px, py, sel]) => { const e = document.elementFromPoint(px as number, py as number); return !!e && e.closest(sel as string) !== null; }, [x, y, selector]);
}

test('the sheet\'s bottom is the HUD\'s top plus 24', async ({ page }) => {
  await openHand(page);
  const b = await boxes(page);
  expect(Math.abs(b.sheetBottom - (b.hudTop + 24))).toBeLessThanOrEqual(1);
});

test('the points over the tab\'s flanks are inside the sheet', async ({ page }) => {
  await openHand(page);
  const b = await boxes(page);
  expect(await inside(page, 4, b.hudTop + 8, '.kb-hand-drawer'), 'the left flank').toBe(true);
  expect(await inside(page, 386, b.hudTop + 8, '.kb-hand-drawer'), 'the right flank').toBe(true);
});

test('[holds] the point over the tab\'s middle is inside the HUD and not inside the sheet', async ({ page }) => {
  await openHand(page);
  const b = await boxes(page);
  expect(await inside(page, 195, b.hudTop + 8, '.kb-hud'), 'inside the HUD').toBe(true);
  expect(await inside(page, 195, b.hudTop + 8, '.kb-hand-drawer'), 'not inside the sheet').toBe(false);
});

test('the Vending Machine button ends 16px above the HUD\'s top', async ({ page }) => {
  await openHand(page);
  const b = await boxes(page);
  expect(b.vendingBottom, 'the Vending Machine button is drawn').not.toBeNull();
  expect(b.vendingBottom as number, 'its bottom is at or above the HUD top less 16').toBeLessThanOrEqual(b.hudTop - 16 + 0.5);
});

test('[holds] the sheet\'s top is at or below 47', async ({ page }) => {
  await openHand(page);
  const b = await boxes(page);
  expect(b.sheetTop).toBeGreaterThanOrEqual(47 - 1);
});

test('[holds] Escape hides the sheet and returns focus to the Hand button', async ({ page }) => {
  await openHand(page);
  await page.keyboard.press('Escape');
  await expect(page.locator('.kb-hand-drawer')).toBeHidden();
  await expect(page.locator('.kb-hud-hand')).toBeFocused();
});
