/**
 * Tests for the loop's pieces (tools/haze-motion.mjs), which tools/make-haze-motion.mjs draws, packs and encodes with.
 *
 *   node --test tools/make-haze-motion.test.mjs
 *
 * It is not a build step, as the tool is not: the last two cases draw in headless Chromium (on a canvas of a few dozen pixels, in a second or two), and the
 * build has no browser (tools/build.mjs, OUTSIDE_THE_BUILD). What each holds, and what a poison of it looks like:
 *
 * - the path is closed: a loop's frames times its step is one period, and every orbit is a whole number of turns, so the offset is zero at time 0 and again
 *   at the loop's end (a fractional turn is refused; the shader's own orbit is drawn at the end and held against the start in the browser);
 * - the loop begins at the still haze: the shader the loop draws with, at time 0, draws the engine's own still layer, pixel for pixel on the canvas it is drawn on
 *   (a soft layer's warp that carried a fixed offset, as the prototype's did, fails this);
 * - the packing puts each layer where the record says, and nowhere else;
 * - the record is the same bytes whatever order it was built in;
 * - a shader that has lost a line the loop's is made from is refused, naming it, and not drawn something near.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';
import * as maker from './make-haze-motion.mjs';
import { CODECS, LOOP, LOOP_CLASSES, av1Args, av1CodecFor, codecString, vp9Args, vp9CodecFor, calmFor, diffStats, frameCount, frameTime, lanczosWeights, layersHash, lightRows, loopEntry, motionRecord, movingDrawSource, movingFragment, orbit, packFrame, packLayout, resizeBand, stableJson, stillDrawSource } from './haze-motion.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const load = (f) => import(pathToFileURL(path.join(repo, f)).href);

const SOFT = { kind: 'soft', lit: 'top', scale: [0.7, 1.5], seed: 57, cut: [0.28, 0.9], reach: 0.55, base: 0.09, max: 0.5, drift: { seconds: 90, travel: 80 } };
const SHARP = { kind: 'sharp', lit: 'floor', scale: [1.3, 2.8], seed: 41, cut: [0.32, 0.78], reach: 0.5, base: 0.02, max: 0.6, drift: { seconds: 28, travel: 160 } };
const FIELD = [SOFT, { ...SHARP, lit: 'top', reach: 0.45 }, { ...SOFT, lit: 'floor', reach: 0.7 }, SHARP];

describe('the closed path', () => {
  it('has a whole number of frames, and frames times the step is one period', () => {
    const frames = frameCount(LOOP.seconds, LOOP.fps);
    assert.equal(frames, 576);
    const step = frameTime(1, LOOP.fps);
    assert.equal(frames * step, LOOP.seconds);
    assert.throws(() => frameCount(24, 23.7), /whole number of frames/);
    assert.throws(() => frameCount(0.01, 24), /whole number of frames/);
  });

  it('returns every orbit to its start at the end of the loop, and is zero at the start', () => {
    for (const [k, n, ph] of [[0.2, 1, 0], [0.2, -1, 1.7], [0.14, 2, 2.9], [0.14, -2, 0.4], [0.07, 1, 4.1], [0.07, 1, 5]]) {
      assert.deepEqual(orbit(k, n, ph, 0, LOOP.seconds), [0, 0]);
      const end = orbit(k, n, ph, LOOP.seconds, LOOP.seconds);
      assert.ok(Math.abs(end[0]) < 1e-12 && Math.abs(end[1]) < 1e-12, `${k} ${n} ${ph}: ${end}`);
      const a = orbit(k, n, ph, 5.3, LOOP.seconds);
      const b = orbit(k, n, ph, 5.3 + LOOP.seconds, LOOP.seconds);
      assert.ok(Math.abs(a[0] - b[0]) < 1e-12 && Math.abs(a[1] - b[1]) < 1e-12);
    }
    /* It does move between. */
    assert.ok(Math.hypot(...orbit(0.2, 1, 0, 6, LOOP.seconds)) > 0.1);
  });

  it('refuses an orbit that is not a whole number of turns', () => {
    assert.throws(() => orbit(0.2, 1.5, 0, 1, 24), /whole number/);
  });
});

