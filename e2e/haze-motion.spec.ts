import { readFileSync, writeFileSync } from 'node:fs';
import { buildSync } from 'esbuild';
import { expect, test, type Page } from '@playwright/test';
import { forceLoopOn } from './haze-motion-force.ts';
import { OVERLAYS, open } from './glass-screens.ts';
import { topEnvelope } from '../engine/ui/glass/motion-gl.ts';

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
 *  - Task 8: the windows over glass draw their own canvases, the part of the same frame their place covers: a float (the story e2e/float-over-page.board.stories.tsx, a
 *    popover over a glass page, which the boards' own pages, where the Lens stands, are not), the Turn modal's panel. Each canvas says the frame it last drew on its
 *    element, `data-kb-motion-frame` (MotionCanvas.tsx, for this spec), so the tests can say "in step" and "drew nothing new". The Review focus's two: no GL context
 *    outlives its window (`window.__kbGl`, the force helper's count), and #1505's composited-area bound (modal-layers.spec.ts) holds with the loop on.
 *
 * The page's own scripts are not changed to draw: the spec bundles the engine's modules (the controller and the draw) and runs them in the page, so what is
 * tested is the code as it is, in a browser, through the browser's own video decoder.
 */
test.use({ bypassCSP: true, deviceScaleFactor: 1, viewport: { width: 1920, height: 960 } });

const ROOT = new URL('../', import.meta.url).pathname;
const GLASS = JSON.parse(readFileSync(new URL('../instances/divided-world/ui/glass.json', import.meta.url), 'utf8')) as {
  smoke: { field: { layers: { max: number; lit: string }[]; lights: { top: { at: number; spread: number } } }; recipes: Record<string, { colors: { color: string; opacity: number }[] }> };
};
const MANIFEST = JSON.parse(readFileSync(new URL('../instances/divided-world/ui/haze-motion/manifest.json', import.meta.url), 'utf8')) as { wide: { sources: { name: string; codec: string; file: string; bytes: number }[]; seconds: number; fps: number; width: number; height: number; view: { width: number; height: number }; layers: { rect: object; view: object }[] } };
/** One of the wide loop's files (or the file `KB_LOOP` names, for every source), as the browser's own decoder is given it. */
const loopFile = (file: string): Buffer => readFileSync(process.env.KB_LOOP ?? new URL(`../instances/divided-world/ui/haze-motion/${file}`, import.meta.url));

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
async function loopReady(page: Page, source: (typeof MANIFEST.wide.sources)[number]): Promise<void> {
  await page.addScriptTag({ content: BUNDLE });
  await page.evaluate(async ({ b64, wide, codec }) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const src = URL.createObjectURL(new Blob([bytes], { type: 'video/webm' }));
    const m = (window as unknown as { __kbMotion: { hazeMotion(): { request(m: unknown, level: string): void; status(): string; onStatus(l: () => void): () => void } } }).__kbMotion.hazeMotion();
    m.request({ wide: { ...wide, sources: [{ src, codec, bitrate: 1 }] } }, 'full');
    await new Promise<void>((resolve, reject) => {
      const stop = m.onStatus(() => { if (m.status() === 'ready') { stop(); resolve(); } else if (m.status() === 'failed' || m.status() === 'still') { stop(); reject(new Error(`the loop is ${m.status()}`)); } });
      setTimeout(() => reject(new Error(`the loop did not come up: ${m.status()}`)), 25_000);
    });
  }, { b64: loopFile(source.file).toString('base64'), wide: MANIFEST.wide, codec: source.codec });
}

interface Diff { readonly max: number; readonly mean: number; readonly p999: number }

/** The two screenshots' channel differences (0 to 255), read through a canvas in the page; over `rows` (from, to) of them where that is given. */
async function compare(page: Page, a: Buffer, b: Buffer, rows?: readonly [number, number]): Promise<Diff> {
  return page.evaluate(async ([x, y, r]) => {
    const pixels = async (b64: string) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      const ctx = c.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(img, 0, 0);
      return { data: ctx.getImageData(0, 0, c.width, c.height).data, width: c.width };
    };
    const [pa, pb] = [await pixels(x!), await pixels(y!)];
    const from = r ? r[0] * pa.width * 4 : 0;
    const to = r ? Math.min(pa.data.length, r[1] * pa.width * 4) : pa.data.length;
    const hist = new Array<number>(256).fill(0);
    let sum = 0, n = 0, max = 0;
    for (let i = from; i < to; i += 4) for (let k = 0; k < 3; k++) { const d = Math.abs(pa.data[i + k]! - pb.data[i + k]!); hist[d]!++; sum += d; n++; if (d > max) max = d; }
    let acc = 0, p999 = 0;
    for (let d = 0; d < 256; d++) { acc += hist[d]!; if (acc >= n * 0.999) { p999 = d; break; } }
    return { max, mean: sum / n, p999 };
  }, [a.toString('base64'), b.toString('base64'), rows ?? null] as const);
}

