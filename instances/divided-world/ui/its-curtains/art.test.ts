/**
 * It's Curtains' rendered art (docs/plans/2026-12-13-its-curtains-renders-plan.md, Task 2; the pipeline is
 * docs/research/2026-12-13-its-curtains-renders/drape.py). The pictures are drawn for a pleat 100 px wide and a swag 200 px wide at twice
 * that density. This test decodes them (tools/webp-wasm.mjs) and holds: the folder is exactly the files licenses.json lists, each picture's
 * size, a shade carries no color (black, alpha alone) and a light none either (white), the run is the same in every row, the heading's last row
 * and the hem's first row meet the run (within 2 of 255 in alpha), and the folder is at most 500 KB. `joinFaults` and `colorFaults` are pure,
 * so the last tests drive them red with a heading that steps away from the run and a shade that is not black.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { initWebp } from '../../../../tools/webp-wasm.mjs';

const art = path.join(path.dirname(fileURLToPath(import.meta.url)), 'art');
const BUDGET = 500 * 1024;
const HALF = 2400;

/** Each picture's size in pixels. */
const SIZES: Record<string, [number, number]> = {
  'drape-top-shade.webp': [HALF, 336], 'drape-top-light.webp': [HALF, 336],
  'drape-run-shade.webp': [HALF, 4], 'drape-run-light.webp': [HALF, 4],
  'drape-hem-shade.webp': [HALF, 272], 'drape-hem-light.webp': [HALF, 272],
  'swag-shape.webp': [2400, 156], 'swag-shade.webp': [2400, 156], 'swag-light.webp': [2400, 156], 'swag-trim.webp': [2400, 156],
  'tassel.webp': [48, 96],
};

interface Pic { width: number; height: number; data: Uint8ClampedArray }
const webp = await initWebp({ encode: false });
const load = (file: string): Promise<Pic> => webp.decode(fs.readFileSync(path.join(art, file))) as Promise<Pic>;
const alphaRow = (p: Pic, y: number): number[] => Array.from({ length: p.width }, (_, x) => p.data[(y * p.width + x) * 4 + 3]!);

/** Faults of a shade (`want` 0) or a light (`want` 255): any visible pixel whose RGB is not that gray level, within `tol`. */
export function colorFaults(name: string, p: Pic, want: number, tol = 3): string[] {
  let worst = 0;
  for (let i = 0; i < p.width * p.height; i += 1) {
    if (p.data[i * 4 + 3] === 0) continue;
    for (let c = 0; c < 3; c += 1) worst = Math.max(worst, Math.abs(p.data[i * 4 + c]! - want));
  }
  return worst > tol ? [`${name}: a visible pixel is ${worst} off ${want ? 'white' : 'black'}; a ${want ? 'light' : 'shade'} is alpha alone`] : [];
}

/** Faults of a join: the largest alpha difference between two rows, over `tol`. */
export function joinFaults(name: string, a: number[], b: number[], tol = 2): string[] {
  if (a.length !== b.length) return [`${name}: a row ${a.length} wide meets one ${b.length} wide`];
  const worst = Math.max(...a.map((v, i) => Math.abs(v - b[i]!)));
  return worst > tol ? [`${name}: meets the run with a step of ${worst} of 255 in alpha, over ${tol}`] : [];
}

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

test('the shades are black and the lights white, alpha alone', async () => {
  for (const file of Object.keys(SIZES)) {
    if (file.endsWith('-shade.webp')) assert.deepEqual(colorFaults(file, await load(file), 0), []);
    if (file.endsWith('-light.webp')) assert.deepEqual(colorFaults(file, await load(file), 255), []);
  }
});

test('the run is the same in every row', async () => {
  for (const file of ['drape-run-shade.webp', 'drape-run-light.webp']) {
    const p = await load(file);
    for (let y = 1; y < p.height; y += 1) assert.deepEqual(alphaRow(p, y), alphaRow(p, 0), `${file} row ${y}`);
  }
});

test("the heading's last row and the hem's first row equal the run's, within 2 of 255", async () => {
  for (const layer of ['shade', 'light']) {
    const run = alphaRow(await load(`drape-run-${layer}.webp`), 0);
    const top = await load(`drape-top-${layer}.webp`), hem = await load(`drape-hem-${layer}.webp`);
    assert.deepEqual(joinFaults(`drape-top-${layer}.webp`, alphaRow(top, top.height - 1), run), []);
    assert.deepEqual(joinFaults(`drape-hem-${layer}.webp`, alphaRow(hem, 0), run), []);
  }
});

test('the folder is at most 500 KB', () => {
  const total = fs.readdirSync(art).reduce((n, f) => n + fs.statSync(path.join(art, f)).size, 0);
  assert.ok(total <= BUDGET, `the art totals ${total} bytes, over the ${BUDGET} budget`);
});

test('the guards are red on a heading that steps away from the run and on a shade that is not black', () => {
  const run = Array.from({ length: 8 }, () => 100);
  assert.equal(joinFaults('top', run.map((v, i) => (i === 3 ? v + 9 : v)), run).length, 1);
  assert.deepEqual(joinFaults('top', run.map((v, i) => (i === 3 ? v + 2 : v)), run), []);
  assert.equal(joinFaults('top', run.slice(1), run).length, 1);
  const gray: Pic = { width: 1, height: 1, data: new Uint8ClampedArray([40, 40, 40, 200]) };
  assert.equal(colorFaults('shade', gray, 0).length, 1);
  assert.equal(colorFaults('light', gray, 255).length, 1);
  assert.deepEqual(colorFaults('shade', { ...gray, data: new Uint8ClampedArray([0, 0, 0, 200]) }, 0), []);
});
