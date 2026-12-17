import { expect, test } from '@playwright/test';
import { OVERLAYS, open } from './glass-screens.ts';

/**
 * What a modal costs the compositor (#1505: heavy flicker behind and inside the Turn modal, Windows 11, Vivaldi, GPU compositing: whole layers dropped out and came back).
 * Every `backdrop-filter` is a surface of its own that reads what is under it, so a blurred pane inside a blurred modal, and every blurred pane of the page behind the
 * modal's dim, are surfaces stacked on one another over the haze. Under a modal the haze holds (engine/ui/glass/smoke-hold.ts), the page behind it keeps its fill
 * and no blur, and inside the modal's own frame only the frame blurs. The Turn modal, from My characters, is the owner's case.
 */
test.use({ bypassCSP: true, reducedMotion: 'no-preference', viewport: { width: 1440, height: 900 } });

const turn = OVERLAYS.find((s) => s.name.startsWith('The Turn modal'))!;

/** The elements that blur what is behind them, by where they stand. */
const blurred = (page: import('@playwright/test').Page) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('*')]
  .filter((el) => (getComputedStyle(el).backdropFilter || 'none') !== 'none')
  .map((el) => ({ at: `${el.tagName.toLowerCase()}.${String(el.className).split(' ').slice(0, 3).join('.')}`, inDialog: el.closest('.kb-glass-dialog') !== null, ownFace: el.matches('.kb-glass-dialog > .kb-glass-pane-face'), page: el.closest('.kb-glass-page') !== null })));

test('the haze is held while the Turn modal is open, and its still masks are no compositor layers', async ({ page }) => {
  await open(page, turn);
  await expect(page.locator('html')).toHaveAttribute('data-kb-smoke-held', '');
  /* The haze is a baked image the layers are drawn from once it has decoded (field.ts), so the layers may come after the modal. */
  await expect(page.locator('.kb-smoke-layer').first()).toBeAttached({ timeout: 10_000 });
  /* The still masks stand still and are not compositor layers (#1505): no animation, no will-change, whether held or not. */
  const states = await page.evaluate(() => [...document.querySelectorAll('.kb-smoke-layer')].map((el) => { const cs = getComputedStyle(el); return { animation: cs.animationName, willChange: cs.willChange }; }));
  expect(states.length).toBeGreaterThan(0);
  expect(states.filter((s) => s.animation !== 'none' || s.willChange !== 'auto'), 'layers that move or are composited').toEqual([]);
});

test('no blur sits inside the modal\'s blurred frame: only the frame\'s own face blurs', async ({ page }) => {
  await open(page, turn);
  const inside = (await blurred(page)).filter((b) => b.inDialog && !b.ownFace);
  expect(inside, 'blurred elements inside the dialog').toEqual([]);
});

test('the page behind the modal keeps its fill and no blur', async ({ page }) => {
  await open(page, turn);
  const behind = (await blurred(page)).filter((b) => b.page);
  expect(behind, 'blurred elements of the page behind the modal').toEqual([]);
});

test('the modal composites no more than the fix left it: a bound from the layer tree', async ({ page }) => {
  await open(page, turn);
  const cdp = await page.context().newCDPSession(page);
  let layers: { width: number; height: number }[] = [];
  cdp.on('LayerTree.layerTreeDidChange', (e: { layers?: { width: number; height: number }[] }) => { if (e.layers) layers = e.layers; });
  await cdp.send('LayerTree.enable');
  await page.mouse.move(700, 500);
  await page.mouse.move(760, 520);
  await page.waitForTimeout(800);
  const area = layers.reduce((a, l) => a + l.width * l.height, 0) / 1e6;
  /* Measured at 1440: main 75 layers and 52 Mpx (no haze, no blur); this branch before the fix 98 and 77; after it 87 layers (the area moves by several Mpx with the dialog's height from run to run, so only the count is held), the dozen more being the haze's own layers, which the page and the modal's window each draw (held, not removed: it stands under the dim). */
  console.log(`layers ${layers.length}, ${area.toFixed(1)} Mpx`);
  expect(layers.length, 'composited layers').toBeLessThanOrEqual(90);
});

