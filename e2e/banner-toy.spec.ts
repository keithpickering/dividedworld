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

    test('Tab from what comes before it in the banner (the search, where it shows) reaches the mushroom, and Enter on it sets it walking, so a keyboard finds it too', async ({ page }) => {
      await fanSite(page, size);
      /* The last control drawn before the toy: the search box's button on a desk; on a phone, where the search is not drawn, the logo. */
      await page.locator('.kb-banner').evaluate((banner) => {
        const toy = banner.querySelector('.kb-banner-toy')!;
        const all = [...banner.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])')];
        all.filter((e) => e.checkVisibility() && (e.compareDocumentPosition(toy) & Node.DOCUMENT_POSITION_FOLLOWING) && !toy.contains(e)).at(-1)!.focus();
      });
      await page.keyboard.press('Tab');
      await expect(mushroom(page)).toBeFocused();
      const before = await box(page);
      await page.keyboard.press('Enter');
      await expect.poll(async () => Math.abs((await box(page)).x - before.x), { timeout: 3000 }).toBeGreaterThan(32);
    });

    test('the mushroom takes no press while it is off the ground, so it never catches one meant for what it passes over', async ({ page }) => {
      await fanSite(page, size);
      const search = (await page.locator('.kb-banner-side').boundingBox())!;
      /* Where the first run of touching floating blocks it meets begins: the left edge of the rightmost run, left of the mushroom. */
      const gate = await page.evaluate((right) => {
        const floats = [...document.querySelectorAll('.kb-toy-float')].map((f) => f.getBoundingClientRect()).filter((r) => r.right <= right).sort((p, q) => q.x - p.x);
        let left = floats[0]!.x;
        for (const r of floats) { if (r.right >= left - 1) left = Math.min(left, r.x); else break; }
        return left;
      }, (await box(page)).x + (await box(page)).width);
      await mushroom(page).click();
      /* Past the floating blocks by the start, so the jump rises clear. The toy walks in real time (a frame's dt, capped), so how far it has come in a
         fixed 2 s depends on the page's frame rate, which the glass's compositing lowers; the test waits for where it is, not for how long it has walked: the
         mushroom's right edge left of the left edge of the first run of touching floating blocks it meets. */
      await expect.poll(async () => (await box(page)).x + (await box(page)).width).toBeLessThanOrEqual(gate);
      await mushroom(page).click({ force: true });
      const rest = (await box(page)).y;
      const samples: { up: number; over: boolean; events: string }[] = [];
      for (let i = 0; i < 120; i++) {
        const b = await box(page);
        const over = b.x < search.x + search.width && search.x < b.x + b.width && b.y < search.y + search.height && search.y < b.y + b.height;
        samples.push({ up: rest - b.y, over, events: await mushroom(page).evaluate((m) => getComputedStyle(m).pointerEvents) });
        await page.waitForTimeout(8);
      }
      const aloft = samples.filter((s) => s.up > 16);
      expect(aloft.length, 'it rose').toBeGreaterThan(0);
      for (const s of aloft) expect(s.events).toBe('none');
      for (const s of samples.filter((x) => x.over && x.up > 0)) expect(s.events, 'over the search box, in the air').toBe('none');
    });
  });
}

/** Walks the first mushroom and jumps it under the first lit ? block it passes beneath; true once it has. */
async function bumpQuestion(page: Page): Promise<boolean> {
  await mushroom(page).first().click();
  for (let i = 0; i < 400; i++) {
    const under = await page.evaluate(() => {
      const m = document.querySelector('.kb-toy-mushroom')!.getBoundingClientRect();
      const mid = m.x + m.width / 2;
      return [...document.querySelectorAll<HTMLImageElement>('.kb-toy-float:not([data-kb-spent])')]
        .some((f) => /ffd21a/iu.test(decodeURIComponent(f.src)) && mid > f.getBoundingClientRect().x + 2 && mid < f.getBoundingClientRect().right - 2);
    });
    if (under) { await mushroom(page).first().click({ force: true }); return true; }
    await page.waitForTimeout(10);
  }
  return false;
}
/** The boxes of the banner's own content: every child of the banner but the toy's layer, with a size. */
const content = (page: Page) => page.locator('.kb-banner').evaluate((b) => [...b.children].filter((c) => !c.classList.contains('kb-banner-toy'))
  .map((c) => c.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0).map((r) => ({ x: r.x, y: r.y, width: r.width, height: r.height })));
type Box = { x: number; y: number; width: number; height: number };
const meets = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