/* Once for each file of the loop (the AV1 and the VP9), each through Chromium's own decoder; the force helper answers yes for every codec. */
for (const source of MANIFEST.wide.sources) test(`the loop's ${source.name} file's frame 0 in the page recipe is 2a's still composite of the same recipe`, async ({ page }) => {
  await forceLoopOn(page);
  /* The page's own smoke would fetch the loop too, and draw it over the still this test compares with; this test draws the loop itself, from a blob. */
  await page.route('**/*.webm', (route) => route.abort());
  const still = await stillComposite(page);
  await loopReady(page, source);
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

/*
 * The regions are clipped below the bar, and not the whole viewport, on purpose. A headless Chromium on SwiftShader leaves the bottom N rows of a fixed WebGL canvas out of a
 * screenshot whose rect takes in rows of an opaque sibling N pixels tall laid over the canvas's top (the bar: its canvas's own pixels, read back, are complete and right).
 * It is the compositor's occlusion of a texture layer, not the draw: a page of 15 lines, a fixed WebGL canvas under a sticky opaque bar, shows it with none of this code, and
 * a bar a hair translucent, or a 2d canvas for the page, does not. A clip that starts below the bar is not affected.
 */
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
  /* The page's canvas and the bar's, and no more: counted, so a window that draws none (or a third) fails on the number. */
  await expect.poll(() => moving.locator('canvas.kb-smoke-motion-canvas').count(), { message: 'the canvases the loop is drawn on', timeout: 40_000 }).toBe(2);
  /* Once the fade has run, the still masks are not drawn. */
  await expect.poll(() => moving.locator('.kb-smoke-layer').count(), { message: 'the still masks left under the loop', timeout: 10_000 }).toBe(0);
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

/**
 * The draw's own arithmetic, on a frame the test makes (the plan's Task 5 review). A frame of 8 by 4 holds two bands of 8 by 2, each one gray value; a canvas of 100 by 2
 * is one region whose window is all of it. The pixels are read back right after the draw (the context does not preserve its buffer).
 */
interface SyntheticDraw { readonly pixels: readonly (readonly number[])[]; readonly texImage2D: number; readonly texSubImage2D: number }

async function drawSynthetic(page: Page, o: {
  readonly values: readonly [number, number];
  readonly layers: readonly { max: number; lit: 'top' | 'floor' }[];
  readonly colors: readonly ({ color: string; opacity: number } | undefined)[];
  readonly top?: { at: number; spread: number };
  readonly draws?: number;
  /** The frame's width at each draw (8 where not given): the loop switching to its narrow source is a frame of another size. */
  readonly widths?: readonly number[];
  readonly xs: readonly number[];
}): Promise<SyntheticDraw> {
  await page.setContent('<body></body>');
  await page.addScriptTag({ content: BUNDLE });
  return page.evaluate((arg) => {
    const { createMotionGl } = (window as unknown as { __kbMotion: { createMotionGl(c: HTMLCanvasElement): { draw(f: unknown, m: unknown, l: unknown, r: unknown): unknown } | null } }).__kbMotion;
    const framed = (w: number) => {
      const frame = document.createElement('canvas');
      frame.width = w; frame.height = 4;
      const f2d = frame.getContext('2d')!;
      arg.values.forEach((v, i) => { f2d.fillStyle = `rgb(${v},${v},${v})`; f2d.fillRect(0, i * 2, w, 2); });
      const motion = { sources: [{ src: 'x', codec: 'av01.0.08M.08', bitrate: 1 }], seconds: 1, fps: 1, width: w, height: 4, view: { width: w, height: 2 }, layers: [0, 1].map((i) => ({ rect: { x: 0, y: i * 2, width: w, height: 2 }, view: { y: 0, height: 2 } })) };
      return { frame, motion };
    };
    const canvas = document.createElement('canvas');
    canvas.width = 100; canvas.height = 2;
    document.body.append(canvas);
    const gl = createMotionGl(canvas);
    if (!gl) throw new Error('no WebGL context');
    const raw = canvas.getContext('webgl') as WebGLRenderingContext;
    let texImage2D = 0, texSubImage2D = 0;
    const ti = raw.texImage2D.bind(raw), ts = raw.texSubImage2D.bind(raw);
    (raw as unknown as { texImage2D: unknown }).texImage2D = (...a: unknown[]) => { texImage2D++; return (ti as (...x: unknown[]) => void)(...a); };
    (raw as unknown as { texSubImage2D: unknown }).texSubImage2D = (...a: unknown[]) => { texSubImage2D++; return (ts as (...x: unknown[]) => void)(...a); };
    const win = { x: 0, y: 0, width: 100, height: 2 };
    let pixels: number[][] = [];
    for (let n = 0; n < (arg.draws ?? 1); n++) {
      const { frame, motion } = framed(arg.widths?.[n] ?? 8);
      gl.draw(frame, motion, arg.layers, [{ id: 'r', rect: win, window: win, colors: arg.colors, ...(arg.top ? { top: arg.top } : {}) }]);
      pixels = arg.xs.map((x) => { const p = new Uint8Array(4); raw.readPixels(x, 0, 1, 1, raw.RGBA, raw.UNSIGNED_BYTE, p); return [...p]; });
    }
    return { pixels, texImage2D, texSubImage2D };
  }, o);
}

const hex = (c: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255) as [number, number, number];

test('two layers lit from the top are composited, then the envelope is applied once to the group, as 2a\'s veil does', async ({ page }) => {
  const top = { at: 0.5, spread: 0.4 };
  const colors = [{ color: '#ff4000', opacity: 0.8 }, { color: '#2060ff', opacity: 0.6 }];
  const values = [200, 128] as const;
  const xs = [30, 45, 50, 62, 75, 82];
  const { pixels } = await drawSynthetic(page, { values, layers: [{ max: 1, lit: 'top' }, { max: 1, lit: 'top' }], colors, top, xs });
  xs.forEach((x, k) => {
    const E = topEnvelope((x + 0.5) / 100, top);
    /* Each layer: its mask's alpha times the recipe's color at its opacity, premultiplied; the second over the first; the group scaled by E. */
    const s = colors.map((c, i) => { const a = (values[i]! / 255) * c.opacity; return { rgb: hex(c.color).map((v) => v * a), a }; });
    const group = { rgb: s[1]!.rgb.map((v, j) => v + s[0]!.rgb[j]! * (1 - s[1]!.a)), a: s[1]!.a + s[0]!.a * (1 - s[1]!.a) };
    const want = [...group.rgb, group.a].map((v) => v * E * 255);
    pixels[k]!.forEach((got, j) => expect(Math.abs(got - want[j]!), `x ${x} (envelope ${E.toFixed(3)}), channel ${j}: ${got} against ${want[j]!.toFixed(1)}`).toBeLessThanOrEqual(3));
  });
});

test('a layer\'s alpha never passes its cap, whatever the frame holds', async ({ page }) => {
  /* Both bands all white: the encoder's overshoot at its worst. Each layer alone (the other has no color): alpha is cap times opacity. */
  const layers = [{ max: 0.5, lit: 'floor' as const }, { max: 0.6, lit: 'floor' as const }];
  for (const [i, cap] of [[0, 0.5], [1, 0.6]] as const) {
    const colors = [0, 1].map((j) => (j === i ? { color: '#7829ff', opacity: 0.8 } : undefined));
    const { pixels } = await drawSynthetic(page, { values: [255, 255], layers, colors, xs: [10, 50, 90] });
    for (const p of pixels) expect(p[3]!, `layer ${i}'s alpha (cap ${cap} at opacity 0.8)`).toBeLessThanOrEqual(Math.round(cap * 0.8 * 255) + 1);
    expect(pixels[1]![3], `layer ${i} is drawn`).toBeGreaterThan(Math.round(cap * 0.8 * 255) - 3);
  }
});

test('a frame of the same size is written into the texture it has, not allocated again', async ({ page }) => {
  const { texImage2D, texSubImage2D } = await drawSynthetic(page, { values: [200, 128], layers: [{ max: 1, lit: 'floor' }, { max: 1, lit: 'floor' }], colors: [{ color: '#ff0000', opacity: 1 }, undefined], draws: 3, xs: [10] });
  expect(texImage2D, 'allocations over three draws').toBe(1);
  expect(texSubImage2D, 'writes into it after the first').toBe(2);
});

test('a frame of another size (the loop switching to its narrow source) allocates the texture again, once, and is written into after', async ({ page }) => {
  const { texImage2D, texSubImage2D } = await drawSynthetic(page, { values: [200, 128], layers: [{ max: 1, lit: 'floor' }, { max: 1, lit: 'floor' }], colors: [{ color: '#ff0000', opacity: 1 }, undefined], draws: 4, widths: [8, 8, 6, 6], xs: [10] });
  expect(texImage2D, 'allocations over a wide frame twice and a narrow one twice').toBe(2);
  expect(texSubImage2D, 'writes into a texture of the size').toBe(2);
});

test('a lost context that is restored draws again, a group lit from the top included', async ({ page }) => {
  await page.setContent('<body></body>');
  await page.addScriptTag({ content: BUNDLE });
  const result = await page.evaluate(async () => {
    const { createMotionGl } = (window as unknown as { __kbMotion: { createMotionGl(c: HTMLCanvasElement): { draw(f: unknown, m: unknown, l: unknown, r: unknown): unknown } | null } }).__kbMotion;
    const frame = document.createElement('canvas');
    frame.width = 8; frame.height = 4;
    const f2d = frame.getContext('2d')!;
    f2d.fillStyle = '#fff'; f2d.fillRect(0, 0, 8, 4);
    const motion = { sources: [{ src: 'x', codec: 'av01.0.08M.08', bitrate: 1 }], seconds: 1, fps: 1, width: 8, height: 4, view: { width: 8, height: 2 }, layers: [0, 1].map((i) => ({ rect: { x: 0, y: i * 2, width: 8, height: 2 }, view: { y: 0, height: 2 } })) };
    const canvas = document.createElement('canvas');
    canvas.width = 100; canvas.height = 2;
    document.body.append(canvas);
    const gl = createMotionGl(canvas);
    if (!gl) return 'no WebGL context';
    const raw = canvas.getContext('webgl') as WebGLRenderingContext;
    const win = { x: 0, y: 0, width: 100, height: 2 };
    /* Two layers lit from the top and the light on the middle of the window: the group is what a restore must make again. */
    const regions = [{ id: 'r', rect: win, window: win, colors: [{ color: '#ff0000', opacity: 1 }, { color: '#0000ff', opacity: 1 }], top: { at: 0.5, spread: 0.4 } }];
    const layers = [{ max: 1, lit: 'top' }, { max: 1, lit: 'top' }];
    const alpha = () => { const p = new Uint8Array(4); raw.readPixels(50, 0, 1, 1, raw.RGBA, raw.UNSIGNED_BYTE, p); return p[3]!; };
    gl.draw(frame, motion, layers, regions);
    const before = alpha();
    const lose = raw.getExtension('WEBGL_lose_context')!;
    const lost = new Promise<void>((done) => canvas.addEventListener('webglcontextlost', () => done(), { once: true }));
    const restored = new Promise<void>((done) => canvas.addEventListener('webglcontextrestored', () => done(), { once: true }));
    lose.loseContext();
    await lost;
    /* A restore is allowed once the lost event's dispatch is over, not in the listener's own task. */
    await new Promise((done) => setTimeout(done, 50));
    lose.restoreContext();
    await restored;
    await new Promise((done) => setTimeout(done, 50));
    gl.draw(frame, motion, layers, regions);
    return { before, after: alpha() };
  });
  expect(result, 'the group is drawn before the loss').toMatchObject({ before: expect.any(Number) });
  const { before, after } = result as { before: number; after: number };
  expect(before, 'alpha at the light, before').toBeGreaterThan(250);
  expect(after, 'alpha at the light, after the restore').toBe(before);
});

/**
 * Task 8: the windows that stand over glass. The float is the story's (a popover docked over a glass page whose words run under it); the modal is the Turn modal from
 * My characters, as e2e/modal-layers.spec.ts opens it.
 */
const FLOAT_STORY = '/?fixture=boards&story=e2e-float-over-the-page--docked';
const PAGE_CANVAS = '.kb-glass-page > .kb-smoke canvas.kb-smoke-motion-canvas';
const FLOAT_CANVAS = '.kb-float canvas.kb-smoke-motion-canvas';
const turn = OVERLAYS.find((s) => s.name.startsWith('The Turn modal'))!;

/** Keeps the page's video where the spec can reach it (the app's own element, as the page's test above does). */
async function catchVideo(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const play = HTMLVideoElement.prototype.play;
    HTMLVideoElement.prototype.play = function (this: HTMLVideoElement) { (window as unknown as { __kbVideo: HTMLVideoElement }).__kbVideo = this; return play.call(this); };
  });
}