describe('the packing', () => {
  it('lays the four wide layers out as the prototype did (1440 by 1586), at the class\'s 0.75', () => {
    const layout = packLayout(FIELD, LOOP_CLASSES.wide, LOOP.packScale);
    assert.deepEqual(layout.view, { width: 1440, height: 720 });
    assert.deepEqual(layout.bands.map((b) => b.rect.height), [398, 324, 504, 360]);
    assert.deepEqual(layout.bands.map((b) => b.rect.y), [0, 398, 722, 1226]);
    assert.equal(layout.height, 1586);
    assert.equal(layout.width % 2 + layout.height % 2, 0, 'the frame is even in both directions, as yuv420p needs');
    /* A top-lit layer's band is the view's top rows, a floor-lit one's the bottom. */
    assert.deepEqual(layout.bands.map((b) => b.view), [{ y: 0, height: 398 }, { y: 0, height: 324 }, { y: 216, height: 504 }, { y: 360, height: 360 }]);
  });

  it('puts each layer at the rect the record says, and nothing else in it', () => {
    const layout = packLayout(FIELD, { width: 100, height: 60 }, 0.75);
    const planes = layout.bands.map((b) => new Uint8Array(b.rect.width * b.rect.height).fill(b.layer + 1));
    const frame = packFrame(layout, planes);
    const entry = loopEntry({ layersSha256: 'a', shaderSha256: 'b', seconds: 1, fps: 1, frames: 1, css: { width: 100, height: 60 }, layout, layers: layout.bands.map(() => ({ drawnPeak: 1, cap: 2 })), sources: [] });
    assert.equal(entry.layers.length, 4);
    for (const l of entry.layers) {
      const { x, y, width, height } = l.rect;
      for (let r = 0; r < layout.height; r++) {
        for (let c = 0; c < layout.width; c++) {
          const inside = r >= y && r < y + height && c >= x && c < x + width;
          if (inside) assert.equal(frame[r * layout.width + c], l.layer + 1, `layer ${l.layer} at ${c},${r}`);
        }
      }
    }
    /* The bands tile the frame with no gap and no overlap, so every byte of it was written by exactly one layer. */
    assert.ok(frame.every((v) => v >= 1 && v <= 4));
    assert.equal(entry.layers.reduce((n, l) => n + l.rect.width * l.rect.height, 0), frame.length);
  });

  it('refuses a plane that is not its rect\'s size', () => {
    const layout = packLayout([SOFT], { width: 100, height: 60 }, 0.75);
    assert.throws(() => packFrame(layout, [new Uint8Array(3)]), /not 74 by 34|bytes, not/);
  });

  it('finds the rows a layer\'s light reaches, from the edge it is lit from', () => {
    assert.deepEqual(lightRows(SOFT, 960), { first: 0, rows: 532 });
    assert.deepEqual(lightRows(SHARP, 960), { first: 960 - 484, rows: 484 });
    assert.deepEqual(lightRows({ ...SOFT, reach: 1 }, 100), { first: 0, rows: 100 });
  });
});

