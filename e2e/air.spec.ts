import { readFileSync } from 'node:fs';
import { chromium, expect, test, type Page } from '@playwright/test';
import { open } from './glass-screens.ts';
import { settled } from './settled.ts';

/**
 * The air, drawn (docs/plans/2026-12-03-glass-look-plan.md, Task 2; the glass language design, sections 3 and 4): the field of haze a
 * glass page stands on, read from a real draw. The page is the Settings page, whose surface is the `page` recipe; it is read at full
 * smoke, at 1440 by 900 under reduced motion, with everything but the smoke hidden and its calms taken away, so what is measured is the
 * haze itself and not the words, the panes or the regions behind them.
 *
 *  - the content's band is the dark one: the brightest pixel in the middle third of the height is darker than the brightest in the top
 *    sixth and in the bottom sixth, the two lights' places;
 *  - the cap holds on a real draw: no pixel is brighter than the surface's `worst` in e2e/glass-ceilings.json, which tools/check-glass-contrast.mjs
 *    works out from each layer's `max`;
 *  - the haze is drawn from its seed: two loads give the same pixels;
 *  - the haze is an image the build baked (#1510): no WebGL context is made for it, in the page or in a worker, and with WebGL switched off at launch the
 *    layers are drawn all the same.
 *
 * It sets the site's policy aside (a style is put into the page), as e2e/glass-text.spec.ts does.
 */
test.use({ bypassCSP: true, reducedMotion: 'reduce', deviceScaleFactor: 1, viewport: { width: 1440, height: 900 } });

const CEILINGS = (JSON.parse(readFileSync(new URL('./glass-ceilings.json', import.meta.url), 'utf8')) as { 'divided-world': { surfaces: Record<string, { worst: number }> } })['divided-world'].surfaces;
const SETTINGS = { name: 'Settings', path: '/settings' } as const;

/** Everything but the page's own smoke is hidden, and its calms taken away. */
const BARE = `
  body * { visibility: hidden !important; }
  .kb-glass-page > .kb-smoke, .kb-glass-page > .kb-smoke * { visibility: visible !important; }
  .kb-glass-page > .kb-smoke .kb-smoke-calm { display: none !important; }
`;

async function air(page: Page): Promise<void> {
  await open(page, SETTINGS);
  {
    /* Every layer's mask has decoded (the mark says so), and the images are decoded here too, so the next frame paints them. */
    await page.waitForFunction(() => document.querySelector('.kb-glass-page > .kb-smoke .kb-smoke-layers')?.hasAttribute('data-kb-drawn') === true, null, { timeout: 30_000 });
    await page.evaluate(async () => {
      const urls = new Set([...document.querySelectorAll<HTMLElement>('.kb-smoke-layer')].map((el) => /url\("?([^")]+)"?\)/u.exec(el.style.getPropertyValue('--kb-field-mask'))?.[1]).filter((u): u is string => !!u));
      await Promise.all([...urls].map(async (src) => { const img = new Image(); img.src = src; await img.decode().catch(() => undefined); }));
    });
  }
  await page.addStyleTag({ content: BARE });
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
}

interface Reading { readonly top: number; readonly middle: number; readonly bottom: number; readonly brightest: number; readonly checksum: number; readonly ground: number }

/** A screenshot's pixels, read through a canvas in the page (the repository carries no PNG decoder): the brightest relative luminance in the top sixth, the middle third and the bottom sixth, and a checksum of every byte. */
async function read(page: Page, png: Buffer): Promise<Reading> {
  return page.evaluate(async (b64): Promise<Reading> => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0);
    const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const lin = (v: number) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
    const lum = (i: number) => 0.2126 * lin(data[i]!) + 0.7152 * lin(data[i + 1]!) + 0.0722 * lin(data[i + 2]!);
    let top = 0, middle = 0, bottom = 0, checksum = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        const l = lum(i);
        if (y < height / 6) top = Math.max(top, l);
        else if (y >= height / 3 && y < (2 * height) / 3) middle = Math.max(middle, l);
        else if (y >= (5 * height) / 6) bottom = Math.max(bottom, l);
        checksum = (checksum * 31 + data[i]! * 3 + data[i + 1]! * 5 + data[i + 2]!) % 2_147_483_647;
      }
    }
    return { top, middle, bottom, brightest: Math.max(top, middle, bottom), checksum, ground: lum(0) };
  }, png.toString('base64'));
}

test('the content\'s band is the dark one: the lights are at the top and the foot', async ({ page }) => {
  await air(page);
  const r = await read(page, await page.screenshot());
  expect(r.top, 'the top light draws haze').toBeGreaterThan(r.ground);
  expect(r.middle, 'the middle third is darker than the top sixth').toBeLessThan(r.top);
  expect(r.middle, 'and darker than the bottom sixth').toBeLessThan(r.bottom);
  /* Darker by a wide margin: what rises above the ground in the middle is under half of what rises in either light's band. */
  expect(r.middle - r.ground, 'by a wide margin').toBeLessThan(0.5 * (Math.min(r.top, r.bottom) - r.ground));
});

