import { expect, test, type Page } from '@playwright/test';

/**
 * Fan Site's banner toy in a browser (docs/plans/2026-12-07-fan-site-banner-plan.md, Task 5). Fan Site is picked in Settings' theme picker
 * (the story `Boards/19 Theme picker`, which applies a theme as Settings does), which gives the address of the theme's own built stylesheet;
 * the index (board 01, the frame with its banner) is then opened with that stylesheet and the theme marked on the root, as the app applies a
 * theme. The page's seed is pinned, so the level is the same each run.
 */
const PICKER = '/?fixture=boards&story=boards-19-theme-picker--picker';
const INDEX = '/?fixture=boards&story=boards-01-index--index&seed=toy-1';

async function fanSite(page: Page, size: { width: number; height: number }): Promise<void> {
  await page.setViewportSize(size);
  await page.goto(PICKER);
  await page.getByRole('radio', { name: /Fan Site/u }).check();
  const href = await page.waitForFunction(() => [...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')].find((l) => /fan-site/u.test(l.href))?.href).then((h) => h.jsonValue() as Promise<string>);
  await page.goto(INDEX);
  await expect(page.locator('.kb-banner')).toBeVisible();
  await page.evaluate((h) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = h;
    document.head.append(link);
    document.documentElement.setAttribute('data-kb-theme', 'fan-site');
  }, href);
}
const mushroom = (page: Page) => page.getByRole('button', { name: 'Mushroom' });
const box = async (page: Page) => (await mushroom(page).boundingBox())!;

for (const [name, size] of [['desk', { width: 1440, height: 900 }], ['phone', { width: 390, height: 844 }]] as const) {
  test.describe(name, () => {
    test.use({ reducedMotion: 'no-preference' });

    test('the toy draws the level and the mushroom, and the banner draws the scene the theme leaves under it', async ({ page }) => {
      await fanSite(page, size);
      await expect(page.locator('.kb-banner')).toHaveAttribute('data-kb-toy', '');
      await expect(mushroom(page)).toBeVisible();
      await expect(page.locator('.kb-toy-level')).toBeVisible();
      const scene = await page.locator('.kb-banner').evaluate((b) => getComputedStyle(b).getPropertyValue('--kb-banner-scene-now').trim());
      expect(scene).toBe('none');
    });

    test('a press sets it walking: within three seconds it has moved two tiles', async ({ page }) => {
      await fanSite(page, size);
      const before = await box(page);
      await mushroom(page).click();
      await expect.poll(async () => Math.abs((await box(page)).x - before.x), { timeout: 3000 }).toBeGreaterThan(32);
    });

    test('Enter on the focused mushroom sets it walking, so a keyboard finds it too', async ({ page }) => {
      await fanSite(page, size);
      await mushroom(page).focus();
      await expect(mushroom(page)).toBeFocused();
      const before = await box(page);
      await page.keyboard.press('Enter');
      await expect.poll(async () => Math.abs((await box(page)).x - before.x), { timeout: 3000 }).toBeGreaterThan(32);
    });
  });
}

test.describe('in the air', () => {
  test.use({ reducedMotion: 'no-preference' });
  test('the mushroom takes no press while it is off the ground, so it never catches one meant for what it passes over', async ({ page }) => {
    await fanSite(page, { width: 1440, height: 900 });
    await mushroom(page).click();
    /* Past the floating blocks by the start, so the jump rises clear. */
    await page.waitForTimeout(2000);
    await mushroom(page).click({ force: true });
    const samples: { up: number; events: string }[] = [];
    const rest = (await box(page)).y;
    for (let i = 0; i < 40; i++) {
      const b = await box(page);
      samples.push({ up: rest - b.y, events: await mushroom(page).evaluate((m) => getComputedStyle(m).pointerEvents) });
      await page.waitForTimeout(15);
    }
    const aloft = samples.filter((s) => s.up > 16);
    expect(aloft.length, 'it rose').toBeGreaterThan(0);
    for (const s of aloft) expect(s.events).toBe('none');
  });
});

test.describe('with motion reduced', () => {
  test.use({ reducedMotion: 'reduce' });
  test('no toy is mounted, and the theme\'s still scene is drawn', async ({ page }) => {
    await fanSite(page, { width: 1440, height: 900 });
    await page.waitForTimeout(500);
    await expect(mushroom(page)).toHaveCount(0);
    await expect(page.locator('.kb-banner')).not.toHaveAttribute('data-kb-toy', '');
    const scene = await page.locator('.kb-banner').evaluate((b) => getComputedStyle(b).getPropertyValue('--kb-banner-scene-now').trim());
    expect(scene).toMatch(/^url\("data:image\/svg\+xml,/u);
  });
});