/** Stops the video at frame 0; the seek presents the frame, which each canvas is told and draws. */
async function stopAtFrameZero(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const v = (window as unknown as { __kbVideo: HTMLVideoElement }).__kbVideo;
    v.pause();
    const shown = new Promise<void>((done) => v.requestVideoFrameCallback(() => done()));
    await new Promise<void>((done) => { v.addEventListener('seeked', () => done(), { once: true }); v.currentTime = 0; });
    await shown;
  });
}

/** The frame a canvas last drew, as it says it on its element. */
const frameOf = (page: Page, selector: string) => page.locator(selector).first().getAttribute('data-kb-motion-frame');

/** Waits, for as long as the runner needs, until `selector`'s canvas has said `n` distinct frames: a count of frames and not a window of time, which a slow runner would shrink. */
async function framesDrawn(page: Page, selector: string, n: number, message: string): Promise<string[]> {
  const seen = new Set<string>();
  await expect.poll(async () => { const f = await frameOf(page, selector); if (f !== null) seen.add(f); return seen.size; }, { message, timeout: 60_000, intervals: [50] }).toBeGreaterThanOrEqual(n);
  return [...seen];
}

/** The canvas's own pixels (the context keeps them under `keepPixels`): the sum of its alpha, and the mean of its colors weighted by alpha, each channel 0 to 1. */
async function inkOf(page: Page, selector: string): Promise<{ alpha: number; mean: [number, number, number] }> {
  return page.locator(selector).first().evaluate((c: HTMLCanvasElement) => {
    const t = document.createElement('canvas');
    t.width = c.width; t.height = c.height;
    const x = t.getContext('2d', { willReadFrequently: true })!;
    x.drawImage(c, 0, 0);
    const d = x.getImageData(0, 0, t.width, t.height).data;
    let alpha = 0; const sum = [0, 0, 0];
    for (let i = 0; i < d.length; i += 4) { const a = d[i + 3]!; alpha += a; for (let k = 0; k < 3; k++) sum[k]! += d[i + k]! * a; }
    return { alpha, mean: alpha === 0 ? [0, 0, 0] : [sum[0]! / alpha / 255, sum[1]! / alpha / 255, sum[2]! / alpha / 255] };
  });
}

/** A recipe's mean ink: its layers' colors, each weighted by its opacity. */
function recipeInk(name: string): [number, number, number] {
  const colors = GLASS.smoke.recipes[name]!.colors;
  const total = colors.reduce((a, c) => a + c.opacity, 0);
  const sum = [0, 0, 0];
  for (const c of colors) { const [r, g, b] = hex(c.color); sum[0]! += r * c.opacity; sum[1]! += g * c.opacity; sum[2]! += b * c.opacity; }
  return [sum[0]! / total, sum[1]! / total, sum[2]! / total];
}
const distance = (u: readonly number[], v: readonly number[]) => Math.hypot(...u.map((n, k) => n - v[k]!));

test.describe('a popover over a glass page', () => {
  test.setTimeout(90_000);
  test('draws its own canvas as large as its box, in step with the page\'s, and the words under it do not show through the canvas', async ({ page }) => {
    await forceLoopOn(page, { keepPixels: true });
    await catchVideo(page);
    await page.goto(FLOAT_STORY);
    await expect.poll(() => page.locator(PAGE_CANVAS).count(), { message: 'the page draws the loop', timeout: 40_000 }).toBe(1);
    await page.getByRole('button', { name: 'Open the popover' }).click();
    const dialog = page.getByRole('dialog', { name: 'A popover' });
    await expect(dialog).toBeVisible();
    await expect.poll(() => page.locator(FLOAT_CANVAS).count(), { message: 'the popover draws its own canvas', timeout: 10_000 }).toBe(1);
    const size = await page.evaluate((sel) => {
      const c = document.querySelector<HTMLCanvasElement>(sel)!;
      /* The dialog's box inside its border, the content area the canvas fills (an effect fills the content area, border to border). */
      const dialog = c.closest<HTMLElement>('[role="dialog"]')!;
      return { canvas: [c.width, c.height], box: [dialog.clientWidth, dialog.clientHeight], view: [innerWidth, innerHeight] };
    }, FLOAT_CANVAS);
    console.log(`popover canvas ${size.canvas.join('x')}, its box ${size.box.join('x')}, the page's ${size.view.join('x')}`);
    expect(size.canvas[0], 'the canvas has a size').toBeGreaterThan(0);
    /* The frame's border (1.5px a side) is not the content area: the canvas fills what is inside it, so it is its box less 3px, to within 2px, and no more nor less. */
    expect(Math.abs(size.canvas[0]! - (size.box[0]! - 3)), 'canvas width against its box less the frame').toBeLessThanOrEqual(2);
    expect(Math.abs(size.canvas[1]! - (size.box[1]! - 3)), 'canvas height against its box less the frame').toBeLessThanOrEqual(2);
    expect(size.canvas[0], 'the popover\'s canvas is not the page\'s').toBeLessThan(size.view[0]!);
    /* Stopped on one frame, the two canvases have drawn the same one. */
    await stopAtFrameZero(page);
    await expect.poll(() => frameOf(page, FLOAT_CANVAS), { message: 'the popover\'s last drawn frame' }).toBe('0');
    expect(await frameOf(page, PAGE_CANVAS), 'the page\'s last drawn frame').toBe('0');
    /* The words lie under the popover (this is no test where none do), and none of them shows in it. */
    const clip = await page.evaluate(() => {
      const box = document.querySelector('.kb-float [role="dialog"]')!.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(document.querySelector('[data-kb-under]')!);
      const under = [...range.getClientRects()].filter((r) => r.right > box.left && r.left < box.right && r.bottom > box.top && r.top < box.bottom);
      return { x: Math.ceil(box.left) + 12, y: Math.ceil(box.top) + 12, width: Math.floor(box.width) - 24, height: Math.floor(box.height) - 24, under: under.length };
    });
    expect(clip.under, 'lines of the page\'s words under the popover').toBeGreaterThan(0);
    /* The canvas is drawn: the popover's own pixels have ink, so what hides the words is the loop's haze and not an empty box. */
    expect((await inkOf(page, FLOAT_CANVAS)).alpha, 'alpha of the popover\'s own canvas').toBeGreaterThan(0);
    await page.waitForTimeout(300);
    const withWords = await page.screenshot({ clip });
    await page.addStyleTag({ content: '[data-kb-under] { visibility: hidden !important; }' });
    await page.waitForTimeout(300);
    const withoutWords = await page.screenshot({ clip });
    const diff = await compare(page, withWords, withoutWords);
    console.log(`popover pixels with the words under it against without them: max ${diff.max}/255, 99.9th percentile ${diff.p999}/255, mean ${diff.mean.toFixed(4)}/255`);
    expect(diff.max, 'the words under the popover show through it').toBeLessThanOrEqual(2);
  });

  test('opened and closed a hundred times, the live GL contexts are the canvases that are present: none is leaked', async ({ page }) => {
    /*
     * Each round is four of the runner's frames, and its software renderer makes every one on the CPU: a popover's context, its draw and its read back into the
     * compositor (#1556). The page's loop stands at its first frame (`still`): a page drawing the playing loop behind the popovers doubled each round's cost, on a
     * runner whose two CPUs the other worker shares, and the loop's frames are not what this test is about. Each popover still makes its context and draws.
     */
    test.setTimeout(300_000);
    await forceLoopOn(page, { still: true });
    await page.goto(FLOAT_STORY);
    await expect.poll(() => page.locator(PAGE_CANVAS).count(), { message: 'the page draws the loop', timeout: 40_000 }).toBe(1);
    const count = () => page.evaluate(() => ({ ...(window as unknown as { __kbGl: { made: number; lost: number; draws: number } }).__kbGl }));
    const button = page.getByRole('button', { name: /the popover$/u });
    /* One round to settle what the page itself holds (its canvases, the controller's probes). */
    await button.click();
    await expect.poll(() => page.locator(FLOAT_CANVAS).count()).toBe(1);
    await button.click();
    await expect.poll(() => page.locator(FLOAT_CANVAS).count()).toBe(0);
    const before = await count();
    /* In the page, a frame between presses, so React mounts the popover and its canvas draws before it is closed. */
    await page.evaluate(async () => {
      const toggle = document.querySelector<HTMLButtonElement>('button[aria-expanded]')!;
      const frame = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      for (let i = 0; i < 100; i++) { toggle.click(); await frame(); toggle.click(); await frame(); }
    });
    await expect.poll(() => page.locator(FLOAT_CANVAS).count()).toBe(0);
    const after = await count();
    console.log(`GL contexts: made ${before.made} -> ${after.made}, let go ${before.lost} -> ${after.lost}; live ${before.made - before.lost} -> ${after.made - after.lost}`);
    expect(after.made - before.made, 'contexts made by a hundred popovers').toBeGreaterThanOrEqual(100);
    expect(after.draws - before.draws, 'draws over a hundred popovers (the page\'s loop stands still: they are the popovers\')').toBeGreaterThanOrEqual(100);
    const present = await page.locator('canvas.kb-smoke-motion-canvas').count();
    expect(after.made - after.lost, 'GL contexts live after a hundred popovers, against the canvases present').toBe(present);
    expect(after.made - after.lost, 'GL contexts live after a hundred popovers').toBeLessThanOrEqual(before.made - before.lost);
  });
});

