import { expect, test, type Page } from '@playwright/test';

/**
 * The banner keeps the board's height whether or not it holds the search box (the owner's word of 2026-11-23, on the board-look repair
 * after #1012). The masthead is two lines, the name and the tagline under it, and the right column is the address alone signed out or one
 * row more with the search box signed in; at a desk the banner's own padding gives the extra height back either way, so every page starts
 * at the same y under it. Signed in is board 01 (the index, with the search box); signed out is board 16 (not found, with none).
 */
test.use({ reducedMotion: 'reduce', bypassCSP: true });

const WITH_SEARCH = '/?fixture=boards&story=boards-01-index--index';
const WITHOUT_SEARCH = '/?fixture=boards&story=boards-16-not-found--not-found';

async function bannerHeight(page: Page, url: string): Promise<{ height: number; search: boolean }> {
  await page.goto(url);
  await expect(page.locator('.kb-banner')).toBeVisible();
  return page.evaluate(() => ({
    height: Math.round(document.querySelector('.kb-banner')!.getBoundingClientRect().height),
    search: document.querySelector('.kb-banner-search') !== null,
  }));
}

test('desk: the banner is the same height with the search box and without it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const signedIn = await bannerHeight(page, WITH_SEARCH);
  const signedOut = await bannerHeight(page, WITHOUT_SEARCH);
  expect([signedIn.search, signedOut.search]).toEqual([true, false]);
  expect(signedOut.height).toBe(signedIn.height);
});

/**
 * A theme's scene (--kb-banner-scene, the period-themes plan, Task 1) is drawn along the banner's foot, and --kb-banner-scene-clear lowers
 * the foot by that much so every word stands above the strip it draws, at a desk, at a phone's width and at 200% text size.
 */
const SCENE = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="44"><rect width="8" height="44" fill="green"/></svg>')}") left bottom / auto 44px repeat-x`;

async function footAndWords(page: Page, scene: boolean): Promise<{ foot: number; words: number[]; strip: number }> {
  await page.goto(WITH_SEARCH);
  await expect(page.locator('.kb-banner')).toBeVisible();
  if (scene) await page.evaluate((s) => { document.documentElement.style.setProperty('--kb-banner-scene', s); document.documentElement.style.setProperty('--kb-banner-scene-clear', '44px'); }, SCENE);
  return page.evaluate(() => {
    const banner = document.querySelector('.kb-banner')!.getBoundingClientRect();
    /* On a phone the name and the Boards control are the words (the search box is not drawn, and the address is the toolbar's). */
    const bottoms = ['.kb-logo', '.kb-tagline', '.kb-banner-search', '.kb-menu-button']
      .flatMap((s) => { const e = document.querySelector(`.kb-banner ${s}`); return e && e.getBoundingClientRect().height > 0 ? [e.getBoundingClientRect().bottom] : []; });
    return { foot: banner.bottom, words: bottoms, strip: banner.bottom - 1 - 44 };
  });
}

for (const [name, size, zoom] of [['desk', { width: 1440, height: 1000 }, false], ['phone', { width: 390, height: 800 }, false], ['200% text', { width: 1440, height: 1000 }, true]] as const) {
  test(`${name}: a scene lowers the banner's foot by its clear and every word ends above the strip`, async ({ page }) => {
    await page.setViewportSize(size);
    if (zoom) await page.addInitScript(() => { document.addEventListener('DOMContentLoaded', () => { document.documentElement.style.fontSize = '200%'; }); });
    const plain = await footAndWords(page, false);
    const scened = await footAndWords(page, true);
    expect(scened.foot - plain.foot, 'the foot is lowered by the clear').toBeCloseTo(44, 0);
    expect(scened.words.length).toBeGreaterThanOrEqual(2);
    for (const bottom of scened.words) expect(bottom, 'a word\'s box ends above the strip').toBeLessThanOrEqual(scened.strip + 0.5);
  });
}

