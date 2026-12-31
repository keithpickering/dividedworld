/**
 * Acceptance: the HUD's waits (docs/plans/2026-12-30-glass-loading-plan.md, Task 4). On a board, signed in, with every answer
 * held for 3 seconds (1 second where the glass is timed), at 1920 by 1080 and 390 by 844, at 100% and 200% text.
 */
import { expect, test, type Page } from '@playwright/test';
import type { Fake } from '../engine/ui/data/fake.ts';

test.describe.configure({ timeout: 90_000 });

type E2eWindow = typeof globalThis & {
  readonly __kbFake: Fake;
  __kbHud: { el: Element; box: number[] }[];
  __kbPressed: number;
  __kbOpened: number;
  __kbReads: number;
};

const SIZES = [{ width: 1920, height: 1080 }, { width: 390, height: 844 }] as const;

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

async function open(page: Page, size = 100, latency = 3000): Promise<void> {
  await page.goto(`/?latency=${latency}`);
  await expect(page.locator('.kb-hud-orbs .kb-orb').first()).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.kb-hud-alerts')).toBeVisible();
  await expect(page.locator('.kb-hud-menu')).toBeVisible();
  await page.evaluate((s) => document.documentElement.setAttribute('data-kb-text-size', String(s)), size);
  await page.evaluate(async () => { await document.fonts.ready; });
  /* The board's own reads and the orbs' first fill are over. */
  await page.waitForTimeout(latency + 2000);
  await still(page, '.kb-hud');
}

/** Presses with no pointer near, so nothing is read ahead. */
const press = (page: Page, selector: string) => page.locator(selector).evaluate((e) => (e as HTMLElement).click());

/** Keeps the HUD and all in it but the orbs, each with its box. */
const note = (page: Page) => page.evaluate(() => {
  const hud = document.querySelector('.kb-hud')!;
  (window as unknown as E2eWindow).__kbHud = [hud, ...hud.querySelectorAll('*')].filter((el) => !el.closest('.kb-orb')).map((el) => {
    const r = el.getBoundingClientRect();
    return { el, box: [r.left, r.top, r.width, r.height] };
  });
});

const moved = (page: Page) => page.evaluate(() => (window as unknown as E2eWindow).__kbHud.flatMap(({ el, box }) => {
  if (!el.isConnected) return [`${el.tagName}.${el.getAttribute('class')} is gone`];
  const r = el.getBoundingClientRect();
  const now = [r.left, r.top, r.width, r.height];
  return now.some((v, i) => Math.abs(v - box[i]!) > 0.5) ? [`${el.tagName}.${el.getAttribute('class')} ${box.join(',')} is ${now.join(',')}`] : [];
}));

const orbs = (page: Page) => page.locator('.kb-hud-orbs .kb-orb').evaluateAll((all) => all.map((e) => ({ name: getComputedStyle(e).animationName, delay: getComputedStyle(e).animationDelay })));