/** The Turn modal's panel: the canvas inside the glass overlay (the hand drawer is a dialog too, and is not this). */
const PANEL = '.kb-glass-overlay canvas.kb-smoke-motion-canvas';

/** The page's own canvas window (the smoke the glass page stands on), which a modal's hold hides; the bar's and every other window's are its siblings elsewhere. */
const PAGE_WINDOW = '.kb-glass-page > .kb-smoke > .kb-smoke-motion';
const BAR_WINDOW = '.kb-glass-menu .kb-smoke-motion';

/** A color as the canvas parses it, whatever form the stylesheet wrote it in, as 0 to 255 channels. */
async function rgbOf(page: Page, css: string): Promise<[number, number, number]> {
  return page.evaluate((c) => { const x = document.createElement('canvas').getContext('2d')!; x.fillStyle = c; x.fillRect(0, 0, 1, 1); const d = x.getImageData(0, 0, 1, 1).data; return [d[0]!, d[1]!, d[2]!] as [number, number, number]; }, css);
}

test.describe('the Turn modal', () => {
  test.setTimeout(120_000);
  test('its panel and the menu bar draw new frames while the page behind it is bare ground, its canvas hidden and drawing nothing; no visible canvas holds a frozen frame', async ({ page }) => {
    await forceLoopOn(page, { keepPixels: true });
    /* The page and the menu bar have drawn a frame of their own before the modal opens (a canvas that never drew proves nothing about holding it). */
    await open(page, { ...turn, then: undefined });
    await expect.poll(() => frameOf(page, PAGE_CANVAS), { message: 'the page has drawn a frame', timeout: 40_000 }).not.toBeNull();
    await expect.poll(() => frameOf(page, BAR_CANVAS), { message: 'the menu bar has drawn a frame', timeout: 40_000 }).not.toBeNull();
    await expect(page.locator(PAGE_WINDOW), 'the page\'s canvas shows before the modal').toBeVisible();
    await turn.then!(page);
    await expect.poll(() => page.locator(PANEL).count(), { message: 'the modal\'s panel draws the loop', timeout: 40_000 }).toBe(1);
    await expect(page.locator('html')).toHaveAttribute('data-kb-smoke-held', '');
    expect(await page.locator(PANEL).evaluate((c) => c.parentElement?.getAttribute('data-kb-motion-canvas')), 'the panel\'s surface').toBe('turn');
    await expect.poll(() => frameOf(page, PANEL), { message: 'the panel has drawn a frame' }).not.toBeNull();
    /* The page is bare ground: its canvas is hidden (it has no painted area), as its masks and calm are (base.css). */
    await expect(page.locator(PAGE_WINDOW), 'the page\'s canvas window under the modal').toBeHidden();
    expect(await page.locator(PAGE_WINDOW).evaluate((w) => getComputedStyle(w).visibility), 'its visibility').toBe('hidden');
    expect(await page.locator(PAGE_CANVAS).count(), 'the page keeps its canvas (its context) under the modal').toBe(1);
    /* No visible canvas holds a frozen frame: the menu bar's, in view and undimmed, draws on with the panel's. */
    await expect(page.locator(BAR_WINDOW), 'the menu bar\'s canvas window under the modal').toBeVisible();
    const barSeen = await framesDrawn(page, BAR_CANVAS, 4, 'distinct frames the menu bar drew under the modal');
    const seen = await framesDrawn(page, PANEL, 4, 'distinct frames the panel drew');
    console.log(`the panel drew frames ${seen.join(',')}; the bar's ${barSeen.join(',')}`);
    /* The panel's pixels are in the Turn recipe's colors and not the page's: its mean ink is nearer the Turn recipe's than the page's own recipe's. */
    const ink = await inkOf(page, PANEL);
    expect(ink.alpha, 'alpha of the panel\'s own canvas').toBeGreaterThan(0);
    const pageSurface = await page.locator(PAGE_CANVAS).evaluate((c) => c.parentElement?.getAttribute('data-kb-motion-canvas'));
    const recipes = JSON.parse(readFileSync(new URL('../instances/divided-world/ui/glass.json', import.meta.url), 'utf8')).smoke as { surfaces: Record<string, string> };
    const pageRecipe = recipes.surfaces[pageSurface!]!;
    const toTurn = distance(ink.mean, recipeInk(recipes.surfaces.turn!));
    const toPage = distance(ink.mean, recipeInk(pageRecipe));
    console.log(`the panel's mean ink ${ink.mean.map((n) => n.toFixed(2)).join(',')}: ${toTurn.toFixed(3)} from the Turn recipe, ${toPage.toFixed(3)} from the page's (${pageRecipe})`);
    expect(pageRecipe, 'the page\'s recipe is not the Turn\'s').not.toBe(recipes.surfaces.turn);
    expect(toTurn, 'the panel\'s ink against the Turn recipe\'s, and against the page\'s').toBeLessThan(toPage);
    /* The page region shows the ground color: with the modal's own layer out of the way, a gutter of the page (no words, no haze) is the ground's pixel. */
    await page.addStyleTag({ content: '.kb-overlay, .kb-glass-overlay, [data-kb-dim] { visibility: hidden !important; }' });
    await page.waitForTimeout(300);
    const ground = await rgbOf(page, await page.evaluate(() => { const p = document.createElement('div'); p.style.background = 'var(--kb-glass-ground)'; document.body.append(p); const c = getComputedStyle(p).backgroundColor; p.remove(); return c; }));
    const gutter = await page.screenshot({ clip: { x: 0, y: 300, width: 8, height: 200 } });
    const mean = await page.evaluate(async (b64) => {
      const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode();
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      const x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(img, 0, 0);
      const d = x.getImageData(0, 0, c.width, c.height).data;
      const sum = [0, 0, 0]; let n = 0;
      for (let i = 0; i < d.length; i += 4) { for (let k = 0; k < 3; k++) sum[k]! += d[i + k]!; n++; }
      return sum.map((v) => v / n);
    }, gutter.toString('base64'));
    console.log(`the page's gutter ${mean.map((v) => v.toFixed(1)).join(',')} against the ground ${ground.join(',')}`);
    for (let k = 0; k < 3; k++) expect(Math.abs(mean[k]! - ground[k]!), `channel ${k} of the page\'s gutter against the ground`).toBeLessThanOrEqual(2);
  });

  test('when the modal closes the page\'s canvas fades in at the video\'s current frame over the screen duration, 400ms, and is not popped in', async ({ page }) => {
    await forceLoopOn(page, { keepPixels: true });
    await open(page, turn);
    await expect.poll(() => page.locator(PANEL).count(), { timeout: 40_000 }).toBe(1);
    await expect(page.locator(PAGE_WINDOW)).toBeHidden();
    /* The first read waits on a page busy drawing the panel's and the bar's loops: under load it is not answered within the default 5s (nothing animates; the same on main). */
    await expect.poll(() => page.locator(PAGE_WINDOW).evaluate((w) => w.getAnimations().length), { message: 'no animation runs on a held canvas', timeout: 40_000 }).toBe(0);
    const before = await frameOf(page, PAGE_CANVAS);
    await page.evaluate(() => {
      const runs: { name: string; duration: string }[] = [];
      (window as unknown as { __kbRun: typeof runs }).__kbRun = runs;
      document.addEventListener('animationstart', (e) => { const w = e.target as HTMLElement; if (w.matches('.kb-glass-page > .kb-smoke > .kb-smoke-motion')) runs.push({ name: e.animationName, duration: getComputedStyle(w).animationDuration }); }, true);
    });
    await page.keyboard.press('Escape');
    await expect(page.locator(PAGE_WINDOW)).toBeVisible({ timeout: 10_000 });
    await expect.poll(() => page.evaluate(() => (window as unknown as { __kbRun: unknown[] }).__kbRun.length), { message: 'the fade has started', timeout: 40_000 }).toBeGreaterThan(0);
    const run = await page.evaluate(() => (window as unknown as { __kbRun: { name: string; duration: string }[] }).__kbRun);
    console.log(`the page's canvas fade: ${JSON.stringify(run[0])}; frame before ${before}`);
    expect(run[0]?.name, 'the fade that starts when the hold is let go').toBe('kb-motion-in');
    expect(run[0]?.duration, 'its length: the screen duration').toBe('0.4s');
    await expect.poll(() => frameOf(page, PAGE_CANVAS), { message: 'the page draws the video\'s current frame again', timeout: 30_000 }).not.toBe(before);
  });
});

