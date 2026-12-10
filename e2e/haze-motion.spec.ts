import { readFileSync, writeFileSync } from 'node:fs';
import { buildSync } from 'esbuild';
import { expect, test, type Page } from '@playwright/test';
import { forceLoopOn } from './haze-motion-force.ts';
import { open } from './glass-screens.ts';

/**
 * The haze's loop, drawn (docs/plans/2026-12-10-haze-motion-plan.md, Tasks 5, 7, 8 and 10). The loop is forced on (e2e/haze-motion-force.ts): the runner has no
 * GPU and no AV1 hardware, and every other spec keeps the still haze.
 *
 *  - Task 5: the loop's frame 0, drawn by engine/ui/glass/motion-gl.ts in the `page` recipe, is 2a's still composite of the same recipe. The still is the
 *    Settings page's smoke at 1920 by 960, the class the loop is drawn for (instances/divided-world/ui/haze-motion/manifest.json), with its drift stopped and
 *    the top light's veil as the page draws it, over the ground it stands on; the loop's canvas draws that envelope itself (one canvas cannot sit between the veil and the
 *    floor layers), so the veil is taken away in the loop's shot and the region is given the page's top light. The loop's own frame 0 is not the still mask to the
 *    pixel: the encoder takes up to ~22/255 at a few sharp edges (the open question on the guard, #1522), so the comparison reads the mean and the 99.9th
 *    percentile, and prints the largest.
 *
 * The page's own scripts are not changed to draw: the spec bundles the engine's modules (the controller and the draw) and runs them in the page, so what is
 * tested is the code as it is, in a browser, through the browser's own video decoder.
 */
test.use({ bypassCSP: true, deviceScaleFactor: 1, viewport: { width: 1920, height: 960 } });

const ROOT = new URL('../', import.meta.url).pathname;
const GLASS = JSON.parse(readFileSync(new URL('../instances/divided-world/ui/glass.json', import.meta.url), 'utf8')) as {
  smoke: { field: { layers: { max: number; lit: string }[]; lights: { top: { at: number; spread: number } } }; recipes: Record<string, { colors: { color: string; opacity: number }[] }> };
};
const MANIFEST = JSON.parse(readFileSync(new URL('../instances/divided-world/ui/haze-motion/manifest.json', import.meta.url), 'utf8')) as { wide: { file: string; seconds: number; fps: number; width: number; height: number; view: { width: number; height: number }; layers: { rect: object; view: object }[] } };
const LOOP = readFileSync(process.env.KB_LOOP ?? new URL('../instances/divided-world/ui/haze-motion/wide.av1.webm', import.meta.url));

/** The engine's controller and draw, bundled for the page. */
const BUNDLE = buildSync({
  stdin: {
    contents: "import { hazeMotion } from './engine/ui/glass/haze-motion.ts'; import { createMotionGl } from './engine/ui/glass/motion-gl.ts'; (window as any).__kbMotion = { hazeMotion, createMotionGl };",
    resolveDir: ROOT,
    sourcefile: 'haze-motion-entry.ts',
    loader: 'ts',
  },
  bundle: true,
  write: false,
  format: 'iife',
  platform: 'browser',
  target: 'es2022',
  define: { 'process.env.NODE_ENV': '"production"' },
}).outputFiles[0]!.text;

/** The Settings page's still haze, as 2a draws it, at rest and bare: only the page's smoke (its ground and its layers) is shown. */
const STILL = `
  body * { visibility: hidden !important; }
  .kb-glass-page > .kb-smoke, .kb-glass-page > .kb-smoke * { visibility: visible !important; }
  .kb-glass-page > .kb-smoke .kb-smoke-calm { display: none !important; }
  .kb-smoke-layer { animation: none !important; transition: none !important; }
`;

