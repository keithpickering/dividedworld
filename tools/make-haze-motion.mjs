/**
 * Renders an instance's haze in motion: each field's layers moving as one closed loop of video, and the record of what it was made from.
 *
 *   node tools/make-haze-motion.mjs <instance ui folder> [--out <folder>] [--seconds <n>] [--workers <n>]
 *   (for an instance: node tools/make-haze-motion.mjs instances/<name>/ui)
 *
 * The design is docs/plans/2026-12-10-haze-motion-design.md. The still masks (tools/make-haze-assets.mjs) are the haze at rest, and this is the same haze moving:
 * the shader's noise is carried round closed paths, so the last frame leads into the first, and frame 0 is the still mask (within the bake's dither). Every frame is
 * the engine's own `drawHaze` in headless Chromium, as the bake draws a still layer: tools/haze-motion.mjs makes the loop's fragment by exact replacements in
 * haze.ts's `HAZE_FRAGMENT` and hands the page `drawHaze`'s own text, so the shader is never copied by hand and a change to it that this depends on stops the tool.
 *
 * For the wide field (`glass.json`'s `smoke.field.layers`, drawn for the 1920 by 960 class) and the narrow (`smoke.field.narrow`, for 590 by 900) it:
 *
 * 1. draws each layer's frames at the class's own pixels, only the rows its light reaches (past `reach` the layer is zero), and takes them down to 0.75 with a
 *    Lanczos filter (the prototype's pack.py did, with PIL);
 * 2. packs the layers as alphas in one grayscale frame, each its band of rows stacked in the field's order, and encodes the same frames once for each of
 *    `CODECS` (AV1 with libaom at the settings the prototype's pack.py has, `av1Args`, then VP9 with libvpx, `vp9Args`), one ffmpeg each, every frame written to
 *    all of them and each one's pipe waited on, so frames do not pile up behind the slow one;
 * 3. decodes each file it wrote on its own, and measures what plays rather than what was rendered: each layer's brightest alpha as drawn (clamped at its cap, before any
 *    encoder), and, for each file, its brightest alpha as decoded and how far its frame 0 is from the still mask of the same layer and class. It writes
 *    `<out>/<kind>.av1.webm` and `<out>/<kind>.vp9.webm` for each kind, `manifest.json` (tools/haze-motion.mjs's `motionRecord`) and `licenses.json` (tools/check-licenses.mjs
 *    reads it, and it lists every file). The record holds, for each loop, what is the same in every file (size, view, frames, the hashes it was rendered from, and each layer's
 *    band, cap and drawn peak) and, for each source, its codec's name and string, file, bytes, `sha256` and each layer's decoded peak and frame-0 differences.
 *
 * The frame is compared with the mask at the frame's size: the mask's leftmost class-width columns (a mask is drawn the layer's drift travel wider, with the same
 * noise at each CSS pixel) are taken down by the same filter the frames are, then set against the decoded frame, so what is measured is the loop's loss (the filter's
 * and the encoder's) and not a resampler's difference. It does not change anything to fit a budget: a file over its budget is reported (each file against the kind's budget), and so is a frame 0 whose 99.9th percentile is over 6/255 from the still or whose mean is over 1/255 (the design's section 3).
 *
 * It is run by hand, never by the build: it draws in Chromium and encodes with ffmpeg, and the build has neither (tools/build.mjs, OUTSIDE_THE_BUILD). It uses the
 * Chromium the environment provides and never downloads one. A rerun draws the same pixels where Chromium does (the software GL does) and the encoder is
 * deterministic, so the same files; another Chromium or libaom may write others, which is allowed: the guard reads the record against the files. It names no instance.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';
import { ENGINE_SOURCES, HAZE_DIR, alphaCap, layersOf, maskFile, sha256, sourceSlices } from './haze-assets.mjs';
import { BUDGET_BYTES, CODECS, LOOP, LOOP_CLASSES, calmFor, diffStats, frameCount, frameTime, layersHash, lightRows, motionRecord, movingDrawSource, packFrame, packLayout, resizeBand } from './haze-motion.mjs';
import { initWebp } from './webp-wasm.mjs';

const LICENSES = 'licenses.json';
const RECORD = 'manifest.json';

/**
 * Starts one encoder process for each of `specs` (`{ file, args, ... }`, run as `command args`, ffmpeg unless a test hands another) and answers `{ encoders, write, finish }`.
 * `write(frame)` gives the frame to every encoder and waits for each one's pipe to drain, so frames never pile up behind a slow one; an encoder that dies (its process
 * exits other than 0, or cannot start) rejects the wait with "ffmpeg could not encode <file> (<code>)" and the others are stopped, so the run ends and does not hang or
 * crash on a broken pipe. `finish()` closes every input and waits for every encoder to exit 0.
 */