const reveal = OVERLAYS.find((s) => s.name.startsWith('The Reveal modal'))!;

test.describe('the Reveal modal', () => {
  test.setTimeout(120_000);
  test('takes a modal hold: the page is bare ground, and the menu bar and the Reveal panel keep drawing new frames', async ({ page }) => {
    await forceLoopOn(page, { keepPixels: true });
    await open(page, { ...reveal, then: undefined });
    await expect.poll(() => frameOf(page, BAR_CANVAS), { message: 'the menu bar has drawn a frame', timeout: 40_000 }).not.toBeNull();
    await expect(page.locator(PAGE_WINDOW), 'the page\'s canvas shows before the Reveal').toBeVisible();
    await reveal.then!(page);
    await expect(page.locator('html')).toHaveAttribute('data-kb-smoke-held', '');
    await expect.poll(() => page.locator(PANEL).count(), { message: 'the Reveal panel draws the loop', timeout: 40_000 }).toBe(1);
    await expect(page.locator(PAGE_WINDOW), 'the page\'s canvas window under the Reveal').toBeHidden();
    await expect(page.locator(BAR_WINDOW), 'the menu bar\'s canvas window under the Reveal').toBeVisible();
    await framesDrawn(page, BAR_CANVAS, 4, 'distinct frames the menu bar drew under the Reveal');
    await framesDrawn(page, PANEL, 4, 'distinct frames the Reveal panel drew');
  });
});

/**
 * High contrast hides the smoke's layers wherever they are not the page's own, at the edges (contrast.css); the loop's canvas is hidden with them (#1528's defect: it showed
 * its haze under every window, text included, with the contrast key on).
 */
test.describe('high contrast, with the loop on', () => {
  test.setTimeout(120_000);
  async function prefersHigh(page: Page): Promise<void> {
    await forceLoopOn(page);
    await page.goto('/settings');
    await page.waitForFunction(() => '__kbFake' in globalThis);
    await page.evaluate(async () => { await (globalThis as unknown as { __kbFake: { setPreferences(p: { contrast: string }): Promise<void> } }).__kbFake.setPreferences({ contrast: 'high' }); });
  }
  /** Every window of the loop under `selector` (waiting for there to be at least one) is hidden: no visible canvas. */
  async function noneVisible(page: Page, selector: string, what: string): Promise<void> {
    await expect.poll(() => page.locator(selector).count(), { message: `${what} has a window for the loop`, timeout: 40_000 }).toBeGreaterThan(0);
    for (const w of await page.locator(selector).all()) await expect(w, `${what}'s window for the loop, under high contrast`).toBeHidden();
  }

  test('the HUD\'s tab, the Turn panel and the menu bar show no canvas (their layers are hidden: solid ground), and the page\'s own, whose layers stay at the edges, stays', async ({ page }) => {
    await prefersHigh(page);
    await open(page, { ...turn, then: undefined });
    await expect(page.locator('html')).toHaveAttribute('data-kb-contrast', 'high');
    await expect.poll(() => page.locator(PAGE_WINDOW).count(), { message: 'the page has a window for the loop', timeout: 40_000 }).toBe(1);
    await expect(page.locator(PAGE_WINDOW), 'the page\'s own canvas stays, as its layers do').toBeVisible();
    await turn.then!(page);
    await noneVisible(page, BAR_WINDOW, 'the menu bar');
    await noneVisible(page, '.kb-glass-overlay .kb-smoke-motion', 'the Turn panel');
    /* The HUD is on the board pages. */
    await page.goto('/b/general');
    await noneVisible(page, '.kb-glass-hud-tab .kb-smoke-motion', 'the HUD\'s tab');
  });
});