async function stillComposite(page: Page): Promise<Buffer> {
  await open(page, { name: 'Settings', path: '/settings' });
  await page.waitForFunction(() => document.querySelector('.kb-glass-page > .kb-smoke .kb-smoke-layers')?.hasAttribute('data-kb-drawn') === true, null, { timeout: 30_000 });
  await page.evaluate(async () => {
    const urls = new Set([...document.querySelectorAll<HTMLElement>('.kb-smoke-layer')].map((el) => /url\("?([^")]+)"?\)/u.exec(el.style.getPropertyValue('--kb-field-mask'))?.[1]).filter((u): u is string => !!u));
    await Promise.all([...urls].map(async (src) => { const img = new Image(); img.src = src; await img.decode().catch(() => undefined); }));
  });
  await page.addStyleTag({ content: STILL });
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  return page.screenshot();
}

/** Brings the loop up through the controller (so the forcing is what lets it play), and answers when its video holds frame 0. */
async function loopReady(page: Page): Promise<void> {
  await page.addScriptTag({ content: BUNDLE });
  await page.evaluate(async ({ b64, wide }) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const src = URL.createObjectURL(new Blob([bytes], { type: 'video/webm' }));
    const m = (window as unknown as { __kbMotion: { hazeMotion(): { request(m: unknown, level: string): void; status(): string; onStatus(l: () => void): () => void } } }).__kbMotion.hazeMotion();
    m.request({ wide: { ...wide, src } }, 'full');
    await new Promise<void>((resolve, reject) => {
      const stop = m.onStatus(() => { if (m.status() === 'ready') { stop(); resolve(); } else if (m.status() === 'failed' || m.status() === 'still') { stop(); reject(new Error(`the loop is ${m.status()}`)); } });
      setTimeout(() => reject(new Error(`the loop did not come up: ${m.status()}`)), 25_000);
    });
  }, { b64: LOOP.toString('base64'), wide: { ...MANIFEST.wide, src: '' } });
}

interface Diff { readonly max: number; readonly mean: number; readonly p999: number }

/** The two screenshots' channel differences (0 to 255), read through a canvas in the page. */
async function compare(page: Page, a: Buffer, b: Buffer): Promise<Diff> {
  return page.evaluate(async ([x, y]) => {
    const pixels = async (b64: string) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      const ctx = c.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(img, 0, 0);
      return ctx.getImageData(0, 0, c.width, c.height).data;
    };
    const [pa, pb] = [await pixels(x!), await pixels(y!)];
    const hist = new Array<number>(256).fill(0);
    let sum = 0, n = 0, max = 0;
    for (let i = 0; i < pa.length; i += 4) for (let k = 0; k < 3; k++) { const d = Math.abs(pa[i + k]! - pb[i + k]!); hist[d]!++; sum += d; n++; if (d > max) max = d; }
    let acc = 0, p999 = 0;
    for (let d = 0; d < 256; d++) { acc += hist[d]!; if (acc >= n * 0.999) { p999 = d; break; } }
    return { max, mean: sum / n, p999 };
  }, [a.toString('base64'), b.toString('base64')] as const);
}