/**
 * --kb-banner-pad (the period-themes plan, Task 1) moves the banner's padding above and below its words at every width: each width's own
 * padding is the token's value plus a fixed step (none at a desk and on a phone), so 4px more adds 4px to the top and the foot alike.
 */
for (const [name, size] of [['desk', { width: 1440, height: 1000 }], ['phone', { width: 390, height: 800 }]] as const) {
  test(`${name}: --kb-banner-pad moves the banner's padding above and below its words`, async ({ page }) => {
    await page.setViewportSize(size);
    const plain = await bannerHeight(page, WITH_SEARCH);
    await page.evaluate(() => { const now = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--kb-banner-pad')); document.documentElement.style.setProperty('--kb-banner-pad', `${now + 4}px`); });
    const looser = await page.evaluate(() => ({ height: Math.round(document.querySelector('.kb-banner')!.getBoundingClientRect().height), search: true }));
    expect(looser.height - plain.height, 'four pixels more above and four more below').toBe(8);
  });
}

/**
 * The token is the padding as drawn at a desk and on a phone (the fix round on Task 1): House sets 12px, and its banner has 12px above its
 * words at both widths, so its masthead is taller than the board's 6px one and not shorter.
 */
for (const [name, size] of [['desk', { width: 1440, height: 1000 }], ['phone', { width: 390, height: 800 }]] as const) {
  test(`${name}: the House banner's padding above its words is the token's 12px`, async ({ page }) => {
    await page.setViewportSize(size);
    await bannerHeight(page, WITH_SEARCH);
    const drawn = await page.evaluate(() => {
      const banner = document.querySelector('.kb-banner')!;
      return { token: getComputedStyle(document.documentElement).getPropertyValue('--kb-banner-pad').trim(), top: getComputedStyle(banner).paddingTop };
    });
    expect(drawn.token, 'the story route draws House').toBe('12px');
    expect(drawn.top).toBe('12px');
  });
}

/**
 * On a phone the tagline is hidden, so a theme's mark stands beside the name alone, and the two share a middle. The mark is a pseudo
 * element with no box of its own to read, so its box is worked out from the masthead's: it is the masthead's tallest thing, and fills it.
 */
test("phone: the House coin and the name beside it share a middle", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await bannerHeight(page, WITH_SEARCH);
  const drawn = await page.evaluate(() => {
    const masthead = document.querySelector('.kb-masthead')!;
    const box = masthead.getBoundingClientRect();
    const name = masthead.querySelector('.kb-logo')!.getBoundingClientRect();
    return { mark: getComputedStyle(masthead, '::before').height, masthead: box.height, off: name.top + name.height / 2 - (box.top + box.height / 2) };
  });
  expect(drawn.mark, 'the coin at its phone size').toBe('40px');
  expect(drawn.masthead, 'the coin is the masthead\'s height').toBeCloseTo(40, 0);
  expect(Math.abs(drawn.off), 'the name\'s middle from the coin\'s').toBeLessThanOrEqual(0.5);
});

/** The front door keeps its tagline on a phone, so there the coin stands beside both lines and adds no height of its own between them. */
test('phone: the front door\'s coin spans the name and the tagline', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await bannerHeight(page, '/?fixture=boards&story=boards-00-front-door--front-door-phone');
  const drawn = await page.evaluate(() => {
    const box = (s: string) => document.querySelector(s)!.getBoundingClientRect();
    const [masthead, name, tagline] = [box('.kb-masthead'), box('.kb-logo'), box('.kb-tagline')];
    return { mark: getComputedStyle(document.querySelector('.kb-masthead')!, '::before').height, masthead: masthead.height, lines: tagline.bottom - name.top };
  });
  expect(drawn.mark, 'the coin at its phone size').toBe('40px');
  expect(drawn.lines, 'the two lines are taller than the coin').toBeGreaterThan(40);
  expect(drawn.masthead, 'the masthead is the two lines\' height').toBeCloseTo(drawn.lines, 0);
  expect(drawn.masthead, 'and no taller than the name and the tagline need').toBeLessThan(50);
});