test('no pixel is brighter than the surface\'s worst: the layers\' cap holds on a real draw', async ({ page }) => {
  await air(page);
  const r = await read(page, await page.screenshot());
  /* One level of an 8-bit channel is the most a rounded pixel can be over the model's. */
  expect(r.brightest).toBeLessThanOrEqual(CEILINGS.settings!.worst + 0.002);
});

test('two loads give the same pixels: the haze is drawn from its seed', async ({ page }) => {
  await air(page);
  const first = await read(page, await page.screenshot());
  await air(page);
  const second = await read(page, await page.screenshot());
  expect(second.checksum).toBe(first.checksum);
  expect(first.brightest).toBeGreaterThan(first.ground);
});

/*
 * The haze is baked when the site is built (#1510; engine/ui/glass/field.ts): the browser decodes an image, and the page draws no WebGL for it. What would be a
 * context made for it is recorded from the first script of the page: a `getContext` on a canvas element or an OffscreenCanvas, and a Worker started. The page the
 * test reads is the Settings page, which draws nothing else on a canvas, so any context is the haze's. With the browser's flag (`--disable-3d-apis`) WebGL is off
 * for the page's canvas elements, and the haze is drawn all the same.
 */
const RECORD_CONTEXTS = `
  window.__contexts = [];
  window.__workers = 0;
  for (const C of [window.HTMLCanvasElement, window.OffscreenCanvas]) {
    if (!C) continue;
    const real = C.prototype.getContext;
    C.prototype.getContext = function (kind, ...rest) { window.__contexts.push(String(kind)); return real.call(this, kind, ...rest); };
  }
  const RealWorker = window.Worker;
  window.Worker = class extends RealWorker { constructor(...args) { window.__workers++; super(...args); } };`;

test('no WebGL context is made for the haze, and no worker is started: the page decodes an image', async ({ page }) => {
  await page.context().addInitScript(RECORD_CONTEXTS);
  await air(page);
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => (window as unknown as { __contexts: string[] }).__contexts.filter((k) => /webgl/u.test(k)))).toEqual([]);
  expect(await page.evaluate(() => (window as unknown as { __workers: number }).__workers)).toBe(0);
  expect(await page.locator('.kb-glass-page > .kb-smoke .kb-smoke-layers[data-kb-drawn]').count()).toBe(1);
  expect(await page.locator('.kb-glass-page > .kb-smoke .kb-smoke-layer').count()).toBeGreaterThan(0);
});

test('each baked mask is fetched once: the decode the engine waits on and the layer\'s mask-image share one request', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (r) => { if (/\/(?:wide|narrow)-\d+x\d+-\dx-\d-[\w-]+\.webp$/u.test(r.url())) asked.push(r.url()); });
  await open(page, SETTINGS);
  await page.waitForFunction(() => document.querySelector('.kb-glass-page > .kb-smoke .kb-smoke-layers')?.hasAttribute('data-kb-drawn') === true, null, { timeout: 30_000 });
  await page.waitForTimeout(1500);
  expect(asked.length, 'the page asked for the haze').toBeGreaterThan(0);
  expect(asked.length, 'one request for each image').toBe(new Set(asked).size);
});

test('with WebGL off at launch, the haze is drawn all the same, and no context is asked for', async ({ baseURL }) => {
  const browser = await chromium.launch({ args: ['--disable-gpu', '--disable-3d-apis', '--font-render-hinting=none', '--disable-lcd-text', '--force-color-profile=srgb'] });
  try {
    const context = await browser.newContext({ baseURL, bypassCSP: true, reducedMotion: 'reduce', deviceScaleFactor: 1, viewport: { width: 1440, height: 900 } });
    await context.addInitScript(RECORD_CONTEXTS);
    const page = await context.newPage();
    expect(await page.evaluate(() => document.createElement('canvas').getContext('webgl') === null), 'this browser has no WebGL').toBe(true);
    /* The probe above is the test's own ask: the record starts after it. */
    await page.evaluate(() => { (window as unknown as { __contexts: string[] }).__contexts = []; });
    await air(page);
    await page.waitForTimeout(1500);
    expect(await page.evaluate(() => (window as unknown as { __contexts: string[] }).__contexts.filter((k) => /webgl/u.test(k)))).toEqual([]);
    const r = await read(page, await page.screenshot());
    expect(r.brightest, 'the haze is drawn: some pixel is above the ground').toBeGreaterThan(r.ground);
  } finally {
    await browser.close();
  }
});
