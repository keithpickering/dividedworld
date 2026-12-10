import { expect, test } from '@playwright/test';
import { OVERLAYS, open } from './glass-screens.ts';

/**
 * What a modal costs the compositor (#1505: heavy flicker behind and inside the Turn modal, Windows 11, Vivaldi, GPU compositing: whole layers dropped out and came back).
 * Every `backdrop-filter` is a surface of its own that reads what is under it, so a blurred pane inside a blurred modal, and every blurred pane of the page behind the
 * modal's dim, are surfaces stacked on one another over a drifting haze. Under a modal the haze holds (engine/ui/glass/smoke-hold.ts), the page behind it keeps its fill
 * and no blur, and inside the modal's own frame only the frame blurs. The Turn modal, from My characters, is the owner's case.
 */
test.use({ bypassCSP: true, reducedMotion: 'no-preference', viewport: { width: 1440, height: 900 } });

const turn = OVERLAYS.find((s) => s.name.startsWith('The Turn modal'))!;

/** The elements that blur what is behind them, by where they stand. */
const blurred = (page: import('@playwright/test').Page) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('*')]
  .filter((el) => (getComputedStyle(el).backdropFilter || 'none') !== 'none')
  .map((el) => ({ at: `${el.tagName.toLowerCase()}.${String(el.className).split(' ').slice(0, 3).join('.')}`, inDialog: el.closest('.kb-glass-dialog') !== null, ownFace: el.matches('.kb-glass-dialog > .kb-glass-pane-face'), page: el.closest('.kb-glass-page') !== null })));

test('the haze is held while the Turn modal is open', async ({ page }) => {
  await open(page, turn);
  await expect(page.locator('html')).toHaveAttribute('data-kb-smoke-held', '');
  /* The haze is a baked image the layers are drawn from once it has decoded (field.ts), so the layers may come after the modal. */
  await expect(page.locator('.kb-smoke-layer').first()).toBeAttached({ timeout: 10_000 });
  const states = await page.evaluate(() => [...document.querySelectorAll('.kb-smoke-layer')].map((el) => getComputedStyle(el).animationPlayState));
  expect(states.length).toBeGreaterThan(0);
  expect(states.filter((s) => s !== 'paused'), 'layers still drifting').toEqual([]);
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
  /* Measured at 1440: main 75 layers and 52 Mpx (no haze, no blur); this branch before the fix 98 and 77; after it 87 layers (the area moves by several Mpx with the dialog's height from run to run, so only the count is held), the dozen more being the haze's own layers, which the page and the modal's window each draw (held, not removed: it stays where it was under the dim). */
  console.log(`layers ${layers.length}, ${area.toFixed(1)} Mpx`);
  expect(layers.length, 'composited layers').toBeLessThanOrEqual(90);
});

/*
 * The owner's recording (#1505, Vivaldi on Windows 11, 3798 by 1896 physical pixels: 1899 by 948 at a pixel ratio of 2): rectangles of the dialog, its left column and the menu
 * bar's band vanished and came back, the look of a GPU tile manager over its memory budget. The layers that draw something are what it holds tiles for, so their area, in CSS
 * pixels (times 4 at this ratio), is held to what main's came to at this size: 45.2 million (181 million device pixels) with the Turn modal open. Before the page's
 * haze was hidden under a modal it was 53.2 (213), 8 million more, all of it the haze's layers and the top light's masks.
 * With the baked haze (#1510) it read 54.4 at steady state, the menu bar's four layers and the dialog's own window's four. Held layers are drawn still, as no compositor layers
 * (smoke-hold.ts), and it reads 35.3 with 28 drawing layers (the first open of the flicker: e2e/modal-flicker.spec.ts).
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
 * A held layer stands where the drift was without the animation (engine/ui/glass/smoke-hold.ts, `driftOffset`), so that the layers are not compositor layers while a modal is open.
 * The frame it stands at is the animation's own: a layer of the page's drift, paused at a phase with a negative delay, is where the function says it is.
 */
test('a held layer stands exactly where the drift\'s animation stands at that phase', async ({ page }) => {
  await open(page, turn);
  const cases = [[28, 120], [40, 90], [60, 60], [90, 40]].flatMap(([seconds, travel]) => [0, 1, 3.5, seconds! / 2, seconds! - 0.25, seconds!, seconds! + 2, 1.5 * seconds!, 2 * seconds! - 1, 7 * seconds! + 5].map((phase) => ({ seconds: seconds!, travel: travel!, phase })));
  const stood = await page.evaluate((cs) => cs.map(({ seconds, travel, phase }) => {
    const probe = document.createElement('div');
    /* The layer's own animation (base.css), on an element that is not held. */
    probe.setAttribute('style', `--kb-field-travel:${travel}px;animation:kb-field-drift ${seconds}s ease-in-out -${phase}s infinite alternate paused;position:fixed;left:0;top:0;width:10px;height:10px`);
    document.body.append(probe);
    const t = new DOMMatrix(getComputedStyle(probe).transform).m41;
    probe.remove();
    return t;
  }), cases);
  const { driftOffset } = await import('../engine/ui/glass/smoke-hold.ts');
  cases.forEach((c, i) => {
    expect(-driftOffset(c.seconds, c.travel, c.phase), `${c.seconds}s, ${c.travel}px at ${c.phase}s`).toBeCloseTo(stood[i]!, 1);
  });
});