test('the loop\'s frame 0 in the page recipe is 2a\'s still composite of the same recipe', async ({ page }) => {
  await forceLoopOn(page);
  /* The page's own smoke would fetch the loop too, and draw it over the still this test compares with; this test draws the loop itself, from a blob. */
  await page.route('**/*.webm', (route) => route.abort());
  const still = await stillComposite(page);
  await loopReady(page);
  /* The still layers go and the loop's canvas stands over the same ground; one canvas, the window's size, one region. */
  await page.addStyleTag({ content: '.kb-glass-page > .kb-smoke .kb-smoke-layer { visibility: hidden !important; } .kb-smoke-top::after { display: none !important; } #kb-loop-test { position: fixed; inset: 0; width: 100vw; height: 100vh; z-index: 9; visibility: visible !important; pointer-events: none; }' });
  const drawn = await page.evaluate(({ layers, colors, top }) => {
    const { hazeMotion, createMotionGl } = (window as unknown as { __kbMotion: { hazeMotion(): { video(): HTMLVideoElement | null; motion(): unknown }; createMotionGl(c: HTMLCanvasElement): { draw(f: unknown, m: unknown, l: unknown, r: unknown): unknown } | null } }).__kbMotion;
    const m = hazeMotion();
    const video = m.video();
    if (!video || video.readyState < 2 || video.currentTime !== 0) return `the video is not at frame 0 (readyState ${video?.readyState}, time ${video?.currentTime})`;
    const canvas = document.createElement('canvas');
    canvas.id = 'kb-loop-test';
    canvas.width = innerWidth; canvas.height = innerHeight;
    document.body.append(canvas);
    const gl = createMotionGl(canvas);
    if (!gl) return 'no WebGL context';
    const win = { x: 0, y: 0, width: canvas.width, height: canvas.height };
    gl.draw(video, m.motion(), layers, [{ id: 'page', rect: win, window: win, colors, top }]);
    return 'drawn';
  }, { layers: GLASS.smoke.field.layers, colors: GLASS.smoke.recipes['page']!.colors, top: GLASS.smoke.field.lights.top });
  expect(drawn).toBe('drawn');
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  const loop = await page.screenshot();
  if (process.env.KB_HAZE_DUMP) { writeFileSync(`${process.env.KB_HAZE_DUMP}/still.png`, still); writeFileSync(`${process.env.KB_HAZE_DUMP}/loop.png`, loop); }
  const diff = await compare(page, still, loop);
  console.log(`frame 0, loop against still, page recipe: max ${diff.max}/255, 99.9th percentile ${diff.p999}/255, mean ${diff.mean.toFixed(4)}/255`);
  expect(diff.p999, '99.9th percentile of the difference ').toBeLessThanOrEqual(6);
  expect(diff.mean, 'mean difference').toBeLessThanOrEqual(1);
});

/**
 * Task 7: the glass page and its menu bar, as the app draws them. The app's own controller brings the loop up (forced on, as above), the page's smoke draws a
 * canvas as large as the viewport and the menu bar's smoke draws one its own size, both from the one video; the video is stopped at frame 0 and each region's
 * pixels are compared with 2a's still composite of the same recipe (the Settings page, the menu bar's surface and the page's the same `page` recipe), the
 * region's own clip of a screenshot with only the smokes shown. Why two canvases and not one: the bar stands over the page's text, which scrolls under it, and
 * its opaque ground has to hide that text, so its haze is drawn above its ground and the page's below the page's text; one element cannot be both.
 */
const SMOKES_ONLY = `
  body * { visibility: hidden !important; }
  .kb-glass-page > .kb-smoke, .kb-glass-page > .kb-smoke *, .kb-glass-menu > .kb-smoke, .kb-glass-menu > .kb-smoke * { visibility: visible !important; }
  .kb-smoke-calm { display: none !important; }
  .kb-smoke-layer { animation: none !important; transition: none !important; }
  .kb-smoke-motion { animation: none !important; }
`;

async function regions(page: Page): Promise<{ bar: { x: number; y: number; width: number; height: number }; below: { x: number; y: number; width: number; height: number } }> {
  const bar = await page.locator('.kb-glass-menu').boundingBox();
  if (!bar) throw new Error('no menu bar');
  const y = Math.ceil(bar.y + bar.height);
  return { bar: { x: 0, y: Math.floor(bar.y), width: 1920, height: Math.floor(bar.height) - 1 }, below: { x: 0, y: y + 1, width: 1920, height: 960 - y - 1 } };
}

