/**
 * Bakes an instance's haze: each layer of its field, at each size class, as a lossless WebP mask, and the record of what they were made from.
 *
 *   node tools/make-haze-assets.mjs <instance ui folder>
 *   (for an instance: node tools/make-haze-assets.mjs instances/<name>/ui)
 *
 * The owner's answer of 2026-12-09 (#1510) is to bake the haze when the site is built: the browser only decodes an image, as it did the SVG the
 * smoke was on main, and draws no WebGL for it. This writes, to `<ui>/haze/`:
 *
 * - `<kind>-<width>x<height>-<density>x-<layer>.webp`: for each of engine/ui/glass/haze-classes.ts's classes and each layer of the field (`glass.json`'s
 *   `smoke.field.layers` for the wide classes, `smoke.field.narrow` for the narrow ones), the layer as the engine draws it (`drawHaze`, in headless
 *   Chromium: the one definition of how a layer is drawn, its source handed to the page and never copied) for the class's viewport and the layer's
 *   drift travel more, at the pixels `rasterSize` gives at each of haze-classes.ts's `HAZE_DENSITIES` (a screen of one pixel to a CSS pixel and a denser one are each shown their own; where the pixel cap makes the two the same pixels, one file serves both). The mask is the haze's alpha with the shader's dither in it, kept
 *   exactly: a lossless WebP whose color is white and whose alpha is the haze, so `mask-image` takes it as the runtime's own PNG was taken
 *   (alpha, with no CSS to change). The encoder is libwebp as @jsquash/webp builds it, so no tool outside the repository's dependencies is needed;
 * - `licenses.json`: the masks' terms, which tools/check-licenses.mjs reads (the layer's own; no one drew them);
 * - `manifest.json`: each file's class, pixel size, bytes, SHA-256 and the highest alpha it holds, and a SHA-256 of each source that decides the
 *   pixels (tools/haze-assets.mjs's `sourceSlices`). tools/check-haze-assets.mjs reads it against the committed files and the sources, so a shader,
 *   a layer or a class changed with no new bake fails the build.
 *
 * It is run by hand, never by the build: it draws in Chromium, and the build has no browser (tools/build.mjs, OUTSIDE_THE_BUILD). It uses
 * the Chromium the environment provides and never downloads one. A rerun on unchanged sources writes the same files when Chromium draws the same
 * pixels (the software GL does); another version may draw them a shade apart, which rewrites the files and the record with no source changed. That
 * is allowed: the check reads the record against the files. It names no instance.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';
import { ENGINE_SOURCES, HAZE_DIR, LICENSES, RECORD, WEBP_OPTIONS, layersOf, licenseRows, maskFile, sha256, sourceSlices } from './haze-assets.mjs';
import { sorted } from './mail-assets.mjs';
import { initWebp } from './webp-wasm.mjs';

/** Draws each layer of `jobs` in a page and answers each one's alpha plane, top row first, as base64. */
async function draw(browser, haze, jobs) {
  const page = await browser.newPage();
  try {
    const source = `const HAZE_FRAGMENT = ${JSON.stringify(haze.HAZE_FRAGMENT)};\nconst HAZE_VERTEX = ${JSON.stringify(haze.HAZE_VERTEX)};\n${haze.hazeUniforms.toString()}\n${haze.drawHaze.toString()}\nreturn drawHaze;`;
    const out = [];
    for (const job of jobs) {
      const b64 = await page.evaluate(({ source, layer, size, px }) => {
        const drawHaze = new Function(source)();
        const canvas = document.createElement('canvas');
        drawHaze(canvas, layer, size, px);
        const gl = /** @type {WebGLRenderingContext} */ (canvas.getContext('webgl'));
        const buf = new Uint8Array(px.width * px.height * 4);
        gl.readPixels(0, 0, px.width, px.height, gl.RGBA, gl.UNSIGNED_BYTE, buf);
        /* GL's first row is the bottom; the image's is the top. Only the alpha is the haze. */
        const alpha = new Uint8Array(px.width * px.height);
        for (let y = 0; y < px.height; y++) for (let x = 0; x < px.width; x++) alpha[(px.height - 1 - y) * px.width + x] = buf[(y * px.width + x) * 4 + 3];
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        canvas.width = canvas.height = 0;
        let s = '';
        for (let k = 0; k < alpha.length; k += 0x8000) s += String.fromCharCode.apply(null, alpha.subarray(k, k + 0x8000));
        return btoa(s);
      }, { source, layer: job.layer, size: job.size, px: job.px });
      out.push(Buffer.from(b64, 'base64'));
    }
    return out;
  } finally {
    await page.close();
  }
}

