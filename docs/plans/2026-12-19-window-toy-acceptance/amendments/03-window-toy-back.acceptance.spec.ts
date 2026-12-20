import { expect, test, type Page } from '@playwright/test';

/**
 * The other ways back (docs/plans/2026-12-19-window-toy-plan.md, Task 4), read on the demo world at 1280 by 800: the browser's Back and
 * Forward over a minimized or closed window, and the HUD's Esc. Each case first sees the window away, so none passes by the toy being absent.
 */
test.use({ viewport: { width: 1280, height: 800 } });
test.setTimeout(90_000);

const T = { timeout: 5_000 };
const bar = (page: Page) => page.locator('.kb-titlebar').first();
const caption = (page: Page, name: string) => bar(page).getByRole('group', { name: 'Window' }).getByRole('button', { name });
const root = (page: Page) => page.locator('html');
const path = (page: Page) => new URL(page.url()).pathname;

/** The board, then the thread by its link; returns both addresses. */
async function openThread(page: Page): Promise<{ board: string; thread: string }> {
  await page.goto('/b/general');
  const board = page.url();
  await page.getByRole('link', { name: 'The long one' }).first().click({ timeout: 20_000 });
  await page.waitForURL((u) => u.toString() !== board, { timeout: 20_000 });
  await expect(page.locator('main.kb-page')).toBeVisible();
  return { board, thread: page.url() };
}

const expectOpen = async (page: Page) => {
  await expect(root(page)).not.toHaveAttribute('data-kb-window', /.*/, T);
  await expect(page.locator('main.kb-page')).toBeVisible(T);
};

test('[holds] Back from minimized: the board, with the window open', async ({ page }) => {
  const { board } = await openThread(page);
  /* On a bar whose Minimize is disabled the press would only wait: the case fails here, by what it is about. */
  await expect(caption(page, 'Minimize')).toBeEnabled(T);
  await caption(page, 'Minimize').click();
  await expect(root(page)).toHaveAttribute('data-kb-window', 'minimized', T);
  await page.goBack();
  await expect.poll(() => page.url(), T).toBe(board);
  await expectOpen(page);
});

test('[holds] Back from closed: the thread, with the window open', async ({ page }) => {
  const { thread } = await openThread(page);
  await caption(page, 'Close').click();
  await expect(root(page)).toHaveAttribute('data-kb-window', 'closed', T);
  await page.goBack();
  await expect.poll(() => page.url(), T).toBe(thread);
  await expectOpen(page);
});

test('[holds] Forward again: the entry Close made does not close the window', async ({ page }) => {
  await openThread(page);
  await caption(page, 'Close').click();
  await expect(root(page)).toHaveAttribute('data-kb-window', 'closed', T);
  await page.goBack();
  await expectOpen(page);
  await page.goForward();
  await expect.poll(() => path(page), T).toBe('/');
  await expectOpen(page);
});

test('[holds] The HUD works: Esc with focus on the item opens the glass', async ({ page }) => {
  await openThread(page);
  /* On a bar whose Minimize is disabled the press would only wait: the case fails here, by what it is about. */
  await expect(caption(page, 'Minimize')).toBeEnabled(T);
  await caption(page, 'Minimize').click();
  await expect(root(page)).toHaveAttribute('data-kb-window', 'minimized', T);
  await page.locator('button.kb-taskbar-item').focus(T);
  await page.keyboard.press('Escape');
  await expect.poll(() => path(page), T).toMatch(/^\/characters/u);
});

test('And back from the glass: the thread, with the window open', async ({ page }) => {
  const { thread } = await openThread(page);
  /* On a bar whose Minimize is disabled the press would only wait: the case fails here, by what it is about. */
  await expect(caption(page, 'Minimize')).toBeEnabled(T);
  await caption(page, 'Minimize').click();
  await expect(root(page)).toHaveAttribute('data-kb-window', 'minimized', T);
  await page.locator('button.kb-taskbar-item').focus(T);
  await page.keyboard.press('Escape');
  await expect.poll(() => path(page), T).toMatch(/^\/characters/u);
  await page.goBack();
  await expect.poll(() => page.url(), T).toBe(thread);
  await expectOpen(page);
});