test('a glass page and its menu bar draw the loop, one canvas for the page and one for the bar, each region its recipe\'s still at frame 0', async ({ page, context }) => {
  /* 2a's still: a page that was never given the loop. */
  await open(page, { name: 'Settings', path: '/settings' });
  await page.waitForFunction(() => document.querySelectorAll('.kb-smoke-layers[data-kb-drawn]').length >= 2, null, { timeout: 30_000 });
  await page.evaluate(async () => {
    const urls = new Set([...document.querySelectorAll<HTMLElement>('.kb-smoke-layer')].map((el) => /url\("?([^")]+)"?\)/u.exec(el.style.getPropertyValue('--kb-field-mask'))?.[1]).filter((u): u is string => !!u));
    await Promise.all([...urls].map(async (src) => { const img = new Image(); img.src = src; await img.decode().catch(() => undefined); }));
  });
  await page.addStyleTag({ content: SMOKES_ONLY });
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  const at = await regions(page);
  const stillBar = await page.screenshot({ clip: at.bar });
  const stillPage = await page.screenshot({ clip: at.below });

  /* The same page with the loop forced on: the app's own controller fetches the loop at idle and the smokes fade it in. */
  const moving = await context.newPage();
  await forceLoopOn(moving);
  await moving.addInitScript(() => {
    const play = HTMLVideoElement.prototype.play;
    HTMLVideoElement.prototype.play = function (this: HTMLVideoElement) { (window as unknown as { __kbVideo: HTMLVideoElement }).__kbVideo = this; return play.call(this); };
  });
  await open(moving, { name: 'Settings', path: '/settings' });
  await moving.waitForFunction(() => document.querySelectorAll('canvas.kb-smoke-motion-canvas').length === 2, null, { timeout: 40_000 });
  /* Once the fade has run, the still masks are not drawn. */
  await moving.waitForFunction(() => document.querySelectorAll('.kb-smoke-layer').length === 0, null, { timeout: 10_000 });
  const sizes = await moving.evaluate(() => [...document.querySelectorAll<HTMLCanvasElement>('canvas.kb-smoke-motion-canvas')].map((c) => ({ w: c.width, h: c.height, inBar: !!c.closest('.kb-glass-menu') })));
  expect(sizes.filter((s) => !s.inBar), 'the page draws one canvas the size of the viewport').toEqual([{ w: 1920, h: 960, inBar: false }]);
  expect(sizes.filter((s) => s.inBar), 'the bar draws one its own size').toHaveLength(1);
  expect(sizes.find((s) => s.inBar)!.h).toBeLessThan(200);
  /* Frame 0: stop the video there; the seek presents the frame, which each canvas is told and draws. */
  await moving.evaluate(async () => {
    const v = (window as unknown as { __kbVideo: HTMLVideoElement }).__kbVideo;
    v.pause();
    const shown = new Promise<void>((done) => v.requestVideoFrameCallback(() => done()));
    await new Promise<void>((done) => { v.addEventListener('seeked', () => done(), { once: true }); v.currentTime = 0; });
    await shown;
  });
  await moving.waitForTimeout(700);
  await moving.addStyleTag({ content: SMOKES_ONLY });
  await moving.waitForTimeout(200);
  const loopBar = await moving.screenshot({ clip: at.bar });
  const loopPage = await moving.screenshot({ clip: at.below });
  if (process.env.KB_HAZE_DUMP) { writeFileSync(`${process.env.KB_HAZE_DUMP}/still-page.png`, stillPage); writeFileSync(`${process.env.KB_HAZE_DUMP}/loop-page.png`, loopPage); writeFileSync(`${process.env.KB_HAZE_DUMP}/still-bar.png`, stillBar); writeFileSync(`${process.env.KB_HAZE_DUMP}/loop-bar.png`, loopBar); }
  for (const [name, a, b] of [['page', stillPage, loopPage], ['menu bar', stillBar, loopBar]] as const) {
    const diff = await compare(moving, a, b);
    console.log(`frame 0, ${name} region, loop against still: max ${diff.max}/255, 99.9th percentile ${diff.p999}/255, mean ${diff.mean.toFixed(4)}/255`);
    expect(diff.p999, `${name}: 99.9th percentile`).toBeLessThanOrEqual(6);
    expect(diff.mean, `${name}: mean`).toBeLessThanOrEqual(1);
  }
});