describe('the resampler', () => {
  it('keeps a flat plane flat and a band of zeros zero', () => {
    const plane = new Uint8Array(40 * 30).fill(100);
    const out = resizeBand(plane, 0, 30, { width: 40, height: 30 }, { width: 30, height: 22 }, 0, 22);
    assert.ok(out.every((v) => v === 100));
    /* A plane that holds only the top ten rows is zero below them, so the output rows far below hold zero. */
    const top = resizeBand(new Uint8Array(40 * 10).fill(200), 0, 10, { width: 40, height: 30 }, { width: 30, height: 22 }, 0, 22);
    assert.equal(top[21 * 30 + 5], 0);
    assert.equal(top[2 * 30 + 5], 200);
  });

  it('never draws a band above its layer\'s cap, where the filter rings past a hard edge', () => {
    /* A hard edge from 0 to 100: Lanczos overshoots it (to about 108), so a cap of 100 is what holds it. */
    const plane = new Uint8Array(60 * 30);
    for (let r = 0; r < 30; r++) for (let c = 30; c < 60; c++) plane[r * 60 + c] = 100;
    const dst = { width: 40, height: 20 };
    const free = resizeBand(plane, 0, 30, { width: 60, height: 30 }, dst, 0, 20);
    assert.ok(Math.max(...free) > 100, 'the filter rings above the edge, which is what the cap is for');
    const capped = resizeBand(plane, 0, 30, { width: 60, height: 30 }, dst, 0, 20, 100);
    assert.equal(Math.max(...capped), 100);
    assert.deepEqual(Array.from(capped), Array.from(free, (v) => Math.min(v, 100)));
  });

  it('encodes with the temporal filter off, so frame 0 is not blended with its neighbors (#1522)', () => {
    const args = av1Args(576);
    const i = args.indexOf('-arnr-strength');
    assert.ok(i >= 0, args.join(' '));
    assert.equal(args[i + 1], '0');
    assert.equal(args[args.indexOf('-g') + 1], '576');
    /* crf 32, not the prototype's 34: with the temporal filter off, 34 left the wide sharp floor layer's frame 0 at 7/255 (99.9th percentile), over the bound of 6 (#1522). */
    assert.equal(args[args.indexOf('-crf') + 1], '32');
  });

  it('has weights that sum to one', () => {
    for (const { w } of lanczosWeights(1920, 1440)) assert.ok(Math.abs(w.reduce((a, b) => a + b, 0) - 1) < 1e-9);
  });

  it('counts how far two planes are apart', () => {
    const s = diffStats(Uint8Array.of(0, 10, 20, 30), Uint8Array.of(0, 10, 23, 30));
    assert.equal(s.max, 3);
    assert.equal(s.mean, 0.75);
  });
});

describe('the codecs', () => {
  it('gives each codec its string, and refuses another', () => {
    assert.equal(av1CodecFor(1440, 1586), 'av01.0.08M.08');
    assert.equal(vp9CodecFor(1440, 1586, 24), 'vp09.00.50.08');
    assert.equal(vp9CodecFor(1920, 1080, 60), 'vp09.00.41.08');
    assert.equal(vp9CodecFor(1000, 100, 24), 'vp09.00.21.08');
    assert.equal(codecString('av1', 442, 1184, 24), 'av01.0.04M.08');
    assert.equal(codecString('vp9', 442, 1184, 24), 'vp09.00.30.08');
    assert.throws(() => codecString('h264', 1, 1, 1));
  });

  it('writes av1 then vp9, each with its own arguments', () => {
    assert.deepEqual(CODECS.map((c) => [c.name, c.ext]), [['av1', 'av1'], ['vp9', 'vp9']]);
    assert.equal(CODECS[0].args, av1Args);
    assert.deepEqual(vp9Args(48), ['-c:v', 'libvpx-vp9', '-crf', '40', '-b:v', '0', '-deadline', 'good', '-cpu-used', '1', '-row-mt', '1', '-pix_fmt', 'yuv420p', '-g', '48', '-an']);
    assert.equal(CODECS[1].args, vp9Args);
  });
});

