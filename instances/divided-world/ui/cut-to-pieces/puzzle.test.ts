import assert from 'node:assert/strict';
import { test } from 'node:test';
import { seeded } from '../seeded.ts';
import {
  SNAP, deal, drop, gridFor, heapOf, heldIn, kindOf, outline, padOf, parseKept, pictureTall, placed, putAt, reachOf, sidesOf, solved,
  type Kept, type Side, type Sides,
} from './puzzle.ts';

const side = (cut: -1 | 0 | 1, off = 0): Side => ({ cut, off });
const all = (s: Side): Sides => ({ top: s, right: s, bottom: s, left: s });
/** Every piece loose at (0.5, 0.5), so a case sets only what it is about. */
const kept = (cols: number, rows: number, seed = 1): Kept => ({ cols, rows, seed, at: Array.from({ length: cols * rows }, () => [0.5, 0.5] as const) });
const put = (k: Kept, piece: number, to: readonly [number, number] | null): Kept => ({ ...k, at: k.at.map((a, i) => (i === piece ? to : a)) });
const SIDES = ['top', 'right', 'bottom', 'left'] as const;

/* The expected strings are what the bench's own `outline` (docs/research/2026-12-27-jigsaw/02-bench.html) returns for these cells, with its tab of 0.24. */
test('draws the path the bench draws', () => {
  const cell = { w: 100, h: 90 };
  assert.equal(outline(cell, all(side(0)), 30), 'M30 30 L130.0 30.0 L130.0 120.0 L30.0 120.0 L30.0 30.0Z');
  assert.equal(outline(cell, all(side(1)), 30), 'M30 30 L69.2 30.0 C74.6 30.0 75.7 25.7 72.4 20.3 C62.7 4.1 97.3 4.1 87.6 20.3 C84.3 25.7 85.4 30.0 90.8 30.0 L130.0 30.0 L130.0 64.2 C130.0 69.6 134.3 70.7 139.7 67.4 C155.9 57.7 155.9 92.3 139.7 82.6 C134.3 79.3 130.0 80.4 130.0 85.8 L130.0 120.0 L90.8 120.0 C85.4 120.0 84.3 124.3 87.6 129.7 C97.3 145.9 62.7 145.9 72.4 129.7 C75.7 124.3 74.6 120.0 69.2 120.0 L30.0 120.0 L30.0 85.8 C30.0 80.4 25.7 79.3 20.3 82.6 C4.1 92.3 4.1 57.7 20.3 67.4 C25.7 70.7 30.0 69.6 30.0 64.2 L30.0 30.0Z');
  assert.equal(outline(cell, all(side(-1)), 30), 'M30 30 L69.2 30.0 C74.6 30.0 75.7 34.3 72.4 39.7 C62.7 55.9 97.3 55.9 87.6 39.7 C84.3 34.3 85.4 30.0 90.8 30.0 L130.0 30.0 L130.0 64.2 C130.0 69.6 125.7 70.7 120.3 67.4 C104.1 57.7 104.1 92.3 120.3 82.6 C125.7 79.3 130.0 80.4 130.0 85.8 L130.0 120.0 L90.8 120.0 C85.4 120.0 84.3 115.7 87.6 110.3 C97.3 94.1 62.7 94.1 72.4 110.3 C75.7 115.7 74.6 120.0 69.2 120.0 L30.0 120.0 L30.0 85.8 C30.0 80.4 34.3 79.3 39.7 82.6 C55.9 92.3 55.9 57.7 39.7 67.4 C34.3 70.7 30.0 69.6 30.0 64.2 L30.0 30.0Z');
  assert.equal(outline(cell, { top: side(1, 0.08), right: side(-1, -0.05), bottom: side(-1, 0.03), left: side(1, -0.1) }, 30),
    'M30 30 L77.2 30.0 C82.6 30.0 83.7 25.7 80.4 20.3 C70.7 4.1 105.3 4.1 95.6 20.3 C92.3 25.7 93.4 30.0 98.8 30.0 L130.0 30.0 L130.0 59.7 C130.0 65.1 125.7 66.2 120.3 62.9 C104.1 53.2 104.1 87.8 120.3 78.1 C125.7 74.8 130.0 75.9 130.0 81.3 L130.0 120.0 L93.8 120.0 C88.4 120.0 87.3 115.7 90.6 110.3 C100.3 94.1 65.7 94.1 75.4 110.3 C78.7 115.7 77.6 120.0 72.2 120.0 L30.0 120.0 L30.0 76.8 C30.0 71.4 25.7 70.3 20.3 73.6 C4.1 83.3 4.1 48.7 20.3 58.4 C25.7 61.7 30.0 60.6 30.0 55.2 L30.0 30.0Z');
  assert.equal(outline({ w: 65, h: 140 }, { top: side(0), right: side(1, 0.1), bottom: side(-1, -0.07), left: side(0) }, 20),
    'M20 20 L85.0 20.0 L85.0 96.2 C85.0 100.1 88.1 100.9 92.0 98.5 C103.7 91.5 103.7 116.5 92.0 109.5 C88.1 107.1 85.0 107.9 85.0 111.8 L85.0 160.0 L55.8 160.0 C51.8 160.0 51.1 156.9 53.4 153.0 C60.4 141.3 35.5 141.3 42.5 153.0 C44.8 156.9 44.0 160.0 40.1 160.0 L20.0 160.0 L20.0 20.0Z');
});

