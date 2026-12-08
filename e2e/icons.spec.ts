import { expect, test } from '@playwright/test';

/**
 * The site's icons are served as files, not as the single-page app (docs/plans/2026-11-02-favicon-design.md
 * §3, §5). An instance's ui/public/ is the site's root (web/vite.config.ts), so the build copies
 * favicon.ico and apple-touch-icon.png there. Without them a request for either is answered with
 * index.html, and browsers and other clients ask for /favicon.ico unprompted.
 */
test('/favicon.ico is an ICO, not the page', async ({ request }) => {
  const res = await request.get('/favicon.ico');
  expect(res.status()).toBe(200);
  expect(res.headers()['content-type'] ?? '').not.toContain('text/html');
  const body = await res.body();
  expect([...body.subarray(0, 4)]).toEqual([0x00, 0x00, 0x01, 0x00]);
});

test('/apple-touch-icon.png is a PNG, not the page', async ({ request }) => {
  const res = await request.get('/apple-touch-icon.png');
  expect(res.status()).toBe(200);
  expect(res.headers()['content-type'] ?? '').not.toContain('text/html');
  const body = await res.body();
  expect([...body.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
});

test('the page names both icons', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('link[rel="icon"][href="/favicon.ico"]')).toHaveCount(1);
  await expect(page.locator('link[rel="apple-touch-icon"][href="/apple-touch-icon.png"]')).toHaveCount(1);
});

/**
 * A thread row's folder is two drawings, and the tokens say which shows (docs/plans/2026-12-05-period-themes-plan.md, Task 4): with a theme's six
 * folder tokens set, its art is drawn and the engine's folder is not; under forced colors the engine's folder is drawn and the art is not,
 * whatever the tokens say. Lives here, not in boards.spec.ts, which is the board manifests' runner.
 */
test.describe('a thread row\'s folder slot', () => {
  const ART = `url("data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='24' height='20'><rect width='24' height='20' fill='%23f0f'/></svg>")`;
  const open = async (page: import('@playwright/test').Page) => {
    await page.goto('/?fixture=boards&story=boards-02-board--board');
    await expect(page.locator('.kb-thread-row').first()).toBeVisible();
    await page.evaluate((art) => {
      const root = document.documentElement.style;
      for (const s of ['old', 'new', 'hot', 'new-hot']) root.setProperty(`--kb-folder-${s}`, art);
      root.setProperty('--kb-folder-art', 'inline-block');
      root.setProperty('--kb-folder-own', 'none');
    }, ART);
  };
  const shown = (page: import('@playwright/test').Page) => page.evaluate(() => {
    const flags = document.querySelector('.kb-thread-row .kb-thread-flags')!;
    return { art: getComputedStyle(flags.querySelector('.kb-folder-art')!).display, own: getComputedStyle(flags.querySelector('.kb-folder-own')!).display };
  });

  test('shows the theme\'s art and not the engine\'s folder', async ({ page }) => {
    await open(page);
    expect(await shown(page)).toEqual({ art: 'inline-block', own: 'none' });
    const box = await page.locator('.kb-thread-row .kb-folder-art').first().boundingBox();
    expect([box?.width, box?.height]).toEqual([24, 20]);
  });

  test('shows the engine\'s folder and not the art under forced colors', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await open(page);
    expect(await shown(page)).toEqual({ art: 'none', own: 'inline-block' });
  });
});