describe('the record', () => {
  const layout = packLayout(FIELD, { width: 100, height: 60 }, 0.75);
  const source = (name, bytes, peak) => ({ name, file: `wide.${name}.webm`, bytes, sha256: name[0].repeat(64), layers: layout.bands.map((b) => ({ peak: peak + b.layer, frame0: { max: 2, p999: 1, mean: 0.123456 } })) });
  const loop = () => ({ layersSha256: layersHash(FIELD), shaderSha256: 'b', seconds: 24, fps: 24, frames: 576, css: { width: 100, height: 60 }, layout, layers: layout.bands.map((b) => ({ drawnPeak: 90 + b.layer, cap: 128 })), sources: [source('av1', 12345, 100), source('vp9', 23456, 110)] });

  it('is the same bytes whatever order it was built in', () => {
    const a = motionRecord({ wide: loop(), narrow: loop() });
    const b = motionRecord({ narrow: loop(), wide: loop() });
    assert.equal(a, b);
    assert.deepEqual(Object.keys(JSON.parse(a)), ['narrow', 'wide']);
    const keys = Object.keys(JSON.parse(a).wide);
    assert.deepEqual(keys, [...keys].sort());
    assert.equal(stableJson({ b: 1, a: { d: [{ z: 1, y: 2 }], c: 0 } }), '{\n  "a": {\n    "c": 0,\n    "d": [\n      {\n        "y": 2,\n        "z": 1\n      }\n    ]\n  },\n  "b": 1\n}\n');
  });

  it('keeps each layer\'s rect, cap and drawn peak on the loop, and has no file of its own', () => {
    const wide = JSON.parse(motionRecord({ wide: loop() })).wide;
    assert.deepEqual(Object.keys(wide).sort(), ['css', 'fps', 'frames', 'height', 'layers', 'layersSha256', 'seconds', 'shaderSha256', 'sources', 'view', 'width']);
    assert.deepEqual(wide.layers.map((l) => l.drawnPeak), [90, 91, 92, 93]);
    assert.deepEqual(wide.layers.map((l) => l.cap), [128, 128, 128, 128]);
    assert.deepEqual(Object.keys(wide.layers[0]).sort(), ['cap', 'drawnPeak', 'layer', 'lit', 'rect', 'view']);
    assert.deepEqual(wide.layers.map((l) => l.rect.y), layout.bands.map((b) => b.rect.y));
  });

  it('records each source with its codec string, file, bytes, hash and decoded layers', () => {
    const wide = JSON.parse(motionRecord({ wide: loop() })).wide;
    assert.deepEqual(wide.sources.map((s) => [s.name, s.codec, s.file, s.bytes]), [['av1', codecString('av1', layout.width, layout.height, 24), 'wide.av1.webm', 12345], ['vp9', codecString('vp9', layout.width, layout.height, 24), 'wide.vp9.webm', 23456]]);
    assert.equal(wide.sources[1].sha256, 'v'.repeat(64));
    assert.deepEqual(Object.keys(wide.sources[0]).sort(), ['bytes', 'codec', 'file', 'layers', 'name', 'sha256']);
    assert.deepEqual(wide.sources[1].layers.map((l) => l.peak), [110, 111, 112, 113]);
    assert.deepEqual(wide.sources[0].layers[0], { layer: 0, peak: 100, frame0MaxDiff: 2, frame0P999Diff: 1, frame0MeanDiff: 0.1235 });
  });

  it('hashes the layers it was rendered from, and a changed seed is another hash', () => {
    assert.equal(layersHash(FIELD), layersHash(JSON.parse(JSON.stringify(FIELD))));
    assert.notEqual(layersHash(FIELD), layersHash([{ ...SOFT, seed: 58 }, ...FIELD.slice(1)]));
  });
});

describe('the shader', () => {
  let haze;
  before(async () => { haze = await load('engine/ui/glass/haze.ts'); });

  it('is made from the engine\'s by exact replacements, and refuses where one is not there', () => {
    const moving = movingFragment(haze.HAZE_FRAGMENT);
    assert.ok(moving.includes('softT(p)') && moving.includes('orbit(u_rho, 1., 4.1)') && moving.includes('uniform float u_t;'));
    assert.ok(!moving.includes('u_t * 37'), 'the dither has no clock in it');
    for (const snippet of ['return fbm6(p + 2.6 * r);', 'uniform float u_lean;\n', 'density = smoothstep(u_cut.x, u_cut.y, fbm4(p));']) {
      assert.throws(() => movingFragment(haze.HAZE_FRAGMENT.replace(snippet, '')), /exactly once/);
    }
    assert.throws(() => movingFragment(haze.HAZE_FRAGMENT + haze.HAZE_FRAGMENT), /exactly once/);
    assert.throws(() => movingDrawSource({ ...haze, drawHaze: () => {} }), /draw call of drawHaze/);
  });
});

