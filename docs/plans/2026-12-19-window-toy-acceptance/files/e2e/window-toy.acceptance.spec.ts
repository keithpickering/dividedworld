import { expect, test, type Page } from '@playwright/test';

/**
 * Minimize, Close, the desktop, the icon and the item (docs/plans/2026-12-19-window-toy-plan.md, Task 3), read on the demo world, signed in, at
 * 1280 by 800 unless a case says otherwise. Public: `data-kb-window` on the root, `button.kb-taskbar-item`, `button.kb-desktop-icon`
 * (`data-kb-selected`), `.kb-window-status`, and while away the page, the bar and the toolbar hidden with the HUD and `.kb-desktop` still there.
 */
test.use({ viewport: { width: 1280, height: 800 } });
test.setTimeout(90_000);

const T = { timeout: 5_000 };
const bar = (page: Page) => page.locator('.kb-titlebar').first();
const caption = (page: Page, name: string) => bar(page).getByRole('group', { name: 'Window' }).getByRole('button', { name });
const item = (page: Page) => page.locator('button.kb-taskbar-item');
const icon = (page: Page) => page.locator('button.kb-desktop-icon');
const status = (page: Page) => page.locator('.kb-window-status');
const root = (page: Page) => page.locator('html');
const path = (page: Page) => new URL(page.url()).pathname;

/** From the board to the long thread, and the page there. */
async function openThread(page: Page): Promise<void> {
  await page.goto('/b/general');
  const board = page.url();
  await page.getByRole('link', { name: 'The long one' }).first().click({ timeout: 20_000 });
  await page.waitForURL((u) => u.toString() !== board, { timeout: 20_000 });
  await expect(page.locator('main.kb-page')).toBeVisible();
}

async function expectAway(page: Page): Promise<void> {
  await expect(page.locator('main.kb-page')).toBeHidden(T);
  await expect(bar(page)).toBeHidden(T);
  await expect(page.locator('.kb-tb')).toBeHidden(T);
  await expect(page.locator('.kb-hud')).toBeVisible(T);
  await expect(page.locator('.kb-desktop')).toBeAttached(T);
}

test('Minimize: the window goes to an item, the HUD and the desktop stay', async ({ page }) => {
  await openThread(page);
  const where = page.url();
  await page.evaluate(() => window.scrollTo(0, 600));
  /* On a bar whose Minimize is disabled the press would only wait: the case fails here, by what it is about. */
  await expect(caption(page, 'Minimize')).toBeEnabled(T);
  await caption(page, 'Minimize').click();
  await expect(root(page)).toHaveAttribute('data-kb-window', 'minimized', T);
  await expectAway(page);
  await expect(item(page)).toBeVisible(T);
  await expect(item(page)).toHaveAccessibleName(await page.title(), T);
  await expect(item(page)).toBeFocused(T);
  await expect(status(page)).toHaveText('Window minimized.', T);
  expect(page.url()).toBe(where);
});

test('The item restores: the same page, the same scroll, focus back on Minimize', async ({ page }) => {
  await openThread(page);
  const where = page.url();
  await page.evaluate(() => window.scrollTo(0, 600));
  /* On a bar whose Minimize is disabled the press would only wait: the case fails here, by what it is about. */
  await expect(caption(page, 'Minimize')).toBeEnabled(T);
  await caption(page, 'Minimize').click();
  await expect(root(page)).toHaveAttribute('data-kb-window', 'minimized', T);
  await item(page).click(T);
  await expect(root(page)).not.toHaveAttribute('data-kb-window', /.*/, T);
  await expect(page.locator('main.kb-page')).toBeVisible(T);
  await expect.poll(() => page.evaluate(() => window.scrollY), T).toBeGreaterThanOrEqual(598);
  expect(await page.evaluate(() => window.scrollY)).toBeLessThanOrEqual(602);
  expect(page.url()).toBe(where);
  await expect(caption(page, 'Minimize')).toBeFocused(T);
  await expect(item(page)).toHaveCount(0, T);
  await expect(icon(page)).toHaveCount(0, T);
  await expect(status(page)).toHaveText('', T);
});