test('takes cells of exactly a finger, and a picture a hair under makes none', () => {
  /* On 88 wide only 2 columns can serve, and 12 pieces then need 6 rows of 44. */
  assert.deepEqual(gridFor({ w: 88, h: 264 }, 12), { cols: 2, rows: 6 });
  assert.equal(pictureTall({ w: 88, h: 100 }, 12), 264);
  assert.equal(pictureTall({ w: 87.9, h: 100 }, 12), 560);
  assert.equal(pictureTall({ w: 390, h: 300.5 }, 12), 300.5);
});

test('takes the longest shorter side where no grid has finger-sized cells', () => {
  assert.deepEqual(gridFor({ w: 100, h: 560 }, 48), { cols: 3, rows: 16 });
  assert.deepEqual(gridFor({ w: 560, h: 100 }, 48), { cols: 16, rows: 3 });
});

test('deals every piece inside the picture and clear of a click, whatever the random does', () => {
  const randoms = [0, 0.25, 0.5, 0.75, 0.999999, 1 - 2 ** -53];
  const pictures = [{ w: 1, h: 1 }, { w: 3, h: 1000 }, { w: 1000, h: 3 }, { w: 390, h: 560 }, { w: 0.001, h: 7 }];
  for (const value of randoms) {
    for (const picture of pictures) {
      for (const count of [12, 24, 48] as const) {
        const k = deal(picture, count, () => value);
        const short = Math.min(picture.w / k.cols, picture.h / k.rows);
        k.at.forEach((a, piece) => {
          const [x, y] = a!;
          const why = `${value} on ${picture.w} by ${picture.h}, piece ${piece}: ${x}, ${y}`;
          assert.ok(x >= 0 && x <= (k.cols - 1) / k.cols + 1e-12 && y >= 0 && y <= (k.rows - 1) / k.rows + 1e-12, `outside, ${why}`);
          const away = Math.hypot((x - (piece % k.cols) / k.cols) * picture.w, (y - Math.floor(piece / k.cols) / k.rows) * picture.h);
          assert.ok(away > SNAP * short, `would click, ${why}`);
        });
      }
    }
  }
});

test('draws the seed and each place from the random', () => {
  assert.equal(deal({ w: 390, h: 560 }, 12, () => 0).seed, 0);
  assert.equal(deal({ w: 390, h: 560 }, 12, () => 0.5).seed, 2 ** 31);
  /* 3 by 4, cells 130 by 140: the first piece has no room on the left of its place, so it starts two clicks to the right of it. */
  const low = deal({ w: 390, h: 560 }, 12, () => 0);
  assert.ok(Math.abs(low.at[0]![0] - (2 * SNAP * 130) / 390) < 1e-12, String(low.at[0]));
  assert.equal(low.at[0]![1], 0);
  const mid = deal({ w: 390, h: 560 }, 12, () => 0.5);
  assert.equal(mid.at[0]![1], 0.375);
  /* The middle column's piece has room on both sides of its place, and the draw picks the side. */
  assert.ok(low.at[1]![0] === 0, String(low.at[1]));
  assert.ok(deal({ w: 390, h: 560 }, 12, () => 0.999999).at[1]![0] > 0.66, 'never reaches the right end');
});