test.describe('the hand drawer', () => {
  test.setTimeout(120_000);
  test('the HUD\'s tab and the drawer each draw a canvas of their own size, in step; an open drawer draws on and so does the tab, which no hold freezes; a closed one leaves no context', async ({ page }) => {
    /* A board page: it has the HUD, and no glass page of its own (the page's canvas is held in step by the menu bar's test; the tab and the drawer are held to each other here). */
    await forceLoopOn(page);
    await catchVideo(page);
    await open(page, { name: 'The board', path: '/b/general' });
    await expect.poll(() => page.locator(HUD_CANVAS).count(), { message: 'the HUD\'s tab draws the loop', timeout: 40_000 }).toBe(1);
    /* The drawer has a smoke of its own only on the phone layout (frame.css hides it on the wide one, where the cards fan over the page), which a text size of 150% gives. */
    await page.evaluate(async () => { await (globalThis as unknown as { __kbFake: { setPreferences(p: { textSize: number }): Promise<void> } }).__kbFake.setPreferences({ textSize: 150 }); });
    await page.goto('/b/general');
    await expect(page.locator('html')).toHaveAttribute('data-kb-layout', 'phone');
    await expect.poll(() => page.locator(HUD_CANVAS).count(), { message: 'the HUD\'s tab draws the loop on the phone layout', timeout: 40_000 }).toBe(1);
    await expect.poll(() => frameOf(page, HUD_CANVAS), { message: 'the tab has drawn a frame', timeout: 20_000 }).not.toBeNull();
    /* Size: each canvas is as large as the box it is in. */
    const fits = (sel: string) => page.locator(sel).evaluate((c: HTMLCanvasElement) => { const b = c.parentElement!.parentElement!; return { canvas: [c.width, c.height], box: [b.clientWidth, b.clientHeight] }; });
    const tab = await fits(HUD_CANVAS);
    expect(tab.canvas[0], 'the tab\'s canvas has a size').toBeGreaterThan(0);
    expect(Math.abs(tab.canvas[0]! - tab.box[0]!), 'the tab canvas width against its box').toBeLessThanOrEqual(2);
    expect(Math.abs(tab.canvas[1]! - tab.box[1]!), 'the tab canvas height against its box').toBeLessThanOrEqual(2);
    expect(tab.canvas[1], 'the tab\'s canvas is its own, not the viewport\'s').toBeLessThan(await page.evaluate(() => innerHeight) / 2);
    /* In step: stopped on one frame, the tab has drawn it. */
    await stopAtFrameZero(page);
    await expect.poll(() => frameOf(page, HUD_CANVAS), { message: 'the tab\'s last drawn frame' }).toBe('0');
    /* Open: the drawer draws its own canvas, and moves, while the page and the tab stand where they were. */
    const live = () => page.evaluate(() => { const g = (window as unknown as { __kbGl: Counter }).__kbGl; return { live: g.made - g.lost, canvases: document.querySelectorAll('canvas.kb-smoke-motion-canvas').length }; });
    const closed = await live();
    expect(closed.live, 'live contexts against canvases with the drawer closed').toBe(closed.canvases);
    await page.getByRole('button', { name: /^Hand, \d+ postcards?/u }).click();
    await expect(page.getByRole('dialog', { name: 'Your hand' })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-kb-smoke-held', '');
    await expect.poll(() => page.locator(HAND_CANVAS).count(), { message: 'the drawer draws the loop', timeout: 20_000 }).toBe(1);
    /* The drawer is the one canvas that moves now: stopped on a frame again, it has drawn that one (its frame is the video's, as the tab's was). */
    await stopAtFrameZero(page);
    await expect.poll(() => frameOf(page, HAND_CANVAS), { message: 'the drawer\'s last drawn frame' }).toBe('0');
    await page.evaluate(() => (window as unknown as { __kbVideo: HTMLVideoElement }).__kbVideo.play());
    const hand = await fits(HAND_CANVAS);
    expect(Math.abs(hand.canvas[0]! - hand.box[0]!), 'the drawer canvas width against its box').toBeLessThanOrEqual(2);
    expect(Math.abs(hand.canvas[1]! - hand.box[1]!), 'the drawer canvas height against its box').toBeLessThanOrEqual(2);
    expect(hand.canvas[0], 'the drawer\'s canvas has a size').toBeGreaterThan(0);
    await expect.poll(() => frameOf(page, HAND_CANVAS), { message: 'the drawer has drawn a frame' }).not.toBeNull();
    const seen = await framesDrawn(page, HAND_CANVAS, 4, 'distinct frames the drawer drew');
    const tabSeen = await framesDrawn(page, HUD_CANVAS, 4, 'distinct frames the tab drew behind the open hand');
    console.log(`the drawer drew frames ${seen.join(',')}; the tab drew ${tabSeen.join(',')}`);
    await expect(page.locator('.kb-glass-hud-tab .kb-smoke-motion'), 'the tab\'s canvas window, in view behind the open hand, is not hidden').toBeVisible();
    const opened = await live();
    expect(opened.live, 'live contexts against canvases with the drawer open').toBe(opened.canvases);
    /* Closed: the drawer's canvas is released, and the tab moves again. */
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Your hand' })).toBeHidden();
    await expect.poll(() => page.locator(HAND_CANVAS).count(), { message: 'the drawer\'s canvas is let go when it is hidden' }).toBe(0);
    await expect(page.locator('html')).not.toHaveAttribute('data-kb-smoke-held', '');
    await expect.poll(async () => { const l = await live(); return l.live - l.canvases; }, { message: 'live contexts less canvases after the drawer closes' }).toBe(0);
  });
});

/**
 * #1505's bound on what a modal costs the compositor (e2e/modal-layers.spec.ts), measured the same way with the loop forced on: the loop adds canvases (the page's and the
 * bar's, held, and the panel's), and may not raise the count of layers or the area of those that draw past the bound the still haze was held to.
 */
test.describe('the compositor under the Turn modal, with the loop on', () => {
  test.setTimeout(90_000);
  async function measure(page: Page): Promise<{ layers: { width: number; height: number; drawsContent: boolean }[] }> {
    await forceLoopOn(page);
    await open(page, turn);
    await expect.poll(() => page.locator(PANEL).count(), { timeout: 40_000 }).toBe(1);
    const cdp = await page.context().newCDPSession(page);
    let layers: { width: number; height: number; drawsContent: boolean }[] = [];
    cdp.on('LayerTree.layerTreeDidChange', (e: { layers?: typeof layers }) => { if (e.layers) layers = e.layers; });
    await cdp.send('LayerTree.enable');
    await page.mouse.move(700, 500);
    await page.mouse.move(760, 520);
    await page.waitForTimeout(800);
    return { layers };
  }

  test.describe('at 1440 by 900', () => {
    test.use({ viewport: { width: 1440, height: 900 } });
    test('no more layers than modal-layers.spec.ts allows', async ({ page }) => {
      const { layers } = await measure(page);
      const area = layers.reduce((a, l) => a + l.width * l.height, 0) / 1e6;
      console.log(`with the loop: layers ${layers.length}, ${area.toFixed(1)} Mpx`);
      expect(layers.length, 'composited layers').toBeLessThanOrEqual(90);
    });
  });

  test.describe('at the owner\'s size and pixel ratio', () => {
    test.use({ viewport: { width: 1899, height: 948 }, deviceScaleFactor: 2 });
    test('the layers that draw come to no more area than main\'s did', async ({ page }) => {
      const { layers } = await measure(page);
      const drawn = layers.filter((l) => l.drawsContent);
      const area = drawn.reduce((a, l) => a + l.width * l.height, 0) / 1e6;
      console.log(`with the loop: drawing layers ${drawn.length}, ${area.toFixed(1)} Mpx (x4 at this ratio)`);
      expect(area, 'CSS Mpx of layers that draw').toBeLessThanOrEqual(46);
    });
  });
});

/**
 * The fix round after the first review (the plan's Tasks 4 to 8 and the Review focus, amended by the owner's answers to #1522 and #1524): the draw is one pass with no offscreen, a
 * lost context that is restored is painted at once and its window shows the still masks while it is gone, the loop moves wherever glass is drawn (a board page's HUD included), the
 * menu bar's canvas and the page's are one haze across the seam where the bar's foot meets the page, and the page's canvas is whole to its last row.
 */
const BAR_CANVAS = '.kb-glass-menu canvas.kb-smoke-motion-canvas';
const HUD_CANVAS = '.kb-glass-hud-tab canvas.kb-smoke-motion-canvas';
const HAND_CANVAS = '.kb-hand-drawer canvas.kb-smoke-motion-canvas';
type Counter = { made: number; lost: number; draws: number; framebuffers: number };

/** A glass page with the loop forced on, once the page's canvas has drawn a frame. */
async function pageWithLoop(page: Page, path = '/settings', name = 'Settings'): Promise<void> {
  /* The pixels of a canvas are read here, at any time and not only before the frame is presented: its context keeps them. */
  await forceLoopOn(page, { keepPixels: true });
  await catchVideo(page);
  await open(page, { name, path });
  await expect.poll(() => page.locator(PAGE_CANVAS).count(), { message: 'the page draws the loop', timeout: 40_000 }).toBe(1);
  await expect.poll(() => frameOf(page, PAGE_CANVAS), { message: 'the page has drawn a frame', timeout: 20_000 }).not.toBeNull();
}

/** Stops the video at `t` seconds; the seek presents the frame, which each canvas is told and draws. */
async function stopAt(page: Page, t: number): Promise<void> {
  await page.evaluate(async (at) => {
    const v = (window as unknown as { __kbVideo: HTMLVideoElement }).__kbVideo;
    v.pause();
    const shown = new Promise<void>((done) => v.requestVideoFrameCallback(() => done()));
    await new Promise<void>((done) => { v.addEventListener('seeked', () => done(), { once: true }); v.currentTime = at; });
    await shown;
  }, t);
  await page.waitForTimeout(400);
}

test.describe('the loop, drawn in one pass', () => {
  test.setTimeout(90_000);

  test('draws once for each canvas for each frame the video presents, and makes no framebuffer', async ({ page }) => {
    await pageWithLoop(page);
    await expect.poll(() => page.locator('canvas.kb-smoke-motion-canvas').count(), { message: 'the page\'s canvas and the bar\'s' }).toBe(2);
    /* Past the first fade of the canvases' own colors, the draws are the frames'. */
    await page.waitForTimeout(1000);
    const stats = await page.evaluate(async () => {
      const gl = (window as unknown as { __kbGl: Counter }).__kbGl;
      const v = (window as unknown as { __kbVideo: HTMLVideoElement }).__kbVideo;
      const before = gl.draws;
      let frames = 0;
      /* Counted by frames and not by a window of time, which a slow runner shrinks: the next ten the video presents (a generous bound ends a video that has stopped). */
      await new Promise<void>((done) => {
        const stop = setTimeout(done, 60_000);
        const tick = () => { if (++frames >= 10) { clearTimeout(stop); done(); } else v.requestVideoFrameCallback(tick); };
        v.requestVideoFrameCallback(tick);
      });
      return { draws: gl.draws - before, frames, framebuffers: gl.framebuffers };
    });
    console.log(`${stats.frames} frames presented, ${stats.draws} draws, ${stats.framebuffers} framebuffers made`);
    expect(stats.framebuffers, 'framebuffers made').toBe(0);
    expect(stats.frames, 'frames presented').toBe(10);
    expect(stats.draws, 'draws for the page\'s canvas and the bar\'s, one region each').toBeLessThanOrEqual(2 * (stats.frames + 2));
  });

  test('a lost context that is restored is painted at once with no frame announced, and its window shows the still masks while it is gone', async ({ page }) => {
    await pageWithLoop(page);
    /* The page's recipe lights layers from the top: the group is in the draw that is made again. */
    expect(GLASS.smoke.field.layers.some((l) => l.lit === 'top'), 'a layer lit from the top').toBe(true);
    await expect.poll(() => page.locator('.kb-glass-page > .kb-smoke .kb-smoke-layer').count(), { message: 'the masks left under the loop', timeout: 10_000 }).toBe(0);
    await stopAt(page, 1);
    const r = await page.evaluate(async (sel) => {
      const c = document.querySelector<HTMLCanvasElement>(sel)!;
      const raw = c.getContext('webgl') as WebGLRenderingContext;
      const ext = raw.getExtension('WEBGL_lose_context')!;
      const alpha = () => {
        const t = document.createElement('canvas');
        t.width = c.width; t.height = c.height;
        const x = t.getContext('2d', { willReadFrequently: true })!;
        x.drawImage(c, 0, 0);
        const d = x.getImageData(0, 0, t.width, t.height).data;
        let sum = 0;
        for (let i = 3; i < d.length; i += 4) sum += d[i]!;
        return sum;
      };
      const rafs = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      const masks = () => document.querySelectorAll('.kb-glass-page > .kb-smoke .kb-smoke-layer').length;
      const frame = () => c.getAttribute('data-kb-motion-frame');
      const was = { frame: frame(), alpha: alpha() };
      const lost = new Promise<void>((done) => c.addEventListener('webglcontextlost', () => done(), { once: true }));
      ext.loseContext();
      await lost;
      await rafs();
      const whileLost = { masks: masks() };
      await new Promise((done) => setTimeout(done, 50));
      const restored = new Promise<void>((done) => c.addEventListener('webglcontextrestored', () => done(), { once: true }));
      ext.restoreContext();
      await restored;
      await rafs();
      await new Promise((done) => setTimeout(done, 100));
      return { was, whileLost, after: { frame: frame(), alpha: alpha(), masks: masks() } };
    }, PAGE_CANVAS);
    console.log(`restore: alpha sum ${r.was.alpha} -> ${r.after.alpha}, frame ${r.was.frame} -> ${r.after.frame}, masks while lost ${r.whileLost.masks}, after ${r.after.masks}`);
    expect(r.was.alpha, 'the canvas drew before the loss').toBeGreaterThan(0);
    expect(r.whileLost.masks, 'still masks while the context is lost').toBeGreaterThan(0);
    expect(r.after.frame, 'no frame was announced by the restore').toBe(r.was.frame);
    expect(Math.abs(r.after.alpha - r.was.alpha) / r.was.alpha, 'the canvas repainted the frame it had').toBeLessThan(0.005);
    expect(r.after.masks, 'the masks are not drawn again once the loop is').toBe(0);
  });

  test('the loop moves wherever glass is drawn: a board page\'s HUD draws it, though no glass page is on it', async ({ page }) => {
    await forceLoopOn(page);
    await open(page, { name: 'The board', path: '/b/general' });
    await expect(page.locator('.kb-glass-page')).toHaveCount(0);
    await expect.poll(() => page.locator(HUD_CANVAS).count(), { message: 'the HUD\'s tab draws the loop', timeout: 40_000 }).toBe(1);
    await expect.poll(() => frameOf(page, HUD_CANVAS), { message: 'the HUD\'s tab has drawn a frame', timeout: 20_000 }).not.toBeNull();
    /* Moving: the frame it last drew changes. */
    await framesDrawn(page, HUD_CANVAS, 4, 'distinct frames the HUD\'s tab drew');
    /* Every context is a canvas that is drawn: the hidden hand drawer, which has no size, makes none. */
    const held = await page.evaluate(() => {
      const g = (window as unknown as { __kbGl: Counter }).__kbGl;
      const canvases = [...document.querySelectorAll<HTMLCanvasElement>('canvas.kb-smoke-motion-canvas')];
      return { live: g.made - g.lost, canvases: canvases.length, empty: canvases.filter((c) => c.width === 0 || c.height === 0).length };
    });
    console.log(`board page: live contexts ${held.live}, canvases ${held.canvases}, of no size ${held.empty}`);
    expect(held.empty, 'canvases of no size').toBe(0);
    expect(held.live, 'live contexts against canvases').toBe(held.canvases);
    /* And on a thread, from the board's first. */
    await page.locator('a[href^="/t/"]').first().click();
    await expect(page.locator('.kb-glass-page')).toHaveCount(0);
    await expect.poll(() => page.locator(HUD_CANVAS).count(), { message: 'the HUD\'s tab draws the loop on a thread', timeout: 20_000 }).toBe(1);
    await expect.poll(() => frameOf(page, HUD_CANVAS), { message: 'and has drawn a frame', timeout: 20_000 }).not.toBeNull();
  });
});

test.describe('the page and its menu bar are one haze', () => {
  test.setTimeout(120_000);

  test('the bar\'s canvas and the page\'s stand on the same frame, and the bar\'s foot meets the page\'s haze with no step the haze itself does not have', async ({ page }) => {
    await pageWithLoop(page);
    await expect.poll(() => page.locator(BAR_CANVAS).count(), { message: 'the bar draws the loop', timeout: 20_000 }).toBe(1);
    await page.waitForTimeout(800);
    /* Frames advance: the two have drawn the same, later one, and not frame 0. */
    await stopAt(page, 1);
    const a = await frameOf(page, BAR_CANVAS);
    expect(a, 'the bar\'s last drawn frame, after frames advanced').not.toBe('0');
    expect(await frameOf(page, PAGE_CANVAS), 'the page\'s last drawn frame').toBe(a);
    /*
     * What is compared: the two canvases' own pixels (the force helper makes a context that keeps them), where the bar's foot meets the page. The bar and the page are one recipe
     * (`page`), so the bar's canvas at the row of its foot must be the page's canvas at the same viewport row, to a rounding (same); and the step from the bar's last row to the page's
     * next row down must be no more than the page's own step between those two rows, since a window offset by k px steps by k rows of haze (seam).
     */
    const r = await page.evaluate(({ bar, pg }) => {
      const b = document.querySelector<HTMLCanvasElement>(bar)!;
      const p = document.querySelector<HTMLCanvasElement>(pg)!;
      const read = (c: HTMLCanvasElement) => {
        const t = document.createElement('canvas');
        t.width = c.width; t.height = c.height;
        const x = t.getContext('2d', { willReadFrequently: true })!;
        x.drawImage(c, 0, 0);
        return x.getImageData(0, 0, t.width, t.height).data;
      };
      const bd = read(b), pd = read(p);
      const br = b.getBoundingClientRect(), pr = p.getBoundingClientRect();
      const dx = Math.round(br.left - pr.left), dy = Math.round(br.top - pr.top);
      const at = (d: Uint8ClampedArray, w: number, x: number, y: number) => { const i = (y * w + x) * 4; return [d[i]!, d[i + 1]!, d[i + 2]!, d[i + 3]!]; };
      const gap = (u: number[], v: number[]) => Math.max(...u.map((n, k) => Math.abs(n - v[k]!)));
      const foot = b.height - 1;
      let same = 0, excess = -255, columns = 0;
      for (let x = 0; x < b.width; x += 8) {
        const here = at(bd, b.width, x, foot);
        const under = at(pd, p.width, x + dx, foot + dy);
        const below = at(pd, p.width, x + dx, foot + dy + 1);
        same = Math.max(same, gap(here, under));
        excess = Math.max(excess, gap(here, below) - gap(under, below));
        columns++;
      }
      return { same, excess, columns, foot, dy };
    }, { bar: BAR_CANVAS, pg: PAGE_CANVAS });
    console.log(`seam: bar foot row ${r.foot} at page row ${r.foot + r.dy}, ${r.columns} columns: largest difference to the page's pixel at the same row ${r.same}/255, largest step across the seam over the page's own step ${r.excess}/255`);
    expect(r.same, 'bar against page at the same viewport row').toBeLessThanOrEqual(1);
    expect(r.excess, 'seam step over the haze\'s own').toBeLessThanOrEqual(1);
  });

  test('the page\'s canvas, read in full to its last row, is the still composite of the same recipe', async ({ page, context }) => {
    /* 2a's still: a page that was never given the loop, whole viewport with only its smokes shown. */
    await open(page, { name: 'Settings', path: '/settings' });
    await page.waitForFunction(() => document.querySelectorAll('.kb-smoke-layers[data-kb-drawn]').length >= 2, null, { timeout: 30_000 });
    await page.evaluate(async () => {
      const urls = new Set([...document.querySelectorAll<HTMLElement>('.kb-smoke-layer')].map((el) => /url\("?([^")]+)"?\)/u.exec(el.style.getPropertyValue('--kb-field-mask'))?.[1]).filter((u): u is string => !!u));
      await Promise.all([...urls].map(async (src) => { const img = new Image(); img.src = src; await img.decode().catch(() => undefined); }));
    });
    await page.addStyleTag({ content: SMOKES_ONLY });
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    const at = await regions(page);
    const still = await page.screenshot();

    const moving = await context.newPage();
    await pageWithLoop(moving);
    await expect.poll(() => moving.locator('.kb-smoke-layer').count(), { message: 'the still masks left under the loop', timeout: 10_000 }).toBe(0);
    await stopAt(moving, 0);
    await expect.poll(() => frameOf(moving, PAGE_CANVAS)).toBe('0');
    /* The canvases' own pixels, over the ground they stand on: the page's canvas over the whole window, the bar's over its own. No screenshot, so no compositor in between. */
    const composite = await moving.evaluate(({ pg, bar }) => {
      const p = document.querySelector<HTMLCanvasElement>(pg)!;
      const b = document.querySelector<HTMLCanvasElement>(bar)!;
      const ground = getComputedStyle(document.querySelector('.kb-glass-page > .kb-smoke > .kb-smoke-ground')!).backgroundColor;
      const t = document.createElement('canvas');
      t.width = innerWidth; t.height = innerHeight;
      const x = t.getContext('2d')!;
      x.fillStyle = ground; x.fillRect(0, 0, t.width, t.height);
      x.drawImage(p, 0, 0);
      const br = b.getBoundingClientRect();
      x.fillStyle = ground; x.fillRect(br.left, br.top, br.width, br.height);
      x.drawImage(b, br.left, br.top);
      /* Rows of the page's canvas that are not drawn at all would be a strip of transparent pixels. */
      const q = document.createElement('canvas');
      q.width = p.width; q.height = p.height;
      const y = q.getContext('2d', { willReadFrequently: true })!;
      y.drawImage(p, 0, 0);
      const d = y.getImageData(0, p.height - 60, p.width, 60).data;
      let clear = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i] === 0) clear++;
      return { png: t.toDataURL('image/png').split(',')[1]!, clearBottom: clear, canvas: [p.width, p.height] };
    }, { pg: PAGE_CANVAS, bar: BAR_CANVAS });
    console.log(`page canvas ${composite.canvas.join('x')}: transparent pixels in its last 60 rows ${composite.clearBottom}`);
    expect(composite.clearBottom, 'transparent pixels in the canvas\'s last 60 rows').toBe(0);
    const loop = Buffer.from(composite.png, 'base64');
    if (process.env.KB_HAZE_DUMP) { writeFileSync(`${process.env.KB_HAZE_DUMP}/still-full.png`, still); writeFileSync(`${process.env.KB_HAZE_DUMP}/canvas-full.png`, loop); }
    const below = at.below.y;
    for (const [name, rows] of [['below the bar, to the last row', [below, 960]], ['the last 150 rows', [810, 960]]] as const) {
      const diff = await compare(moving, still, loop, rows);
      console.log(`page canvas pixels against the still, ${name}: max ${diff.max}/255, 99.9th percentile ${diff.p999}/255, mean ${diff.mean.toFixed(4)}/255`);
      expect(diff.p999, `${name}: 99.9th percentile`).toBeLessThanOrEqual(6);
      expect(diff.mean, `${name}: mean`).toBeLessThanOrEqual(1);
    }
  });
});

