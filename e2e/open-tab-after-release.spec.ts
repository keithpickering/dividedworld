import { expect, test, type Page } from '@playwright/test';

/**
 * A tab left open across a release (issue #2760), in one build: the screens' code files are gone (404) until the browser loads a document again,
 * and the site's page, asked for by the app, starts from another script. So the first document is the old page and the next is the new release.
 */
const SCREEN = /\/assets\/(Characters|Guide|Jobs)-[^/]*\.js$/;
const GONE = 'Something went wrong while loading this screen.';

async function release(page: Page, { mended = true } = {}) {
  const seen = { documents: 0, missing: 0, asked: 0 };
  let over = false;
  page.on('request', (r) => { if (r.isNavigationRequest() && r.frame() === page.mainFrame()) { seen.documents += 1; over = mended; } });
  await page.route(SCREEN, (r) => { if (over) return r.continue(); seen.missing += 1; return r.fulfill({ status: 404, body: '' }); });
  await page.route((url) => url.pathname === '/', async (r) => {
    if (r.request().isNavigationRequest()) return r.continue();
    seen.asked += 1;
    const answer = await r.fetch();
    return r.fulfill({ response: answer, body: (await answer.text()).replace(/\/assets\/index-[^"]*\.js/, '/assets/index-released.js') });
  });
  return seen;
}
const avatar = (page: Page) => page.locator('.kb-hud-avatar');
/** The avatar is a menu button; the screen's link is its first item. */
const link = (page: Page) => page.getByRole('menuitem', { name: 'My characters' });
async function press(page: Page) {
  await avatar(page).click();
  await link(page).click();
}

test('a press on a screen the release took away opens it on a whole new page, and Back goes to the board pressed from', async ({ page }) => {
  await page.goto('/b/general');
  await expect(avatar(page)).toBeVisible();
  const seen = await release(page);
  await press(page);
  await expect(page.locator('.kb-roster-card').first()).toBeVisible();
  expect(new URL(page.url()).pathname).toBe('/characters');
  expect(seen.documents).toBe(1);
  await page.goBack();
  await expect(page.locator('.kb-thread-list')).toBeVisible();
  expect(new URL(page.url()).pathname).toBe('/b/general');
});

test('the glass\'s own Back goes to that board too, after the whole new page', async ({ page }) => {
  await page.goto('/b/general');
  await expect(avatar(page)).toBeVisible();
  await release(page);
  await press(page);
  await expect(page.locator('.kb-roster-card').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.kb-thread-list')).toBeVisible();
  expect(new URL(page.url()).pathname).toBe('/b/general');
});

for (const storage of [true, false]) {
  test(`a file that is still missing on the new page shows the error screen and loads nothing more${storage ? '' : ', with no storage'}`, async ({ page }) => {
    if (!storage) await page.addInitScript(() => { for (const name of ['localStorage', 'sessionStorage']) Object.defineProperty(window, name, { get() { throw new DOMException('refused', 'SecurityError'); } }); });
    await page.goto('/b/general');
    await expect(avatar(page)).toBeVisible();
    const seen = await release(page, { mended: false });
    await press(page);
    await expect(page.getByText(GONE)).toBeVisible();
    await page.waitForTimeout(1000);
    expect(seen.documents).toBe(1);
    expect(seen.asked).toBe(1);
  });
}

test('resting on the link reads the file, finds it gone and leaves the page alone', async ({ page }) => {
  await page.goto('/b/general');
  await expect(avatar(page)).toBeVisible();
  const seen = await release(page);
  await avatar(page).click();
  await link(page).hover();
  await expect.poll(() => seen.missing).toBeGreaterThan(0);
  await page.waitForTimeout(500);
  expect(seen.documents).toBe(0);
  expect(seen.asked).toBe(0);
  await expect(page.locator('.kb-thread-list')).toBeVisible();
});

test('a reply being written is there again after the whole new page', async ({ page }) => {
  await page.goto('/b/general');
  await page.locator('.kb-thread-list a[href^="/t/"]').first().click();
  const box = page.getByRole('textbox', { name: /reply|message/i }).first();
  await box.fill('half a thought');
  const seen = await release(page);
  await press(page);
  await expect(page.locator('.kb-roster-card').first()).toBeVisible();
  expect(seen.documents).toBe(1);
  await page.goBack();
  await expect(box).toHaveValue('half a thought');
});

for (const stay of [true, false]) {
  test(`work only the browser asks about: ${stay ? 'Stay leaves the page, its address and its history as they were' : 'Leave opens the screen'}`, async ({ page }) => {
    await page.goto('/b/general');
    await expect(avatar(page)).toBeVisible();
    await page.evaluate(() => { window.addEventListener('beforeunload', (e) => { e.preventDefault(); }); });
    await release(page);
    const before = await page.evaluate(() => history.length);
    await avatar(page).click();
    const asked = page.waitForEvent('dialog');
    const pressed = link(page).click();
    const dialog = await asked;
    expect(dialog.type()).toBe('beforeunload');
    if (stay) {
      await dialog.dismiss();
      await pressed;
      await expect(avatar(page).locator('.kb-spinner')).toHaveCount(0);
      await expect(page.locator('.kb-thread-list')).toBeVisible();
      expect(new URL(page.url()).pathname).toBe('/b/general');
      expect(await page.evaluate(() => history.length)).toBe(before);
    } else {
      await dialog.accept();
      await pressed;
      await expect(page.locator('.kb-roster-card').first()).toBeVisible();
      expect(new URL(page.url()).pathname).toBe('/characters');
    }
  });
}