test('cuts from the whole seed, with nudges that use the range and no more', () => {
  let low = 0;
  let high = 0;
  const cuts = new Set<number>();
  for (const seed of [0, -1, -(2 ** 53 - 1), 2 ** 53 - 1, ...Array.from({ length: 200 }, (_, i) => i + 1)]) {
    const k = kept(4, 6, seed);
    for (let piece = 0; piece < 24; piece++) {
      const s = sidesOf(k, piece);
      for (const name of SIDES) {
        low = Math.min(low, s[name].off);
        high = Math.max(high, s[name].off);
        cuts.add(s[name].cut);
      }
    }
  }
  assert.ok(low >= -0.1 && low < -0.098, String(low));
  assert.ok(high <= 0.1 && high > 0.098, String(high));
  assert.deepEqual([...cuts].sort(), [-1, 0, 1]);
  assert.notDeepEqual(sidesOf(kept(4, 6, 1), 5), sidesOf(kept(4, 6, -1), 5));
});

test('a side is the same whichever of its two pieces is asked, and two sides of one piece differ', () => {
  const k = kept(4, 6, 77);
  assert.deepEqual(sidesOf(k, 5).right, { cut: 0 - sidesOf(k, 6).left.cut, off: sidesOf(k, 6).left.off });
  assert.deepEqual(sidesOf(k, 5).bottom, { cut: 0 - sidesOf(k, 9).top.cut, off: sidesOf(k, 9).top.off });
  assert.notEqual(sidesOf(k, 5).right.off, sidesOf(k, 5).bottom.off);
});

test('counts two borders as a corner and one as an edge', () => {
  const grid = { cols: 3, rows: 4 };
  assert.deepEqual(Array.from({ length: 12 }, (_, p) => kindOf(grid, p)[0]).join(''), 'ceceieeiecec');
});

test('heaps by kind, mixed by the seed, and keeps the survivors in order', () => {
  const k = kept(4, 6, 5);
  const heap = heapOf(k);
  assert.deepEqual(heap.map((p) => kindOf(k, p)[0]).join(''), 'cccceeeeeeeeeeeeiiiiiiii');
  assert.notDeepEqual(heap.slice(4, 16), [...heap.slice(4, 16)].sort((a, b) => a - b));
  assert.notDeepEqual(heapOf(kept(4, 6, 6)), heap);
  assert.deepEqual(heapOf(put(k, heap[7]!, null)), heap.filter((p) => p !== heap[7]));
});

/* 2 by 2 on 200 by 200: cells of 100, so a click reaches 22px, which is 0.11 of the picture. */
const square = { w: 200, h: 200 };

test('clicks at exactly the reach, on the shorter side, and not a hair past it', () => {
  assert.equal(drop(kept(2, 2), 0, [0.11, 0], square).at[0], null);
  assert.deepEqual(drop(kept(2, 2), 0, [0.1101, 0], square).at[0], [0.1101, 0]);
  const wide = { w: 400, h: 200 };
  assert.equal(drop(kept(2, 2), 0, [0.055, 0], wide).at[0], null);
  assert.deepEqual(drop(kept(2, 2), 0, [0.1, 0], wide).at[0], [0.1, 0]);
  assert.equal(drop(kept(2, 2), 3, [0.5, 0.61], square).at[3], null);
  assert.deepEqual(drop(kept(2, 2), 3, [0.58, 0.58], square).at[3], [0.58, 0.58]);
});

test('holds 0.7 of the cell in, and keeps no negative zero', () => {
  const k = kept(2, 2);
  assert.deepEqual(drop(k, 1, [-9, -9], square).at[1], [(0.7 - 1) / 2, (0.7 - 1) / 2]);
  assert.deepEqual(drop(k, 0, [9, 9], square).at[0], [1 - 0.7 / 2, 1 - 0.7 / 2]);
  const [x, y] = drop(k, 3, [-0, -0], square).at[3]!;
  assert.ok(Object.is(x, 0) && Object.is(y, 0), `${x}, ${y}`);
});