async function main() {
  const [ui] = process.argv.slice(2);
  if (!ui) {
    console.error('usage: node tools/make-haze-assets.mjs <instance ui folder>');
    process.exit(2);
  }
  const glassFile = path.join(ui, 'glass.json');
  if (!fs.existsSync(glassFile)) throw new Error(`${glassFile} is missing`);
  const glass = JSON.parse(fs.readFileSync(glassFile, 'utf8'));
  const load = (f) => import(pathToFileURL(path.resolve(f)).href);
  const haze = await load('engine/ui/glass/haze.ts');
  const { rasterSize } = await load('engine/ui/glass/raster-size.ts');
  const { HAZE_CLASSES, HAZE_DENSITIES, hazeLayerSize } = await load('engine/ui/glass/haze-classes.ts');
  const texts = Object.fromEntries(ENGINE_SOURCES.map((f) => [f, fs.readFileSync(f, 'utf8')]));
  const slices = sourceSlices(glass, texts);
  const { encode, decode } = await initWebp();

  const jobs = [];
  for (const kind of ['wide', 'narrow']) {
    const layers = layersOf(glass, kind);
    if (layers.length === 0) continue;
    for (const cls of HAZE_CLASSES[kind]) {
      for (const density of HAZE_DENSITIES) {
        layers.forEach((layer, i) => {
          const size = hazeLayerSize(layer, cls);
          const px = rasterSize(size, density);
          /* A density the pixel cap leaves at the pixels a lower one has is the same image: it is not drawn again, and its entry names the lower's file. */
          const same = jobs.find((j) => j.kind === kind && j.cls === cls && j.i === i && j.px.width === px.width && j.px.height === px.height && !j.same);
          jobs.push({ kind, cls, density, i, layer, size, px, same });
        });
      }
    }
  }
  const browser = await chromium.launch();
  let alphas;
  try {
    const drawn = await draw(browser, haze, jobs.filter((j) => !j.same));
    alphas = jobs.map((j) => (j.same ? null : drawn.shift()));
    console.log(`  drawn in Chromium ${browser.version()}`);
  } finally {
    await browser.close();
  }

  const dir = path.join(ui, HAZE_DIR);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const classes = { wide: [], narrow: [] };
  let total = 0;
  const written = new Map();
  for (const [n, job] of jobs.entries()) {
    const { width, height } = job.px;
    let entry = classes[job.kind].find((c) => c.width === job.cls.width && c.height === job.cls.height && c.density === job.density);
    if (!entry) classes[job.kind].push(entry = { width: job.cls.width, height: job.cls.height, density: job.density, layers: [] });
    if (job.same) {
      entry.layers[job.i] = written.get(job.same);
      console.log(`  ${maskFile(job.kind, job.cls, job.density, job.i)} is ${entry.layers[job.i].file}: the pixel cap makes the two one image`);
      continue;
    }
    const alpha = alphas[n];
    const rgba = new Uint8ClampedArray(width * height * 4).fill(255);
    let peak = 0;
    for (let p = 0; p < alpha.length; p++) { rgba[p * 4 + 3] = alpha[p]; if (alpha[p] > peak) peak = alpha[p]; }
    const bytes = Buffer.from(await encode({ data: rgba, width, height }, WEBP_OPTIONS));
    const back = await decode(bytes);
    for (let p = 0; p < alpha.length; p++) if (back.data[p * 4 + 3] !== alpha[p]) throw new Error(`${maskFile(job.kind, job.cls, job.density, job.i)}: the lossless WebP did not give back pixel ${p}`);
    const file = maskFile(job.kind, job.cls, job.density, job.i);
    fs.writeFileSync(path.join(dir, file), bytes);
    total += bytes.length;
    entry.layers[job.i] = { file, width, height, bytes: bytes.length, sha256: sha256(bytes), peak };
    written.set(job, entry.layers[job.i]);
    console.log(`  wrote ${path.join(dir, file)} (${width}x${height}, ${bytes.length} bytes, peak ${peak})`);
  }
  const sources = sorted(Object.fromEntries(Object.entries(slices).map(([k, text]) => [k, sha256(Buffer.from(text))])));
  const record = Buffer.from(JSON.stringify({ classes, sources }, null, 2) + '\n');
  fs.writeFileSync(path.join(dir, RECORD), record);
  fs.writeFileSync(path.join(dir, LICENSES), JSON.stringify(licenseRows(fs.readdirSync(dir).filter((f) => f.endsWith('.webp'))), null, 2) + '\n');
  console.log(`  wrote ${path.join(dir, RECORD)}; ${jobs.length} masks, ${total} bytes in all`);
}

try {
  await main();
} catch (e) {
  console.error(`  make-haze-assets: ${e.message}`);
  process.exit(1);
}
