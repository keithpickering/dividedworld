/**
 * Acceptance for Task 1 of docs/plans/2026-12-29-one-move-in-plan.md: the theme is in before the page draws. A theme's file is
 * held or refused with page.route, and every frame's page color (`--kb-page-bg` on the root, as computed) is recorded by a
 * requestAnimationFrame recorder installed before the page's own scripts.
 */
import { expect, test, type Browser, type Page } from '@playwright/test';

const MIDNIGHT = '**/assets/midnight-*.css';
const HOUSE = '**/assets/theme-*.css';
const SETTINGS = '/settings?section=board';

interface Frame { t: number; splash: boolean; index: boolean; color: string; theme: string | null }

async function record(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { __frames: unknown[] };
    w.__frames = [];
    const tick = () => {
      const root = document.documentElement;
      if (root) {
        w.__frames.push({
          t: performance.now(),
          splash: document.getElementById('kb-splash') !== null,
          index: Array.from(document.querySelectorAll('h1')).some((h) => h.textContent?.trim() === 'Index'),
          color: getComputedStyle(root).getPropertyValue('--kb-page-bg').trim(),
          theme: root.getAttribute('data-kb-theme'),
        });
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

const frames = (page: Page) => page.evaluate(() => (window as unknown as { __frames: Frame[] }).__frames);
const restart = (page: Page) => page.evaluate(() => { (window as unknown as { __frames: unknown[] }).__frames.length = 0; });
const color = (page: Page) => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--kb-page-bg').trim());
const themeOf = (page: Page) => page.evaluate(() => document.documentElement.getAttribute('data-kb-theme'));
const indexHeading = (page: Page) => page.getByRole('heading', { level: 1, name: 'Index' });
const midnightRadio = (page: Page) => page.getByRole('radio', { name: /Midnight/u });

/** Whether a theme's stylesheet is on the page and read. */
const sheetIn = (page: Page, name: string) => page.evaluate((n) => Array.from(document.styleSheets).some((s) => new RegExp(`/assets/${n}-[^/]*\\.css$`, 'u').test(s.href ?? '')), name);

async function chooseMidnight(page: Page): Promise<void> {
  await midnightRadio(page).focus();
  await page.keyboard.press('Space');
}

/** The player chooses Midnight in Settings, which the demo keeps for the tab. */
async function playerWearsMidnight(page: Page): Promise<void> {
  await page.goto(SETTINGS);
  await chooseMidnight(page);
  await expect(page.getByText('Saved to your account.')).toBeVisible();
  await expect.poll(() => sheetIn(page, 'midnight')).toBe(true);
}

/** Settings with House on show: its sheet read and its color. */
async function houseOnShow(page: Page): Promise<string> {
  await page.goto(SETTINGS);
  await expect(midnightRadio(page)).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-kb-theme', 'house');
  await expect.poll(() => sheetIn(page, 'theme')).toBe(true);
  return color(page);
}

/** Midnight's color, read in a context of its own so the page under test has not fetched the file. */
async function midnightColor(browser: Browser, baseURL: string): Promise<string> {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  await playerWearsMidnight(page);
  const value = await color(page);
  await context.close();
  return value;
}

/** How long after the splash first showed the Index heading was first in the document. */
async function headingAfterSplash(page: Page): Promise<number> {
  const all = await frames(page);
  const splash = all.find((f) => f.splash);
  const index = all.find((f) => f.index);
  expect(splash, 'the splash was seen').toBeDefined();
  expect(index, 'the Index heading was seen').toBeDefined();
  return index!.t - splash!.t;
}

/**
 * Clears what the browser keeps, keeping the tab's session storage (where the demo holds the chosen theme, as the account would).
 * The app is left first, for an empty page of the same origin, so nothing of it can write the storage back.
 */
async function forgetTheBrowser(page: Page): Promise<void> {
  await page.route('**/__blank', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>blank</title>' }));
  await page.goto('/__blank');
  await page.evaluate(() => localStorage.clear());
  expect(await page.evaluate(() => localStorage.length), 'nothing kept by the browser').toBe(0);
  expect(await page.evaluate(() => sessionStorage.length), 'the tab\'s storage is kept').toBeGreaterThan(0);
}

/** Loads the board with Midnight's file late: every frame that holds the Index heading is in Midnight's color. */
async function boardWaitsForMidnight(page: Page, beforeLoad: (page: Page) => Promise<void> = async () => {}): Promise<void> {
  await playerWearsMidnight(page);
  await beforeLoad(page);
  await page.route(MIDNIGHT, async (route) => {
    await new Promise((r) => setTimeout(r, 1_500));
    await route.continue();
  });
  await record(page);
  await page.goto('/', { waitUntil: 'commit' });
  await expect(indexHeading(page)).toBeVisible({ timeout: 10_000 });
  await expect.poll(() => sheetIn(page, 'midnight'), { timeout: 8_000 }).toBe(true);
  await expect.poll(() => themeOf(page)).toBe('midnight');
  const end = await color(page);
  await page.waitForTimeout(100);
  const withIndex = (await frames(page)).filter((f) => f.index);
  expect(withIndex.length, 'frames with the Index heading').toBeGreaterThan(0);
  expect([...new Set(withIndex.map((f) => f.color))]).toEqual([end]);
}

test('1. the board waits for its theme', async ({ page }) => {
  await boardWaitsForMidnight(page);
});

test('2. the remembered theme is asked for early', async ({ page }) => {
  await playerWearsMidnight(page);
  await page.goto('/');
  await expect(indexHeading(page)).toBeVisible();
  await expect.poll(() => sheetIn(page, 'midnight')).toBe(true);
  const house: string[] = [];
  /* Routing both also keeps the HTTP cache out of it: every ask is seen. */
  await page.route(HOUSE, (route) => { house.push(route.request().url()); return route.continue(); });
  await page.route(MIDNIGHT, (route) => route.continue());
  await page.goto('/?latency=2000');
  await expect(indexHeading(page)).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => sheetIn(page, 'midnight')).toBe(true);
  const asked = await page.evaluate(() => {
    const all = performance.getEntriesByType('resource');
    const starts = (pattern: RegExp) => all.filter((e) => pattern.test(e.name)).map((e) => e.startTime);
    return { script: starts(/\/assets\/[^/]*\.js$/u), midnight: starts(/\/assets\/midnight-[^/]*\.css$/u) };
  });
  expect(asked.script.length, 'the app\'s scripts were seen').toBeGreaterThan(0);
  expect(asked.midnight.length, 'Midnight\'s file was asked for').toBeGreaterThan(0);
  expect(Math.min(...asked.midnight) - Math.min(...asked.script)).toBeLessThan(2_000);
  expect(house, 'House\'s file').toEqual([]);
});

test('3. a theme that never comes does not hold the board', async ({ page }) => {
  await playerWearsMidnight(page);
  await page.route(MIDNIGHT, () => { /* never answered */ });
  await record(page);
  await page.goto('/', { waitUntil: 'commit' });
  await expect(indexHeading(page)).toBeAttached({ timeout: 12_000 });
  await page.waitForTimeout(100);
  const after = await headingAfterSplash(page);
  expect(after).toBeGreaterThanOrEqual(2_500);
  expect(after).toBeLessThanOrEqual(7_000);
});

test('4. a theme that fails does not hold the board [holds]', async ({ page }) => {
  await playerWearsMidnight(page);
  let refused = 0;
  await page.route(MIDNIGHT, (route) => { refused += 1; return route.abort(); });
  await record(page);
  await page.goto('/', { waitUntil: 'commit' });
  await expect(indexHeading(page)).toBeAttached({ timeout: 10_000 });
  await page.waitForTimeout(100);
  expect(await headingAfterSplash(page)).toBeLessThanOrEqual(2_500);
  expect(refused, 'Midnight\'s file was refused').toBeGreaterThan(0);
});

test('5. a change of theme keeps the old look', async ({ page, browser, baseURL }) => {
  const midnight = await midnightColor(browser, baseURL!);
  await record(page);
  const house = await houseOnShow(page);
  expect(house).not.toBe(midnight);
  await page.route(MIDNIGHT, async (route) => {
    await new Promise((r) => setTimeout(r, 1_000));
    await route.continue();
  });
  await restart(page);
  /* A few frames of House before the press, so the record starts on the old look. */
  await page.waitForTimeout(100);
  await chooseMidnight(page);
  await expect.poll(() => color(page), { timeout: 8_000 }).toBe(midnight);
  await expect.poll(() => themeOf(page)).toBe('midnight');
  await page.waitForTimeout(200);
  const all = await frames(page);
  expect(all.some((f) => f.color === house), 'frames before the change').toBe(true);
  expect(all.some((f) => f.color === midnight), 'frames after it').toBe(true);
  expect(all.filter((f) => f.color !== house && f.color !== midnight).map((f) => f.color), 'a color that is neither theme\'s').toEqual([]);
  expect(all.filter((f) => f.theme === 'midnight' && f.color !== midnight).length, 'frames marked midnight in another color').toBe(0);
});

test('6. a change that fails keeps the old look', async ({ page }) => {
  const house = await houseOnShow(page);
  let refused = false;
  await page.route(MIDNIGHT, async (route) => {
    await route.abort();
    refused = true;
  });
  await chooseMidnight(page);
  await expect.poll(() => refused, { message: 'Midnight\'s file was refused', timeout: 5_000 }).toBe(true);
  await page.waitForTimeout(500);
  expect(await color(page)).toBe(house);
  expect(await themeOf(page)).toBe('house');
});

test('7. a browser new to the theme waits too', async ({ page }) => {
  await boardWaitsForMidnight(page, forgetTheBrowser);
});