/**
 * The event band's window (docs/plans/2026-12-14-event-band-plan.md, Task 7; the design's section 8): on a thread page, a band in view draws the loop on a canvas as large as its own window, on the frame the page's own canvas (the HUD's
 * tab) has drawn, and a band scrolled out of range draws none and holds no GL context: every context that was made and not let go belongs to a canvas that is still there, and the first band, a screen above the view, has none.
 * The demo world has no band, so the test writes a long thread of them (a reveal every few posts) as the app's fake would hold it, and moves to it in the app.
 */
const BAND_CANVAS = '.kb-event-window canvas.kb-smoke-motion-canvas';
const TAB_CANVAS = '.kb-glass-hud-tab canvas.kb-smoke-motion-canvas';
/** The judgments of the band's test, plain, so a poisoned input drives each red below. */
const bandSizeFaults = (sizes: readonly { canvas: readonly number[]; box: readonly number[] }[]): string[] => sizes.flatMap((s, i) => [
  ...(s.canvas[0]! > 0 ? [] : [`band ${i}: its canvas has no size`]),
  ...(Math.abs(s.canvas[0]! - s.box[0]!) <= 2 ? [] : [`band ${i}: canvas width ${s.canvas[0]} against its window's ${s.box[0]}`]),
  ...(Math.abs(s.canvas[1]! - s.box[1]!) <= 2 ? [] : [`band ${i}: canvas height ${s.canvas[1]} against its window's ${s.box[1]}`]),
]);
const heldPastRange = (l: { live: number; canvases: number }): string[] => (l.live === l.canvases ? [] : [`${l.live} live contexts against ${l.canvases} canvases`]);
/** How far the page scrolls sideways, and how far any band's window reaches past the viewport's sides (the frame clips sideways overflow, so a reach past the gutter is seen in the window's own box). */
const sidewaysScroll = (page: Page) => page.evaluate(() => {
  const w = document.documentElement.clientWidth;
  const reach = Math.max(0, ...[...document.querySelectorAll('.kb-event-window')].map((el) => { const r = el.getBoundingClientRect(); return Math.max(-r.left, r.right - w); }));
  return Math.max(document.documentElement.scrollWidth - w, Math.ceil(reach - 0.5));
});
test('the band test\'s judgments name a canvas of the wrong size and a context held past its window', () => {
  expect(bandSizeFaults([{ canvas: [1200, 300], box: [1200, 300] }])).toEqual([]);
  expect(bandSizeFaults([{ canvas: [1200, 300], box: [1100, 300] }])).toEqual(["band 0: canvas width 1200 against its window's 1100"]);
  expect(bandSizeFaults([{ canvas: [0, 300], box: [0, 300] }])).toEqual(['band 0: its canvas has no size']);
  expect(heldPastRange({ live: 2, canvases: 2 })).toEqual([]);
  expect(heldPastRange({ live: 3, canvases: 2 })).toEqual(['3 live contexts against 2 canvases']);
});
test.describe('the event band\'s window', () => {
  test.setTimeout(120_000);
  test('draws a canvas its own size, in step with the page\'s, while in view, and holds no GL context once scrolled out of range', async ({ page }) => {
    await forceLoopOn(page);
    await catchVideo(page);
    await open(page, { name: 'The board', path: '/b/general' });
    await page.waitForFunction(() => '__kbFake' in globalThis);
    const thread = await page.evaluate(() => {
      const w = globalThis as unknown as { readonly __kbFake: { readonly seed: { thread(b: string, c: string, t: string, body: string, o: { at: number }): { thread: string }; reveal(c: string, t: string, o: object): string; post(t: string, c: string, body: string, o: { at: number }): string } } ; readonly __kbDemo: { readonly characters: { readonly spritey: string; readonly pipewrench: string } } };
      const { seed } = w.__kbFake;
      const { spritey, pipewrench } = w.__kbDemo.characters;
      const t0 = Date.parse('2026-11-20T12:00:00Z');
      const made = seed.thread('general', spritey, 'A long night of reveals', 'Filler, so the bands are far apart.', { at: t0 });
      for (let i = 0; i < 6; i++) {
        seed.reveal(spritey, made.thread, { class: 'jabroni', message: 'Still me.', at: t0 + (2 * i + 1) * 60_000 });
        seed.post(made.thread, pipewrench, `Post ${i}. ${'A long line of filler, to stand between two bands. '.repeat(40)}`, { at: t0 + (2 * i + 2) * 60_000 });
      }
      return made.thread;
    });
    await page.evaluate((to) => { history.pushState(null, '', `/t/${to}`); window.dispatchEvent(new PopStateEvent('popstate')); }, thread);
    await expect(page.locator('.kb-event-window')).toHaveCount(6);
    await expect.poll(() => page.locator(BAND_CANVAS).count(), { message: 'a band in view draws the loop', timeout: 40_000 }).toBeGreaterThan(0);
    await expect.poll(() => page.locator(TAB_CANVAS).count(), { message: 'the page\'s own canvas draws the loop', timeout: 40_000 }).toBe(1);
    /* Size: each band's canvas is as large as its window. */
    const sizes = await page.locator(BAND_CANVAS).evaluateAll((all) => (all as HTMLCanvasElement[]).map((c) => { const w = c.closest('.kb-event-window')!; return { canvas: [c.width, c.height], box: [w.clientWidth, w.clientHeight] }; }));
    expect(sizes.length, 'bands in view').toBeGreaterThan(0);
    expect(bandSizeFaults(sizes)).toEqual([]);
    /* In step: stopped on one frame, the band and the page's canvas have drawn that one. */
    await stopAtFrameZero(page);
    await expect.poll(() => frameOf(page, BAND_CANVAS), { message: 'the band\'s last drawn frame' }).toBe('0');
    await expect.poll(() => frameOf(page, TAB_CANVAS), { message: 'the page\'s last drawn frame' }).toBe('0');
    await page.evaluate(() => (window as unknown as { __kbVideo: HTMLVideoElement }).__kbVideo.play());
    /* The contexts held are the canvases there are. */
    const live = () => page.evaluate(() => { const g = (window as unknown as { __kbGl: Counter }).__kbGl; return { live: g.made - g.lost, canvases: document.querySelectorAll('canvas.kb-smoke-motion-canvas').length }; });
    const top = await live();
    expect(heldPastRange(top), 'with a band in view').toEqual([]);
    /* Out of range: the page is scrolled to its end, more than a screen from the first band. */
    const first = page.locator('.kb-event-window').first();
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect.poll(() => first.evaluate((el) => el.getBoundingClientRect().bottom < -innerHeight), { message: 'the first band is more than a screen above the view' }).toBe(true);
    await expect.poll(() => first.locator('canvas.kb-smoke-motion-canvas').count(), { message: 'a band out of range draws no canvas' }).toBe(0);
    await expect.poll(async () => heldPastRange(await live()), { message: 'live contexts against canvases after the first band is out of range' }).toEqual([]);
    /* A band's reach never scrolls the page sideways. */
    expect(await sidewaysScroll(page), 'the page scrolls sideways by').toBeLessThanOrEqual(0);
    /* The check can fail: a reach wider than the room beside the page is named. */
    await page.addStyleTag({ content: '.kb-act[data-kb-event], .kb-frame > .kb-page .kb-act[data-kb-event] { --kb-event-reach: 20vw !important; }' });
    expect(await sidewaysScroll(page), 'a reach wider than the page\'s gutter').toBeGreaterThan(0);
  });
});