for (const [name, size] of [['desk', { width: 1440, height: 900 }], ['phone', { width: 390, height: 844 }]] as const) {
  test.describe(`${name}, blocks and coins (design, section 11)`, () => {
    test.use({ reducedMotion: 'no-preference' });

    test('a ? block bumped from below goes dim and a second mushroom rises out of it; no mushroom takes a press over the banner\'s content', async ({ page }) => {
      await fanSite(page, size);
      expect(await bumpQuestion(page), 'it passed under a ? block').toBe(true);
      await expect(mushroom(page)).toHaveCount(2);
      await expect(page.locator('.kb-toy-float[data-kb-spent]')).toHaveCount(1);
      const boxes = await content(page);
      for (let i = 0; i < 120; i++) {
        const all = await page.locator('.kb-toy-mushroom').evaluateAll((ms) => ms.map((m) => {
          const r = m.getBoundingClientRect();
          return { x: r.x, y: r.y, width: r.width, height: r.height, events: getComputedStyle(m).pointerEvents };
        }));
        for (const m of all) if (boxes.some((b) => meets(m, b))) expect(m.events, 'over the banner\'s content').toBe('none');
        await page.waitForTimeout(16);
      }
    });

    test('the first coin is on the banner from the start, before any press, over none of the banner\'s content (design, section 16)', async ({ page }) => {
      await fanSite(page, size);
      await expect(page.locator('.kb-toy-coin')).toHaveCount(1);
      const coin = (await page.locator('.kb-toy-coin').boundingBox())!;
      for (const b of await content(page)) expect(meets(coin, b), 'the coin clear of the banner\'s content').toBe(false);
    });

    test('the coin counter\'s corner (design, section 14) is clear of the banner\'s content, and its white reads at 4.5:1 or more on the sky behind it', async ({ page }) => {
      await fanSite(page, size);
      const counter = (await page.locator('.kb-toy-count').boundingBox())!;
      const banner = (await page.locator('.kb-banner').boundingBox())!;
      expect(counter.width, 'its box is drawn while empty, so its corner is known').toBeGreaterThan(0);
      expect(counter.x + counter.width, 'in the right-hand corner').toBeGreaterThan(banner.x + banner.width - 24);
      expect(counter.y, 'at the top').toBeLessThan(banner.y + 24);
      for (const b of await content(page)) expect(meets(counter, b), `the counter clear of ${JSON.stringify(b)}`).toBe(false);
      /* The sky behind it, as drawn (a glow, the hills, the gradient): its corner shot with the counter hidden, its lightest pixel taken. */
      const ink = await page.locator('.kb-toy-count').evaluate((e) => getComputedStyle(e).color);
      await page.locator('.kb-toy-count').evaluate((e) => { e.style.visibility = 'hidden'; });
      const shot = (await page.screenshot({ clip: counter, animations: 'disabled' })).toString('base64');
      const lightest = await page.evaluate(async (png) => {
        const img = new Image();
        img.src = `data:image/png;base64,${png}`;
        await img.decode();
        const c = document.createElement('canvas');
        c.width = img.width;
        c.height = img.height;
        const g = c.getContext('2d')!;
        g.drawImage(img, 0, 0);
        const d = g.getImageData(0, 0, c.width, c.height).data;
        const lin = (v: number) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
        let most = 0;
        for (let k = 0; k < d.length; k += 4) most = Math.max(most, 0.2126 * lin(d[k]!) + 0.7152 * lin(d[k + 1]!) + 0.0722 * lin(d[k + 2]!));
        return most;
      }, shot);
      const [r, g, b] = (ink.match(/\d+/gu) ?? []).map(Number);
      const lin = (v: number) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
      const lum = 0.2126 * lin(r!) + 0.7152 * lin(g!) + 0.0722 * lin(b!);
      expect(lum, 'the ink is the lighter').toBeGreaterThan(lightest);
      expect((lum + 0.05) / (lightest + 0.05), `${ink} on the sky's lightest pixel behind it`).toBeGreaterThanOrEqual(4.5);
    });
  });
}

for (const [name, size] of [['desk', { width: 1440, height: 900 }], ['phone', { width: 390, height: 844 }]] as const) {
  test.describe(`${name}, with motion reduced`, () => {
    test.use({ reducedMotion: 'reduce' });
    test('no toy is mounted, and the theme\'s still scene is drawn', async ({ page }) => {
      await fanSite(page, size);
      await page.waitForTimeout(500);
      await expect(mushroom(page)).toHaveCount(0);
      await expect(page.locator('.kb-banner')).not.toHaveAttribute('data-kb-toy', '');
      const scene = await page.locator('.kb-banner').evaluate((b) => getComputedStyle(b).getPropertyValue('--kb-banner-scene-now').trim());
      expect(scene).toMatch(/^url\("data:image\/svg\+xml,/u);
    });
  });
}
