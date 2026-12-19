import { expect, test, type Page } from '@playwright/test';

/**
 * The Lens opens on the tab that was pressed, in view (docs/plans/2026-12-19-lens-marks-plan.md, Task 1; issue #907). A post with six kinds
 * (the story `Boards/01 Marks` > `Six kinds`) has more tabs than its Lens's tab row shows, so the row scrolls; the float's placing effect used to
 * put back only what was scrolled down, so the row's scroll across was cleared and the selected tab stood partly or wholly out of the row.
 * At 1440 by 1000 the third and fourth marks of post 41's strip are pressed. At 390 by 844 the strip shows two marks and "+4": the second mark is pressed, and its last mark, "+4", which opens the first kind it hides.
 */
test.setTimeout(60_000);

const STORY = '/?fixture=boards&story=boards-01-marks--six-kinds';
const PHONE_STORY = '/?fixture=boards&story=boards-01-marks--six-kinds-phone';

/** Presses the nth (from 0) mark of post 41's strip, waits for the Lens, and lets its entrance and placing finish. */
async function openOn(page: Page, url: string, nth: number): Promise<void> {
  await page.goto(url);
  const mark = page.locator('#post-41 .kb-mark').nth(nth);
  await expect(mark).toBeVisible({ timeout: 20_000 });
  await mark.click();
  const lens = page.getByRole('dialog', { name: 'Cards on this post' });
  await expect(lens).toBeVisible({ timeout: 15_000 });
  await expect(lens.locator('.kb-lens-tabs [role="tab"][aria-selected="true"]')).toHaveCount(1);
  /* No finite animation still running (the Lens enters by the feel), then two frames. */
  await page.waitForFunction(() => document.getAnimations().every((a) => a.effect?.getComputedTiming().iterations === Infinity || a.playState !== 'running'), null, { timeout: 15_000 });
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
}

/** How far the selected tab stands outside the tab row: negative to the left, positive to the right, 0 where it lies inside (each within 1px). */
async function overhang(page: Page): Promise<{ left: number; right: number }> {
  return page.evaluate(() => {
    const row = document.querySelector<HTMLElement>('.kb-lens-tabs')!.getBoundingClientRect();
    const tab = document.querySelector<HTMLElement>('.kb-lens-tabs [role="tab"][aria-selected="true"]')!.getBoundingClientRect();
    return { left: Math.max(0, row.left - tab.left), right: Math.max(0, tab.right - row.right) };
  });
}

/** The selected tab lies wholly in the row once the Lens has settled, and still a second later. */
async function expectInRow(page: Page): Promise<void> {
  const first = await overhang(page);
  expect(first.left, 'the selected tab is not left of the row').toBeLessThanOrEqual(1);
  expect(first.right, 'the selected tab is not right of the row').toBeLessThanOrEqual(1);
  await page.waitForTimeout(1000);
  const later = await overhang(page);
  expect(later.left, 'a second later, the selected tab is not left of the row').toBeLessThanOrEqual(1);
  expect(later.right, 'a second later, the selected tab is not right of the row').toBeLessThanOrEqual(1);
}

test.describe('at 1440 by 1000', () => {
  test.use({ viewport: { width: 1440, height: 1000 } });

  test('the third mark opens the Lens with its tab wholly inside the tab row', async ({ page }) => {
    await openOn(page, STORY, 2);
    await expectInRow(page);
  });

  test('the fourth mark opens the Lens with its tab wholly inside the tab row', async ({ page }) => {
    await openOn(page, STORY, 3);
    await expectInRow(page);
  });
});

test.describe('at 390 by 844', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('the second mark opens the Lens with its tab wholly inside the tab row', async ({ page }) => {
    await openOn(page, PHONE_STORY, 1);
    await expectInRow(page);
  });

  test('the last mark, "+4", opens the Lens with its tab wholly inside the tab row', async ({ page }) => {
    await openOn(page, PHONE_STORY, -1);
    await expectInRow(page);
  });
});
