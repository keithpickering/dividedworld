/**
 * Time Machine's tape noise (docs/plans/2026-12-13-time-machine-tape-plan.md, Task 2; made by
 * docs/research/2026-12-13-time-machine-tape/tape.py from a fixed seed). This test decodes the pictures (tools/webp-wasm.mjs) and holds: the
 * folder is exactly the files licenses.json lists, each picture's size, every visible pixel is pure white or pure black (its strength is its
 * alpha), the snow (`grain.webp`) is faint enough that the words under it keep their contrast (alpha at most 0.12 anywhere and 0.02 on average), and the
 * folder is at most 40 KB. `tintFaults` and `snowFaults` are pure, so the last tests drive them red on a gray pixel and a heavy snow.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { initWebp } from '../../../../tools/webp-wasm.mjs';

const art = path.join(path.dirname(fileURLToPath(import.meta.url)), 'art');
const BUDGET = 40 * 1024;
const SNOW_MAX = 0.12;
const SNOW_MEAN = 0.02;

/** Each picture's size in pixels: drawn at half that. */
const SIZES: Record<string, [number, number]> = {
  'noise-band.webp': [1024, 56],
  'noise-foot.webp': [1024, 18],
  'grain.webp': [256, 256],
};

interface Pic { width: number; height: number; data: Uint8ClampedArray }
const webp = await initWebp({ encode: false });
const load = (file: string): Promise<Pic> => webp.decode(fs.readFileSync(path.join(art, file))) as Promise<Pic>;

/** Faults of a picture whose visible pixels must be pure white or pure black. */
export function tintFaults(name: string, p: Pic): string[] {
  for (let i = 0; i < p.width * p.height; i += 1) {
    if (p.data[i * 4 + 3] === 0) continue;
    const [r, g, b] = [p.data[i * 4]!, p.data[i * 4 + 1]!, p.data[i * 4 + 2]!];
    if (!((r === 0 && g === 0 && b === 0) || (r === 255 && g === 255 && b === 255))) return [`${name}: pixel ${i} is ${r},${g},${b}, neither white nor black`];
  }
  return [];
}

/** Faults of the snow: an alpha over SNOW_MAX anywhere, or a mean over SNOW_MEAN. */
export function snowFaults(name: string, p: Pic): string[] {
  let max = 0;
  let sum = 0;
  const n = p.width * p.height;
  for (let i = 0; i < n; i += 1) {
    const a = p.data[i * 4 + 3]! / 255;
    max = Math.max(max, a);
    sum += a;
  }
  const faults: string[] = [];
  if (max > SNOW_MAX) faults.push(`${name}: alpha reaches ${max.toFixed(3)}, over ${SNOW_MAX}`);
  if (sum / n > SNOW_MEAN) faults.push(`${name}: mean alpha ${(sum / n).toFixed(4)}, over ${SNOW_MEAN}`);
  return faults;
}

const pic = (w: number, h: number, px: [number, number, number, number]): Pic => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i += 1) data.set(px, i * 4);
  return { width: w, height: h, data };
};

test('the folder holds the files licenses.json lists, and no other', () => {
  const licenses = JSON.parse(fs.readFileSync(path.join(art, 'licenses.json'), 'utf8')) as { files: string[] }[];
  const listed = licenses.flatMap((l) => l.files).sort();
  assert.deepEqual(listed, Object.keys(SIZES).sort());
  assert.deepEqual(fs.readdirSync(art).filter((f) => f !== 'licenses.json').sort(), listed);
});

test('each picture is its size', async () => {
  for (const [file, [w, h]] of Object.entries(SIZES)) {
    const p = await load(file);
    assert.deepEqual([file, p.width, p.height], [file, w, h]);
  }
});

test('every visible pixel is pure white or pure black', async () => {
  for (const file of Object.keys(SIZES)) assert.deepEqual(tintFaults(file, await load(file)), []);
});

test('the snow is faint: alpha at most 0.12 anywhere, 0.02 on average', async () => {
  assert.deepEqual(snowFaults('grain.webp', await load('grain.webp')), []);
});

test('the folder is at most 40 KB', () => {
  const total = fs.readdirSync(art).reduce((n, f) => n + fs.statSync(path.join(art, f)).size, 0);
  assert.ok(total <= BUDGET, `the art folder is ${total} bytes, over ${BUDGET}`);
});

test('tintFaults finds a gray pixel and passes white and black', () => {
  assert.equal(tintFaults('gray', pic(2, 2, [128, 128, 128, 200])).length, 1);
  assert.deepEqual(tintFaults('white', pic(2, 2, [255, 255, 255, 200])), []);
  assert.deepEqual(tintFaults('black', pic(2, 2, [0, 0, 0, 200])), []);
  assert.deepEqual(tintFaults('clear gray', pic(2, 2, [128, 128, 128, 0])), []);
});

/** A 100 by 100 snow, clear but for one pixel of alpha `peak` out of 255 and `dots` more of alpha 30, each adding 30/255 of a ten-thousandth to the mean. */
const snow = (peak: number, dots = 0): Pic => {
  const p = pic(100, 100, [255, 255, 255, 0]);
  p.data[3] = peak;
  for (let i = 1; i <= dots; i += 1) p.data[i * 4 + 3] = 30;
  return p;
};

test('snowFaults holds the peak at 0.12: 30 of 255 passes, 31 fails', () => {
  assert.deepEqual(snowFaults('clear', snow(0)), []);
  assert.deepEqual(snowFaults('at the peak', snow(30)), []);
  assert.match(snowFaults('over the peak', snow(31)).join(), /alpha reaches/);
});

test('snowFaults holds the mean at 0.02: 1650 dots of 30 pass, 1750 fail', () => {
  assert.deepEqual(snowFaults('mean 0.0194', snow(0, 1650)), []);
  assert.match(snowFaults('mean 0.0206', snow(0, 1750)).join(), /mean alpha/);
});