for (const viewport of SIZES) {
  for (const size of [100, 200]) {
    test(`at ${viewport.width} by ${viewport.height} and ${size}% text, waiting orbs move in turn, with no meter and nothing else moved`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await open(page, size);
      const words = await page.locator('.kb-hud-orbs').innerText();
      await note(page);
      const early = await page.evaluate(async () => {
        document.querySelector<HTMLElement>('.kb-hud-orbs')!.click();
        await new Promise((done) => setTimeout(done, 60));
        return [...document.querySelectorAll('.kb-hud-orbs .kb-orb')].map((e) => getComputedStyle(e).animationName);
      });
      expect(early.length).toBeGreaterThan(1);
      expect(early.filter((name) => name !== 'none'), 'no orb is animated in the first 100 ms').toEqual([]);
      await page.waitForTimeout(600);
      await expect(page.locator('.kb-hud-orbs .kb-spinner')).toHaveCount(0, { timeout: 500 });
      const shown = await orbs(page);
      expect(shown.filter((o) => o.name === 'none')).toEqual([]);
      expect(new Set(shown.map((o) => o.delay)).size, 'every orb has a delay of its own').toBe(shown.length);
      expect(await page.locator('.kb-hud-orbs .kb-wait-line').evaluateAll((all) => all.filter((e) => getComputedStyle(e).display !== 'none').length)).toBe(0);
      expect(await moved(page)).toEqual([]);
      expect(await page.locator('.kb-hud-orbs').innerText()).toBe(words);
    });

    for (const control of ['.kb-hud-menu', '.kb-hud-alerts']) {
      test(`at ${viewport.width} by ${viewport.height} and ${size}% text, a waiting ${control} keeps its box with one meter across its middle [holds]`, async ({ page }) => {
        await page.setViewportSize(viewport);
        await open(page, size);
        const button = page.locator(control);
        const before = (await button.boundingBox())!;
        await press(page, control);
        await page.waitForTimeout(600);
        await expect(button.locator('.kb-spinner:visible')).toHaveCount(1, { timeout: 500 });
        const after = (await button.boundingBox())!;
        const meter = (await button.locator('.kb-spinner:visible').boundingBox())!;
        for (const side of ['x', 'y', 'width', 'height'] as const) expect(Math.abs(after[side] - before[side]), side).toBeLessThanOrEqual(0.5);
        expect(Math.abs(meter.x + meter.width / 2 - (after.x + after.width / 2))).toBeLessThanOrEqual(2);
      });
    }
  }

  test(`at ${viewport.width} by ${viewport.height} with motion off, no orb moves and the wait line stands at the foot of the orbs`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await open(page);
    await page.evaluate(async () => { await (globalThis as E2eWindow).__kbFake.setPreferences({ motion: 'reduce' }); });
    await open(page);
    await expect(page.locator('html')).toHaveAttribute('data-kb-motion', 'reduce');
    await press(page, '.kb-hud-orbs');
    await page.waitForTimeout(600);
    const line = page.locator('.kb-hud-orbs .kb-wait-line');
    await expect(line).toBeVisible({ timeout: 500 });
    await expect(page.locator('.kb-hud-orbs .kb-spinner')).toHaveCount(0, { timeout: 500 });
    expect((await orbs(page)).filter((o) => o.name !== 'none')).toEqual([]);
    const box = (await page.locator('.kb-hud-orbs').boundingBox())!;
    const at = (await line.boundingBox())!;
    expect(at.y, 'the line is at the foot').toBeGreaterThanOrEqual(box.y + box.height / 2);
    expect(at.y + at.height).toBeLessThanOrEqual(box.y + box.height + 1);
  });
}

test('a second press on Menu 300 ms on begins no second load, and the glass is open by 1.5 seconds', async ({ page }) => {
  await open(page, 100, 1000);
  /* Menu's load reads My characters, so each read of it is a load begun. */
  await page.evaluate(() => {
    const w = window as unknown as E2eWindow;
    const fake = w.__kbFake as unknown as { myCharactersPage: (...args: unknown[]) => unknown };
    const read = fake.myCharactersPage;
    w.__kbReads = 0;
    fake.myCharactersPage = (...args) => { w.__kbReads += 1; return read.apply(fake, args); };
  });
  const took = await page.evaluate(async () => {
    const menu = document.querySelector<HTMLElement>('.kb-hud-menu')!;
    const w = window as unknown as E2eWindow;
    const open = new Promise<void>((done) => {
      new MutationObserver((_, watch) => {
        if (!document.querySelector('.kb-glass-page')) return;
        watch.disconnect();
        w.__kbOpened = performance.now();
        done();
      }).observe(document.body, { childList: true, subtree: true });
    });
    w.__kbPressed = performance.now();
    menu.click();
    await new Promise((done) => setTimeout(done, 300));
    menu.click();
    await open;
    return w.__kbOpened - w.__kbPressed;
  });
  expect(await page.evaluate(() => (window as unknown as E2eWindow).__kbReads)).toBe(1);
  expect(took).toBeLessThanOrEqual(1500);
});