describe('the loop in a browser', () => {
  let browser;
  let page;
  let moving;
  let still;
  before(async () => {
    const haze = await load('engine/ui/glass/haze.ts');
    moving = movingDrawSource(haze);
    still = stillDrawSource(haze);
    browser = await chromium.launch();
    page = await browser.newPage();
  });
  after(async () => { await browser?.close(); });

  /** One layer's alpha plane (top row first) from the still draw, or from the loop's at `t`, on a canvas of `px`. */
  const drawn = (layer, css, px, t) => page.evaluate(({ moving, still, layer, css, px, t, calm }) => {
    const draw = new Function(t === null ? still : moving)();
    globalThis.__hazeMotion = t === null ? null : { t, loop: 24, eddy: calm.eddy, eddyL: calm.eddyL, rho: calm.rho, scissor: null };
    const canvas = document.createElement('canvas');
    draw(canvas, layer, css, px);
    const gl = canvas.getContext('webgl');
    const buf = new Uint8Array(px.width * px.height * 4);
    gl.readPixels(0, 0, px.width, px.height, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    return Array.from({ length: px.width * px.height }, (_, i) => buf[i * 4 + 3]);
  }, { moving, still, layer, css, px, t, calm: calmFor(layer) });

  const css = { width: 160, height: 96 };
  for (const layer of FIELD) {
    const name = `${layer.kind} ${layer.lit} seed ${layer.seed}`;
    it(`${name}: frame 0 is the engine's still draw, and the end of the loop is frame 0 again`, async () => {
      const mask = await drawn(layer, css, css, null);
      const first = await drawn(layer, css, css, 0);
      const end = await drawn(layer, css, css, 24);
      const middle = await drawn(layer, css, css, 7);
      assert.ok(mask.some((v) => v > 10), 'the still layer holds some haze');
      assert.ok(diffStats(Uint8Array.from(first), Uint8Array.from(mask)).max <= 1, `frame 0 against the still: ${JSON.stringify(diffStats(Uint8Array.from(first), Uint8Array.from(mask)))}`);
      assert.ok(diffStats(Uint8Array.from(end), Uint8Array.from(first)).max <= 1, `the loop's end against frame 0: ${JSON.stringify(diffStats(Uint8Array.from(end), Uint8Array.from(first)))}`);
      assert.ok(diffStats(Uint8Array.from(middle), Uint8Array.from(first)).mean > 0.05, 'it moves in between');
    });
  }
});

describe('the encoders', () => {
  const run = (script) => ['-e', script];
  const HEALTHY = "let n = 0; process.stdin.on('data', (c) => { n += c.length; }); process.stdin.on('end', () => { require('node:fs').writeFileSync(process.argv[1], String(n)); process.exit(0); });";
  const DYING = "process.stdin.once('data', () => process.exit(1));";
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'encoders-'));
  after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const spec = (file, script) => ({ file, args: [...run(script), path.join(tmp, file)] });
  const frame = Buffer.alloc(65536, 1);

  it('fails naming the file of an encoder that dies while frames keep coming, and does not hang', { timeout: 20000 }, async () => {
    const enc = maker.startEncoders([spec('wide.av1.webm', HEALTHY), spec('wide.vp9.webm', DYING)], process.execPath);
    await assert.rejects(async () => {
      for (let f = 0; f < 200; f++) await enc.write(frame);
      await enc.finish();
    }, /wide\.vp9\.webm.*could not encode|could not encode.*wide\.vp9\.webm/);
  });

  it('feeds every encoder every byte, and finishes when all are done', { timeout: 20000 }, async () => {
    const enc = maker.startEncoders([spec('a.webm', HEALTHY), spec('b.webm', HEALTHY)], process.execPath);
    for (let f = 0; f < 50; f++) await enc.write(frame);
    await enc.finish();
    for (const f of ['a.webm', 'b.webm']) {
      assert.equal(fs.readFileSync(path.join(tmp, f), 'utf8'), String(50 * frame.length));
    }
  });
});
