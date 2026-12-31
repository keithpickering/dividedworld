/**
 * Acceptance: the light on a link and a tab as a browser draws it (docs/plans/2026-12-30-glass-loading-plan.md, Task 3).
 * The Strategy Guide's first link to another screen, a tab of the menu bar and a tab of Settings' rail are pressed with the
 * answer held for 3 seconds. A screen that reads only its code file is held there; one that reads the backend, by `?latency=`.
 */
import { expect, test, type Page } from '@playwright/test';
import type { Fake } from '../engine/ui/data/fake.ts';

test.describe.configure({ timeout: 90_000 });

type E2eWindow = typeof globalThis & { readonly __kbFake: Fake; __kbBefore: { el: Element; box: number[] }[] };

const SIZES = [{ width: 1920, height: 1080 }, { width: 390, height: 844 }] as const;

const settle = (page: Page) => page.evaluate(async () => {
  await document.fonts.ready;
  await new Promise((done) => setTimeout(done, 1500));
});

/** Waits until nothing under `root` but an orb moves or changes size over half a second, so what moves next is the press's doing. */
async function still(page: Page, root: string): Promise<void> {
  const snap = () => page.evaluate((r) => [...document.querySelectorAll(`${r} *`)].filter((e) => !e.closest('.kb-orb')).map((e) => {
    const b = e.getBoundingClientRect();
    return [b.left + scrollX, b.top + scrollY, b.width, b.height].map((v) => Math.round(v * 2)).join();
  }).join(';'), root);
  await expect.poll(async () => {
    const first = await snap();
    await page.waitForTimeout(500);
    return (await snap()) === first;
  }, { timeout: 15_000, message: `${root} has come to rest` }).toBe(true);
}

const link = (page: Page) => page.locator('main p a.kb-glass-link[href^="/"]:not([href^="/guide"])').first();

async function openGuide(page: Page, size: number): Promise<void> {
  await page.goto('/guide');
  await expect(link(page)).toBeVisible({ timeout: 20_000 });
  await page.evaluate((s) => document.documentElement.setAttribute('data-kb-text-size', String(s)), size);
  await link(page).scrollIntoViewIfNeeded();
  await settle(page);
  await still(page, 'main');
}

/** Holds every code file asked from here for 3 seconds, presses the link with no pointer near it, and waits past 150 ms. */
async function pressHeld(page: Page): Promise<void> {
  await page.route('**/assets/*.js', async (route) => {
    await new Promise((done) => setTimeout(done, 3000));
    await route.continue().catch(() => undefined);
  });
  await link(page).evaluate((e) => (e as HTMLElement).click());
  await page.waitForTimeout(600);
  await expect(link(page)).toBeVisible();
}

/** Keeps every element of main with its box in the page. */
const note = (page: Page) => page.evaluate(() => {
  const w = window as unknown as E2eWindow;
  w.__kbBefore = [...document.querySelectorAll('main *')].map((el) => {
    const r = el.getBoundingClientRect();
    return { el, box: [r.left + scrollX, r.top + scrollY, r.width, r.height] };
  });
});

/** The elements noted that have left main, moved or changed size by more than 0.5px. */
const moved = (page: Page) => page.evaluate(() => (window as unknown as E2eWindow).__kbBefore.flatMap(({ el, box }) => {
  if (!el.isConnected) return [`${el.tagName}.${el.getAttribute('class')} is gone`];
  const r = el.getBoundingClientRect();
  const now = [r.left + scrollX, r.top + scrollY, r.width, r.height];
  return now.some((v, i) => Math.abs(v - box[i]!) > 0.5) ? [`${el.tagName}.${el.getAttribute('class')} ${box.join(',')} is ${now.join(',')}`] : [];
}));

for (const viewport of SIZES) {
  for (const size of [100, 200]) {
    test(`at ${viewport.width} by ${viewport.height} and ${size}% text, a waiting link in the Guide's words is lit and moves nothing`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await openGuide(page, size);
      await note(page);
      await pressHeld(page);
      expect(await moved(page)).toEqual([]);
      expect(await link(page).evaluate((e) => getComputedStyle(e).backgroundImage)).not.toBe('none');
    });
  }
}

test('with motion off the waiting link keeps its light and does not move it', async ({ page }) => {
  await openGuide(page, 100);
  await page.evaluate(async () => { await (globalThis as E2eWindow).__kbFake.setPreferences({ motion: 'reduce' }); });
  await openGuide(page, 100);
  await expect(page.locator('html')).toHaveAttribute('data-kb-motion', 'reduce');
  await pressHeld(page);
  const drawn = await link(page).evaluate((e) => ({ image: getComputedStyle(e).backgroundImage, animation: getComputedStyle(e).animationName }));
  expect(drawn.animation).toBe('none');
  expect(drawn.image).not.toBe('none');
});

/** A box as the window has it, and the layout width, which a skew leaves alone. */
const boxOf = (e: Element) => {
  const r = e.getBoundingClientRect();
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height, laid: (e as HTMLElement).offsetWidth };
};

for (const viewport of SIZES) {
  test(`at ${viewport.width} by ${viewport.height}, a waiting tab of the menu bar has the line at its foot and keeps its box`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/guide?latency=3000');
    const tab = page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Season' });
    await expect(tab).toBeVisible({ timeout: 20_000 });
    await expect(link(page)).toBeVisible({ timeout: 20_000 });
    await settle(page);
    const before = await tab.evaluate(boxOf);
    await tab.evaluate((e) => (e as HTMLElement).click());
    await page.waitForTimeout(600);
    const line = tab.locator('.kb-wait-line');
    await expect(line).toBeVisible({ timeout: 1000 });
    const [after, at] = [await tab.evaluate(boxOf), await line.evaluate(boxOf)];
    for (const side of ['left', 'top', 'width', 'height'] as const) expect(Math.abs(after[side] - before[side]), `the tab's ${side}`).toBeLessThanOrEqual(1);
    expect(at.left).toBeGreaterThanOrEqual(after.left - 1);
    expect(at.right).toBeLessThanOrEqual(after.right + 1);
    expect(at.bottom).toBeLessThanOrEqual(after.bottom + 1);
    expect(at.top, 'the line is at the foot').toBeGreaterThanOrEqual(after.top + after.height / 2);
    expect(at.height).toBeGreaterThanOrEqual(2);
    expect(at.height).toBeLessThanOrEqual(6);
    expect(at.width).toBeGreaterThanOrEqual(after.laid * 0.8 - 1);
  });
}

test('a waiting tab of a row of tabs shows the line and no meter', async ({ page }) => {
  await page.goto('/settings?latency=3000');
  const tab = page.locator('.kb-tabs a.kb-glass-tab[href*="section="]:not([aria-current])').first();
  await expect(tab).toBeVisible({ timeout: 20_000 });
  await settle(page);
  await tab.evaluate((e) => (e as HTMLElement).click());
  await page.waitForTimeout(600);
  await expect(tab).toHaveAttribute('aria-busy', 'true', { timeout: 1000 });
  await expect(tab.locator('.kb-wait-line')).toBeVisible({ timeout: 1000 });
  await expect(tab.locator('.kb-spinner:visible')).toHaveCount(0);
});