/*
 * The owner's recording (#1505, Vivaldi on Windows 11, 3798 by 1896 physical pixels: 1899 by 948 at a pixel ratio of 2): rectangles of the dialog, its left column and the menu
 * bar's band vanished and came back, the look of a GPU tile manager over its memory budget. The layers that draw something are what it holds tiles for, so their area, in CSS
 * pixels (times 4 at this ratio), is held to what main's came to at this size: 45.2 million (181 million device pixels) with the Turn modal open. Before the page's
 * haze was hidden under a modal it was 53.2 (213), 8 million more, all of it the haze's layers and the top light's masks.
 * With the baked haze (#1510) it read 54.4 at steady state, the menu bar's four layers and the dialog's own window's four. The still masks stand still, as no compositor layers
 * (Smoke.tsx), and it reads 35.3 with 28 drawing layers (the first open of the flicker: e2e/modal-flicker.spec.ts).
 */
test.describe('at the owner\'s size and pixel ratio', () => {
  test.use({ viewport: { width: 1899, height: 948 }, deviceScaleFactor: 2 });

  test('the layers that draw come to no more area than main\'s did', async ({ page }) => {
    await open(page, turn);
    const cdp = await page.context().newCDPSession(page);
    let layers: { width: number; height: number; drawsContent: boolean }[] = [];
    cdp.on('LayerTree.layerTreeDidChange', (e: { layers?: typeof layers }) => { if (e.layers) layers = e.layers; });
    await cdp.send('LayerTree.enable');
    await page.mouse.move(700, 500);
    await page.mouse.move(760, 520);
    await page.waitForTimeout(800);
    const drawn = layers.filter((l) => l.drawsContent);
    const area = drawn.reduce((a, l) => a + l.width * l.height, 0) / 1e6;
    console.log(`drawing layers ${drawn.length}, ${area.toFixed(1)} Mpx (x4 at this ratio)`);
    expect(area, 'CSS Mpx of layers that draw').toBeLessThanOrEqual(46);
  });
});

/*
 * A modal over a windowed board (the board-window plan, Task 5): the desktop's haze is the page's layer, so it is held as a glass page's is, and
 * nothing in it blurs what is under it. The React picker, from a post, on the long thread, at 1920 by 1080.
 */
test.describe('a modal over a windowed board', () => {
  test.use({ viewport: { width: 1920, height: 1080 } });
  const picker = OVERLAYS.find((s) => s.name.startsWith('The React picker'))!;

  test('the desktop\'s haze is held and no blur sits on the desktop', async ({ page }) => {
    await open(page, picker);
    await expect(page.locator('.kb-desktop')).toHaveCount(1);
    await expect(page.locator('html')).toHaveAttribute('data-kb-smoke-held', '');
    await expect(page.locator('.kb-desktop .kb-smoke-layer').first()).toBeAttached({ timeout: 10_000 });
    const states = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.kb-desktop .kb-smoke-layer')].map((el) => {
      const cs = getComputedStyle(el);
      return { animation: cs.animationName, willChange: cs.willChange, held: el.closest('.kb-smoke-layers') !== null && getComputedStyle(el.closest('.kb-smoke-layers')!).visibility === 'hidden' };
    }));
    expect(states.filter((s) => s.animation !== 'none' || s.willChange !== 'auto'), 'desktop layers that move or are composited').toEqual([]);
    expect(states.filter((s) => !s.held), 'desktop layers not held').toEqual([]);
    expect((await blurred(page)).filter((b) => b.at.includes('kb-smoke') || b.at.includes('kb-desktop')), 'blurred elements of the desktop').toEqual([]);
  });
});