test('The icon, by mouse: one click selects it, a double click opens the window', async ({ page }) => {
  await openThread(page);
  const where = page.url();
  /* On a bar whose Minimize is disabled the press would only wait: the case fails here, by what it is about. */
  await expect(caption(page, 'Minimize')).toBeEnabled(T);
  await caption(page, 'Minimize').click();
  await expect(root(page)).toHaveAttribute('data-kb-window', 'minimized', T);
  await expect(icon(page)).toBeVisible(T);
  await expect(icon(page)).toHaveAccessibleName('Divided World', T);
  await icon(page).click(T);
  await expect(root(page)).toHaveAttribute('data-kb-window', 'minimized', T);
  await expect(icon(page)).toHaveAttribute('data-kb-selected', /.*/, T);
  await icon(page).dblclick(T);
  await expect(root(page)).not.toHaveAttribute('data-kb-window', /.*/, T);
  await expect(page.locator('main.kb-page')).toBeVisible(T);
  expect(page.url()).toBe(where);
});

test('The icon, by keyboard: Enter on it opens the window', async ({ page }) => {
  await openThread(page);
  /* On a bar whose Minimize is disabled the press would only wait: the case fails here, by what it is about. */
  await expect(caption(page, 'Minimize')).toBeEnabled(T);
  await caption(page, 'Minimize').click();
  await expect(root(page)).toHaveAttribute('data-kb-window', 'minimized', T);
  await icon(page).focus(T);
  await page.keyboard.press('Enter');
  await expect(root(page)).not.toHaveAttribute('data-kb-window', /.*/, T);
  await expect(page.locator('main.kb-page')).toBeVisible(T);
});

test('Close: the window goes to the Index and away, the icon takes focus, a double click brings it back', async ({ page }) => {
  await openThread(page);
  await caption(page, 'Close').click();
  await expect(root(page)).toHaveAttribute('data-kb-window', 'closed', T);
  expect(path(page)).toBe('/');
  await expect(item(page)).toHaveCount(0, T);
  await expect(icon(page)).toBeVisible(T);
  await expect(icon(page)).toBeFocused(T);
  await expect(status(page)).toHaveText('Window closed.', T);
  await expect(page.locator('main.kb-page')).toBeHidden(T);
  await icon(page).dblclick(T);
  await expect(root(page)).not.toHaveAttribute('data-kb-window', /.*/, T);
  expect(path(page)).toBe('/');
  await expect(page.locator('main.kb-page')).toBeVisible(T);
});

test.describe('a phone', () => {
  test.use({ viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true });

  test('tapping Minimize shows the item and the icon, one tap on the icon opens the window', async ({ page }) => {
    await openThread(page);
    /* On a bar whose Minimize is disabled the press would only wait: the case fails here, by what it is about. */
    await expect(caption(page, 'Minimize')).toBeEnabled(T);
    await caption(page, 'Minimize').tap();
    await expect(root(page)).toHaveAttribute('data-kb-window', 'minimized', T);
    await expect(page.locator('.kb-desktop')).toBeAttached(T);
    await expect(item(page)).toBeVisible(T);
    await expect(icon(page)).toBeVisible(T);
    await icon(page).tap(T);
    await expect(root(page)).not.toHaveAttribute('data-kb-window', /.*/, T);
    await expect(page.locator('main.kb-page')).toBeVisible(T);
  });
});

test('Not kept: a reload while minimized opens the window', async ({ page }) => {
  await openThread(page);
  /* On a bar whose Minimize is disabled the press would only wait: the case fails here, by what it is about. */
  await expect(caption(page, 'Minimize')).toBeEnabled(T);
  await caption(page, 'Minimize').click();
  await expect(root(page)).toHaveAttribute('data-kb-window', 'minimized', T);
  await page.reload();
  await expect(page.locator('main.kb-page')).toBeVisible({ timeout: 20_000 });
  await expect(root(page)).not.toHaveAttribute('data-kb-window', /.*/);
});

test.describe('a wide screen', () => {
  test.use({ viewport: { width: 1600, height: 900 } });

  test('Under the window: the icon stands at the window\'s left edge, 160px in', async ({ page }) => {
    await openThread(page);
    /* On a bar whose Minimize is disabled the press would only wait: the case fails here, by what it is about. */
    await expect(caption(page, 'Minimize')).toBeEnabled(T);
    await caption(page, 'Minimize').click();
    await expect(root(page)).toHaveAttribute('data-kb-window', 'minimized', T);
    await expect(icon(page)).toBeVisible(T);
    const left = (await icon(page).boundingBox())!.x;
    expect(left).toBeGreaterThanOrEqual(160);
    expect(left).toBeLessThanOrEqual(200);
  });
});
