import { expect, test, type Locator, type Page } from '@playwright/test';
import { open, OVERLAYS } from './glass-screens.ts';
import { settled } from './settled.ts';

/**
 * The light, followed in a browser (docs/plans/2026-12-03-glass-look-plan.md, Task 4; the glass language design, sections 2 (item 12) and 6):
 * a pane registers with the one light, and a pointer move writes the pane's own `--kb-light-x` and `--kb-light-y` (its place in the pane's
 * own box), never the root's. It is read on the pane story, and on the two floats the owner asked for by name, the Lens and the React
 * picker, opened as a player opens them. Under reduced motion the light is parked: the pane's style holds none.
 */
const PANES = '/?fixture=boards&story=boards-glass-pane--main';
const LENS = '/?fixture=boards&story=boards-01-lens--five-kinds';

/** A pane's own light properties, or null where it holds none. */
const lightOf = (pane: Locator) => pane.evaluate((el) => {
  const s = (el as HTMLElement).style;
  const x = s.getPropertyValue('--kb-light-x');
  const y = s.getPropertyValue('--kb-light-y');
  return x === '' && y === '' ? null : { x, y };
});

const rootHasLight = (page: Page) => page.evaluate(() => document.documentElement.style.getPropertyValue('--kb-light-x') !== '' || document.documentElement.style.getPropertyValue('--kb-light-y') !== '');

/** Moves the pointer to a place inside a box, by steps (a real pointer arrives, it does not jump), and lets the light arrive. */
async function pointAt(page: Page, box: Locator, fx: number, fy: number) {
  const b = (await box.boundingBox())!;
  await page.mouse.move(b.x + b.width * fx, b.y + b.height * fy, { steps: 5 });
}

test.describe('with motion', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('a pointer move writes the pane its own light, in its own box, and never the root', async ({ page }) => {
    await page.goto(PANES);
    await settled(page, { loops: true });
    const pane = page.locator('[data-kb-pane="pane"]').first();
    await pane.scrollIntoViewIfNeeded();
    expect(await lightOf(pane)).toBeNull();
    await pointAt(page, pane, 0.25, 0.5);
    await expect.poll(() => lightOf(pane)).not.toBeNull();
    const before = (await lightOf(pane))!;
    await pointAt(page, pane, 0.75, 0.5);
    await expect.poll(async () => (await lightOf(pane))?.x).not.toBe(before.x);
    const b = (await pane.boundingBox())!;
    /* It settles on the pointer, in the pane's box (half a pixel, the loop's arrival). */
    await expect.poll(async () => Number.parseFloat((await lightOf(pane))!.x)).toBeCloseTo(b.width * 0.75, 0);
    expect(await rootHasLight(page)).toBe(false);
  });

  test('the pointer leaving the window gives the pane back its resting place', async ({ page }) => {
    await page.goto(PANES);
    await settled(page, { loops: true });
    const pane = page.locator('[data-kb-pane="pane"]').first();
    await pointAt(page, pane, 0.5, 0.5);
    await expect.poll(() => lightOf(pane)).not.toBeNull();
    await page.evaluate(() => document.body.dispatchEvent(new PointerEvent('pointerout', { bubbles: true, relatedTarget: null })));
    await expect.poll(() => lightOf(pane)).toBeNull();
  });

  test('the Lens is lit', async ({ page }) => {
    await page.goto(LENS);
    const lens = page.getByRole('dialog', { name: 'Cards on this post' });
    await expect(lens).toBeVisible({ timeout: 15_000 });
    await settled(page, { loops: true });
    expect(await lightOf(lens)).toBeNull();
    await pointAt(page, lens, 0.5, 0.3);
    await expect.poll(() => lightOf(lens)).not.toBeNull();
    expect(await rootHasLight(page)).toBe(false);
  });

  test('the React picker is lit', async ({ page }) => {
    await open(page, OVERLAYS[0]!);
    const picker = page.getByRole('dialog', { name: /^React to / });
    await settled(page, { loops: true });
    expect(await lightOf(picker)).toBeNull();
    await pointAt(page, picker, 0.5, 0.3);
    await expect.poll(() => lightOf(picker)).not.toBeNull();
    expect(await rootHasLight(page)).toBe(false);
  });
});

test.describe('with reduced motion', () => {
  test.use({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });

  test('the pane\'s style holds no light, on the story, the Lens and the picker', async ({ page }) => {
    await page.goto(PANES);
    await settled(page);
    const pane = page.locator('[data-kb-pane="pane"]').first();
    await pointAt(page, pane, 0.5, 0.5);
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    expect(await lightOf(pane)).toBeNull();

    await page.goto(LENS);
    const lens = page.getByRole('dialog', { name: 'Cards on this post' });
    await expect(lens).toBeVisible({ timeout: 15_000 });
    await settled(page, { loops: true });
    await pointAt(page, lens, 0.5, 0.3);
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    expect(await lightOf(lens)).toBeNull();

    await open(page, OVERLAYS[0]!);
    const picker = page.getByRole('dialog', { name: /^React to / });
    await settled(page, { loops: true });
    await pointAt(page, picker, 0.5, 0.3);
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    expect(await lightOf(picker)).toBeNull();
  });
});