test('gives the same object back where there is nothing to drop', () => {
  const k = put(kept(2, 2), 1, null);
  assert.equal(drop(k, 1, [0.2, 0.2], square), k);
  for (const piece of [-1, 4, 0.5, Number.NaN]) assert.equal(drop(k, piece, [0.2, 0.2], square), k, String(piece));
  assert.equal(drop(k, 0, [Number.NaN, 0.2], square), k);
  assert.equal(drop(k, 0, [0.2, Number.POSITIVE_INFINITY], square), k);
});

test('counts what is in place', () => {
  const k = kept(2, 2);
  assert.deepEqual([placed(k), solved(k)], [0, false]);
  const one = put(k, 2, null);
  assert.deepEqual([placed(one), solved(one)], [1, false]);
  const done: Kept = { ...k, at: [null, null, null, null] };
  assert.deepEqual([placed(done), solved(done)], [4, true]);
});

test('reads back a fresh object of the known fields only', () => {
  const k = put(deal({ w: 390, h: 560 }, 12, seeded('keep')), 3, null);
  const raw = { ...k, more: 'x' };
  const read = parseKept(raw, 12)!;
  assert.deepEqual(read, k);
  assert.notEqual(read.at, raw.at);
  assert.notEqual(read.at[0], raw.at[0]);
});

test('refuses a hole anywhere, and a number out of range on either axis', () => {
  const k = deal({ w: 390, h: 560 }, 12, seeded('keep'));
  const holed = [...k.at];
  delete holed[4];
  assert.equal(parseKept({ ...k, at: holed }, 12), null);
  for (const entry of [new Array(2), [, 0], [0, ,], [1.0001, 0], [-1.0001, 0], [0, 1.0001], [0, -1.0001]]) {
    assert.equal(parseKept({ ...k, at: k.at.map((a, i) => (i === 4 ? entry : a)) }, 12), null, String(entry));
  }
});

/** The furthest a path gets outside a cell at (pad, pad), its curves sampled finely. */
function farthest(d: string, cell: { w: number; h: number }, pad: number): number {
  let at: [number, number] = [pad, pad], most = 0;
  const see = (x: number, y: number) => { most = Math.max(most, pad - x, x - pad - cell.w, pad - y, y - pad - cell.h); };
  for (const [, command, rest] of d.matchAll(/([LC])([^LCZ]*)/g)) {
    const n = rest!.trim().split(/\s+/).map(Number);
    const points = [at, ...Array.from({ length: n.length / 2 }, (_, i): [number, number] => [n[2 * i]!, n[2 * i + 1]!])];
    if (command === 'C') {
      for (let t = 0; t <= 1; t += 0.001) {
        const mix = (i: 0 | 1) => (1 - t) ** 3 * points[0]![i] + 3 * (1 - t) ** 2 * t * points[1]![i] + 3 * (1 - t) * t ** 2 * points[2]![i] + t ** 3 * points[3]![i];
        see(mix(0), mix(1));
      }
    } else see(...points[1]!);
    at = points.at(-1)!;
  }
  return most;
}

test('a tab reaches as far as reachOf says, and the pad holds it and half the widest stroke', () => {
  for (const cell of [{ w: 100, h: 90 }, { w: 75, h: 190 }, { w: 300, h: 44 }]) {
    const pad = padOf(cell);
    const reach = farthest(outline(cell, all(side(1, 0.1)), pad), cell, pad);
    assert.ok(Math.abs(reach - reachOf(cell)) < 0.06, `${reach} against ${reachOf(cell)}`);
    assert.ok(reachOf(cell) > 0.24 * Math.min(cell.w, cell.h));
    assert.ok(pad >= reachOf(cell) + 2 && pad < reachOf(cell) + 3);
  }
});

test('putAt changes one place and not the input; heldIn keeps 0.7 of a cell in the picture', () => {
  const k = kept(4, 3);
  assert.deepEqual(putAt(k, 2, null), put(k, 2, null));
  assert.deepEqual(k.at[2], [0.5, 0.5]);
  assert.deepEqual(heldIn(k, [9, -9]), [1 - 0.7 / 4, (0.7 - 1) / 3]);
  assert.deepEqual(heldIn(k, [0.2, 0.3]), [0.2, 0.3]);
});