export function startEncoders(specs, command = 'ffmpeg') {
  const encoders = specs.map((spec) => {
    const ff = spawn(command, spec.args, { stdio: ['pipe', 'inherit', 'inherit'] });
    const encoded = new Promise((resolve, reject) => { ff.on('error', reject); ff.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg could not encode ${spec.file} (${code})`)))); });
    /* An encoder that dies closes its pipe: the write's error is its `close`'s rejection to report, not a crash. */
    ff.stdin.on('error', () => {});
    encoded.catch(() => {});
    return { ...spec, ff, encoded };
  });
  const stop = () => { for (const e of encoders) e.ff.kill(); };
  const send = async (e, frame) => {
    if (e.ff.stdin.write(frame)) return;
    /* A dead encoder never drains: its `encoded` rejects, which ends the wait with its message. */
    await Promise.race([new Promise((r) => e.ff.stdin.once('drain', r)), e.encoded]);
  };
  const guarded = async (work) => { try { await work(); } catch (e) { stop(); throw e; } };
  return {
    encoders,
    write: (frame) => guarded(() => Promise.all(encoders.map((e) => send(e, frame)))),
    finish: () => guarded(async () => { for (const e of encoders) e.ff.stdin.end(); await Promise.all(encoders.map((e) => e.encoded)); }),
  };
}

/** Draws one layer at `t` in `page` (whose function `__draw` is the loop's `drawHaze`) and answers the rows of its band as alpha bytes, bottom row first (GL's order). */
async function drawBand(page, layer, css, rows, t, seconds) {
  const calm = calmFor(layer);
  /* GL's first row is the bottom: a top-lit layer's rows are the image's first, which are the GL rows at the top. */
  const y = layer.lit === 'top' ? css.height - rows.rows : 0;
  const b64 = await page.evaluate(({ layer, css, t, seconds, calm, y, n }) => {
    globalThis.__hazeMotion = { t, loop: seconds, eddy: calm.eddy, eddyL: calm.eddyL, rho: calm.rho, scissor: { y, rows: n } };
    const canvas = (globalThis.__canvas ??= document.createElement('canvas'));
    globalThis.__draw(canvas, layer, css, css);
    const gl = canvas.getContext('webgl');
    const buf = new Uint8Array(css.width * n * 4);
    gl.readPixels(0, y, css.width, n, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    const alpha = new Uint8Array(css.width * n);
    for (let p = 0; p < alpha.length; p++) alpha[p] = buf[p * 4 + 3];
    let s = '';
    for (let k = 0; k < alpha.length; k += 0x8000) s += String.fromCharCode.apply(null, alpha.subarray(k, k + 0x8000));
    return btoa(s);
  }, { layer, css, t, seconds, calm, y, n: rows.rows });
  return Buffer.from(b64, 'base64');
}

/** A band as the image holds it (top row first) from GL's (bottom row first). */
function flip(band, width, rows) {
  const out = new Uint8Array(band.length);
  for (let r = 0; r < rows; r++) out.set(band.subarray((rows - 1 - r) * width, (rows - r) * width), r * width);
  return out;
}

/** The decoded file's frames, one at a time, as `width` by `height` bytes: `onFrame(index, bytes)`; answers how many there were. */
function decodeFrames(file, width, height, onFrame) {
  return new Promise((resolve, reject) => {
    const ff = spawn('ffmpeg', ['-v', 'error', '-i', file, '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { stdio: ['ignore', 'pipe', 'inherit'] });
    const size = width * height;
    let pending = Buffer.alloc(0);
    let n = 0;
    ff.stdout.on('data', (chunk) => {
      pending = pending.length ? Buffer.concat([pending, chunk]) : chunk;
      while (pending.length >= size) {
        onFrame(n++, new Uint8Array(pending.buffer, pending.byteOffset, size));
        pending = pending.subarray(size);
      }
    });
    ff.on('error', reject);
    ff.on('close', (code) => (code === 0 ? resolve(n) : reject(new Error(`ffmpeg could not decode ${file} (${code})`))));
  });
}

async function renderLoop({ kind, layers, glass, ui, out, seconds, workers, haze, browserArgs, mask }) {
  const css = LOOP_CLASSES[kind];
  const fps = LOOP.fps;
  const frames = frameCount(seconds, fps);
  const layout = packLayout(layers, css, LOOP.packScale);
  const rows = layers.map((l) => lightRows(l, css.height));
  const source = movingDrawSource(haze);
  console.log(`  ${kind}: ${frames} frames of ${layers.length} layers, drawn at ${css.width}x${css.height}, packed ${layout.width}x${layout.height} (view ${layout.view.width}x${layout.view.height})`);

  /* One encoder for each codec, all fed the same frames. */
  const enc = startEncoders(CODECS.map((c) => {
    const file = `${kind}.${c.ext}.webm`;
    const dest = path.join(out, file);
    return { codec: c, file, dest, args: ['-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', `${layout.width}x${layout.height}`, '-r', String(fps), '-i', '-', ...c.args(frames), '-fflags', '+bitexact', '-flags:v', '+bitexact', dest] };
  }));
  const { encoders } = enc;

  /* Frames are drawn by `workers` browsers and written to every encoder in order. */
  const done = new Map();
  let next = 0;
  let written = 0;
  /** @type {Uint8Array[] | null} */
  let frame0Full = null;
  /** Each layer's brightest alpha over every frame as drawn, packed and clamped, before the encoder. */
  const drawnPeaks = layers.map(() => 0);
  const caps = layers.map((l) => alphaCap(l.max));
  const t0 = Date.now();
  const wake = [];
  const flush = async () => {
    while (done.has(written)) {
      const frame = done.get(written);
      done.delete(written);
      await enc.write(frame);
      written++;
      if (written % 24 === 0) console.log(`    ${kind} frame ${written}/${frames}, ${((Date.now() - t0) / 1000 / written).toFixed(2)}s a frame`);
      wake.splice(0).forEach((r) => r());
    }
  };
  const work = async () => {
    const browser = await chromium.launch({ args: browserArgs });
    try {
      const page = await browser.newPage();
      await page.evaluate((source) => { globalThis.__draw = new Function(source)(); }, source);
      for (;;) {
        const f = next++;
        if (f >= frames) return;
        /* Not far ahead of the encoder, so the frames waiting are a few. */
        while (f - written > workers * 3) await new Promise((r) => wake.push(r));
        const planes = [];
        const fulls = [];
        for (let i = 0; i < layers.length; i++) {
          const b = layout.bands[i];
          const gl = await drawBand(page, layers[i], css, rows[i], frameTime(f, fps), seconds);
          const band = flip(gl, css.width, rows[i].rows);
          if (f === 0) fulls[i] = band;
          planes[i] = resizeBand(band, rows[i].first, rows[i].rows, css, { width: layout.view.width, height: layout.view.height }, b.view.y, b.rect.height, caps[i]);
          for (let p = 0; p < planes[i].length; p++) if (planes[i][p] > drawnPeaks[i]) drawnPeaks[i] = planes[i][p];
        }
        if (f === 0) frame0Full = fulls;
        done.set(f, packFrame(layout, planes));
        await flush();
      }
    } finally {
      await browser.close();
    }
  };
  await Promise.all(Array.from({ length: workers }, work));
  await flush();
  await enc.finish();
  const drawSeconds = (Date.now() - t0) / 1000;
  console.log(`  ${kind}: ${encoders.map((e) => `${e.file} ${fs.statSync(e.dest).size} bytes`).join(', ')}, drawn and encoded in ${drawSeconds.toFixed(0)}s`);

  const sources = [];
  for (const e of encoders) {
    const { file, dest } = e;
    const bytes = fs.statSync(dest).size;

    /* What plays: the file decoded on its own. Each layer's brightest alpha over every frame, and frame 0. */
    const peaks = layers.map(() => 0);
    /** @type {Uint8Array | null} */
    let first = null;
    const count = await decodeFrames(dest, layout.width, layout.height, (n, bytesOf) => {
      if (n === 0) first = Uint8Array.from(bytesOf);
      for (const b of layout.bands) {
        const { y, height, width } = b.rect;
        let peak = peaks[b.layer];
        for (let p = y * width; p < (y + height) * width; p++) if (bytesOf[p] > peak) peak = bytesOf[p];
        peaks[b.layer] = peak;
      }
    });
    if (count !== frames) throw new Error(`${file} decodes to ${count} frames, not ${frames}`);
    if (!first || !frame0Full) throw new Error(`${file}: frame 0 was never drawn or decoded`);

    /* Frame 0 against the still mask of the same layer and class: the lossless frame at full size, and the decoded frame at the frame's size. */
    const results = [];
    for (const b of layout.bands) {
      const i = b.layer;
      const m = await mask(kind, i, css, layers[i]);
      /* The mask's leftmost class-width columns, which are the same noise at the same CSS pixel as the loop's. */
      const left = new Uint8Array(css.width * css.height);
      for (let r = 0; r < css.height; r++) left.set(m.subarray(r * m.width, r * m.width + css.width), r * css.width);
      const lossless = frame0Full[i];
      const exact = diffStats(lossless, left.subarray(rows[i].first * css.width, (rows[i].first + rows[i].rows) * css.width));
      const small = resizeBand(left, 0, css.height, css, { width: layout.view.width, height: layout.view.height }, b.view.y, b.rect.height, alphaCap(layers[i].max));
      const decoded = first.subarray(b.rect.y * layout.width, (b.rect.y + b.rect.height) * layout.width);
      const frame0 = diffStats(decoded, small);
      results.push({ peak: peaks[i], frame0, exact });
      const f = (v) => `${v} (${(v / 255).toFixed(4)})`;
      console.log(`    ${file} layer ${i} (${layers[i].kind}, ${layers[i].lit}): brightest alpha drawn ${drawnPeaks[i]}, decoded ${peaks[i]}, of cap ${alphaCap(layers[i].max)}; frame 0 against the still: lossless frame at full size max ${exact.max} mean ${exact.mean.toFixed(4)}; decoded frame at ${layout.view.width}x${layout.view.height} max ${f(frame0.max)}, p99.9 ${frame0.p999}, mean ${frame0.mean.toFixed(4)}`);
    }
    sources.push({ name: e.codec.name, file, bytes, sha256: sha256(fs.readFileSync(dest)), layers: results });
  }
  const layerRecords = layers.map((l, i) => ({ drawnPeak: drawnPeaks[i], cap: alphaCap(l.max) }));
  return { layersSha256: layersHash(layers), seconds, fps, frames, css, layout, layers: layerRecords, sources, drawSeconds };
}

async function main() {
  const args = process.argv.slice(2);
  const opt = (name, fallback) => { const i = args.indexOf(name); if (i < 0) return fallback; const [, v] = args.splice(i, 2); return v; };
  const outArg = opt('--out', null);
  const seconds = Number(opt('--seconds', LOOP.seconds));
  const workers = Number(opt('--workers', 2));
  const [ui] = args;
  if (!ui) {
    console.error('usage: node tools/make-haze-motion.mjs <instance ui folder> [--out <folder>] [--seconds <n>] [--workers <n>]');
    process.exit(2);
  }
  const glassFile = path.join(ui, 'glass.json');
  if (!fs.existsSync(glassFile)) throw new Error(`${glassFile} is missing`);
  const glass = JSON.parse(fs.readFileSync(glassFile, 'utf8'));
  const load = (f) => import(pathToFileURL(path.resolve(f)).href);
  const haze = await load('engine/ui/glass/haze.ts');
  const { rasterSize } = await load('engine/ui/glass/raster-size.ts');
  const { hazeLayerSize } = await load('engine/ui/glass/haze-classes.ts');
  const texts = Object.fromEntries(ENGINE_SOURCES.map((f) => [f, fs.readFileSync(f, 'utf8')]));
  const slices = sourceSlices(glass, texts);
  const shaderSha256 = sha256(Buffer.from(slices['engine/ui/glass/haze.ts']));
  const { decode } = await initWebp({ encode: false });
  const out = outArg ?? path.join(ui, 'haze-motion');
  fs.mkdirSync(out, { recursive: true });

  /** A layer's still mask at one pixel to a CSS pixel for `cls`, as the alpha plane. */
  const mask = async (kind, i, cls, layer) => {
    const name = maskFile(kind, cls, 1, i);
    const bytes = fs.readFileSync(path.join(ui, HAZE_DIR, name));
    const img = await decode(bytes);
    const want = rasterSize(hazeLayerSize(layer, cls), 1);
    if (img.width !== want.width || img.height !== want.height || want.scale !== 1) throw new Error(`${name} is ${img.width}x${img.height}, and the loop wants the mask at one pixel to a CSS pixel (${want.width}x${want.height}, scale ${want.scale})`);
    const alpha = new Uint8Array(img.width * img.height);
    for (let p = 0; p < alpha.length; p++) alpha[p] = img.data[p * 4 + 3];
    return Object.assign(alpha, { width: img.width, height: img.height });
  };

  const loops = {};
  for (const kind of ['wide', 'narrow']) {
    const layers = layersOf(glass, kind);
    if (layers.length === 0) continue;
    const loop = await renderLoop({ kind, layers, glass, ui, out, seconds, workers, haze, browserArgs: [], mask });
    loops[kind] = { ...loop, shaderSha256 };
    const budget = BUDGET_BYTES[kind];
    const over = loop.layers.filter((l) => l.drawnPeak > l.cap);
    if (over.length) console.log(`  ${kind}: ${over.length} layer(s) are drawn brighter than their cap`);
    for (const src of loop.sources) {
      if (src.bytes > budget) console.log(`  ${src.file}: OVER ITS BUDGET, ${src.bytes} bytes against ${budget}`);
      const loose = src.layers.filter((l) => l.frame0.p999 > 6 || l.frame0.mean > 1);
      if (loose.length) console.log(`  ${src.file}: ${loose.length} layer(s) have a frame 0 over 6/255 (99.9th percentile) or 1/255 (mean) from the still`);
    }
  }
  fs.writeFileSync(path.join(out, RECORD), motionRecord(loops));
  const files = Object.values(loops).flatMap((l) => l.sources.map((src) => src.file)).sort();
  fs.writeFileSync(path.join(out, LICENSES), JSON.stringify([{
    files,
    maker: 'Divided World',
    terms: 'layer',
    work: 'The field\'s haze, moving',
    note: 'Computed by the haze shader in engine/ui/glass/haze.ts, carried round closed paths, from the numbers in ui/glass.json (tools/make-haze-motion.mjs). No one drew them, and a machine-made video may hold no copyright for this license to cover.',
  }], null, 2) + '\n');
  console.log(`  wrote ${path.join(out, RECORD)} and ${files.join(', ')}`);
}

/* Run as the tool, not when a test imports its pieces. */
if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) {
  try {
    await main();
  } catch (e) {
    console.error(`  make-haze-motion: ${e.message}`);
    process.exit(1);
  }
}
