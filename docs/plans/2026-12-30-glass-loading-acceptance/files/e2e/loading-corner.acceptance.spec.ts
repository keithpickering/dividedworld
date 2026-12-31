/**
 * Acceptance: the corner plate as a browser draws it (docs/plans/2026-12-30-glass-loading-plan.md, Task 2). On My log, the
 * Season tab is pressed with every answer held for 3 seconds, at 1920 by 1080 and at 390 by 844.
 */
import { expect, test, type Page } from '@playwright/test';
import type { Fake } from '../engine/ui/data/fake.ts';

test.describe.configure({ timeout: 90_000 });

type E2eWindow = typeof globalThis & { readonly __kbFake: Fake };

const DESK = { width: 1920, height: 1080 };
const PHONE = { width: 390, height: 844 };

const menu = (page: Page) => page.getByRole('navigation', { name: 'Menu' });
const corner = (page: Page) => page.locator('.kb-glass-menu-corner[data-kb-on]');

const settle = (page: Page) => page.evaluate(async () => {
  await document.fonts.ready;
  await new Promise((done) => setTimeout(done, 1500));
});

async function openLog(page: Page, size = 100): Promise<void> {
  await page.goto('/log?latency=3000');
  await expect(menu(page).getByRole('link', { name: 'Season' })).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.kb-glass-screen tr[data-kb-kind]').first()).toBeVisible({ timeout: 20_000 });
  await page.evaluate((s) => document.documentElement.setAttribute('data-kb-text-size', String(s)), size);
  await settle(page);
}

/** Presses Season with no pointer near it, so nothing is read ahead, and waits until the corner has been on a moment. */
async function pressSeason(page: Page): Promise<void> {
  await menu(page).getByRole('link', { name: 'Season' }).evaluate((e) => (e as HTMLElement).click());
  await expect(corner(page)).toBeVisible({ timeout: 2000 });
  await page.waitForTimeout(400);
}

const measure = (page: Page) => page.evaluate(() => {
  const rect = (selector: string) => document.querySelector(selector)?.getBoundingClientRect();
  const on = rect('.kb-glass-menu-corner[data-kb-on]');
  const meter = rect('.kb-glass-menu-corner[data-kb-on] .kb-spinner');
  return {
    on: on ? { right: on.right, top: on.top, bottom: on.bottom, width: on.width, height: on.height } : null,
    meter: meter?.height ?? null,
    top: rect('.kb-glass-menu-top')!.height,
    tabs: rect('.kb-glass-menu-list')!.top,
    bar: rect('.kb-glass-menu')!.height,
    barTop: rect('.kb-glass-menu')!.top,
    window: document.documentElement.clientWidth,
    scrolls: document.documentElement.scrollWidth,
  };
});

for (const [name, viewport, width, meter] of [['1920 by 1080', DESK, [180, 200], [38, 42]], ['390 by 844', PHONE, [88, 96], [22, 26]]] as const) {
  test(`at ${name} the plate fills the bar's upper right corner and moves nothing, also at 200% text`, async ({ page }) => {
    await page.setViewportSize(viewport);
    for (const size of [100, 200]) {
      await openLog(page, size);
      const rest = await measure(page);
      await pressSeason(page);
      const shown = await measure(page);
      expect(shown.on, `the corner at ${size}% text`).not.toBeNull();
      expect(Math.abs(shown.bar - rest.bar), `the menu bar's height at ${size}% text`).toBeLessThanOrEqual(1);
      expect(shown.scrolls, `no sideways scroll at ${size}% text`).toBeLessThanOrEqual(shown.window);
      if (size !== 100) continue;
      expect(Math.abs(shown.on!.right - shown.window), 'the corner\'s right edge is the window\'s').toBeLessThanOrEqual(1);
      expect(shown.on!.width).toBeGreaterThanOrEqual(width[0] - 1);
      expect(shown.on!.width).toBeLessThanOrEqual(width[1] + 1);
      expect(Math.abs(shown.on!.top - shown.barTop), 'it starts at the bar\'s top').toBeLessThanOrEqual(1);
      if (viewport === DESK) expect(Math.abs(shown.on!.height - shown.top), 'as tall as the top row').toBeLessThanOrEqual(1);
      else expect(shown.on!.bottom, 'it ends no lower than the tabs\' top').toBeLessThanOrEqual(shown.tabs + 1);
      expect(shown.meter!).toBeGreaterThanOrEqual(meter[0] - 1);
      expect(shown.meter!).toBeLessThanOrEqual(meter[1] + 1);
    }
  });
}

test('at 390 by 844 a press at the plate\'s middle reaches what is under it [holds]', async ({ page }) => {
  await page.setViewportSize(PHONE);
  await openLog(page);
  await pressSeason(page);
  expect(await page.evaluate(() => {
    const on = document.querySelector('.kb-glass-menu-corner[data-kb-on]')!;
    const r = on.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return hit !== null && !on.contains(hit);
  })).toBe(true);
});

test('with motion off the plate has no transition and the meter stands still [holds]', async ({ page }) => {
  await page.setViewportSize(DESK);
  await openLog(page);
  await page.evaluate(async () => { await (globalThis as E2eWindow).__kbFake.setPreferences({ motion: 'reduce' }); });
  await openLog(page);
  await expect(page.locator('html')).toHaveAttribute('data-kb-motion', 'reduce');
  await pressSeason(page);
  expect(await corner(page).evaluate((e) => getComputedStyle(e).transitionDuration.split(',').every((d) => parseFloat(d) === 0))).toBe(true);
  expect(await corner(page).locator('.kb-spinner > i').evaluateAll((bars) => bars.map((b) => getComputedStyle(b).animationName))).toEqual(['none', 'none', 'none', 'none']);
});
