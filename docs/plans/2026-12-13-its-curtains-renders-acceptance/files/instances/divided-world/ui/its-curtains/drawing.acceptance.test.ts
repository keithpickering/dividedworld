/**
 * Acceptance (the It's Curtains renders plan, Task 1): the drawing's numbers. The swag art without the swags' fill and the beads, with
 * the tassels; and how the halves' pictures are laid (DRAPE, drapeSections, pleatSlice).
 *
 *   node --experimental-strip-types --no-warnings=ExperimentalWarning --test instances/divided-world/ui/its-curtains/drawing.acceptance.test.ts
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DRAPE, drapeSections, pleatSlice, swagArt } from './drawing.ts';
import { TUNING } from './tuning.ts';

interface Box { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
interface Dot { readonly x: number; readonly y: number; readonly r: number }
/** The result as the spec says it is, read without the types of the base. */
interface Art {
  readonly width: number; readonly height: number; readonly trim: string; readonly tassels: readonly Box[]; readonly specks: readonly Dot[];
  readonly trimWidth: number; readonly k: number; readonly railHeight: number;
}
const art = (width: number, n: number, h: number): Art => swagArt(width, n, h) as unknown as Art;

const r2 = (v: number): number => Math.round(v * 100) / 100;
const near = (actual: number, expected: number, what: string, tol = 1e-9): void => {
  assert.ok(Math.abs(actual - expected) <= tol, `${what}: ${actual} is not ${expected}`);
};
/** A number the spec says is rounded to two places has at most two. */
const twoPlaces = (v: number, what: string): void => { near(v, Math.round(v * 100) / 100, `${what} is rounded to two places`); };

/** Widths, counts and heights: below 48 (k is 0.75), the default 64 (k is 1), between, and above 86.4 (k is 1.35). */
const cases: readonly (readonly [number, number, number])[] = [
  [600, 6, 64], [600, 6, 40], [600, 6, 47], [600, 6, 56], [600, 6, 90], [600, 6, 120], [333, 5, 64], [1000, 1, 64], [1000, 1, 100],
  [475.5, 7, 80], [800, 3, 30], [96, 2, 64], [1234, 11, 72],
];
const kOf = (h: number): number => Math.min(1.35, Math.max(0.75, h / 64));

test('swagArt: width is the width [holds]', () => {
  for (const [w, n, h] of cases) assert.equal(art(w, n, h).width, w, `${w},${n},${h}`);
});

test('swagArt: height is h + 14 [holds]', () => {
  for (const [w, n, h] of cases) assert.equal(art(w, n, h).height, h + 14, `${w},${n},${h}`);
});

test('swagArt: k is h / 64 within 0.75 and 1.35 [holds]', () => {
  for (const [w, n, h] of cases) near(art(w, n, h).k, kOf(h), `k for ${h}`);
});

test('swagArt: k is 0.75 below a height of 48, 1 at 64 and 1.35 above 86.4 [holds]', () => {
  assert.equal(art(600, 6, 40).k, 0.75);
  assert.equal(art(600, 6, 30).k, 0.75);
  assert.equal(art(600, 6, 64).k, 1);
  assert.equal(art(600, 6, 90).k, 1.35);
  assert.equal(art(600, 6, 200).k, 1.35);
});

test('swagArt: trimWidth is r2(4.8 k)', () => {
  for (const [w, n, h] of cases) {
    const k = kOf(h), a = art(w, n, h);
    near(a.trimWidth, r2(4.8 * k), `trimWidth for ${h}`);
    twoPlaces(a.trimWidth, 'trimWidth');
  }
  assert.equal(art(600, 6, 64).trimWidth, 4.8);
  assert.equal(art(600, 6, 40).trimWidth, 3.6);
  assert.equal(art(600, 6, 100).trimWidth, 6.48);
});

test('swagArt: railHeight is r2(4.5 k) [holds]', () => {
  for (const [w, n, h] of cases) near(art(w, n, h).railHeight, r2(4.5 * kOf(h)), `railHeight for ${h}`);
  assert.equal(art(600, 6, 64).railHeight, 4.5);
});

/** The trim as the spec says: for each swag one M and two C, the 100 by 60 box scaled to the swag, numbers rounded to two places. */
function wantedTrim(width: number, n: number, h: number): string {
  const sw = width / n;
  const pt = (X: number, Y: number, x0: number): string => `${r2(x0 + (sw * X) / 100)},${r2((h * Y) / 60)}`;
  let out = '';
  for (let i = 0; i < n; i++) {
    const x0 = i * sw;
    out += `M${pt(0, 12, x0)}C${pt(1, 34, x0)} ${pt(18, 58, x0)} ${pt(50, 58, x0)}C${pt(82, 58, x0)} ${pt(99, 34, x0)} ${pt(100, 12, x0)}`;
  }
  return out;
}

test('swagArt: trim is the swags\' lower edges as today [holds]', () => {
  for (const [w, n, h] of cases) assert.equal(art(w, n, h).trim, wantedTrim(w, n, h), `${w},${n},${h}`);
});

test('swagArt: trim holds exactly n M commands and two C commands for each [holds]', () => {
  for (const [w, n, h] of cases) {
    const trim = art(w, n, h).trim;
    assert.equal((trim.match(/M/g) ?? []).length, n, `M in ${w},${n},${h}`);
    assert.equal((trim.match(/C/g) ?? []).length, 2 * n, `C in ${w},${n},${h}`);
  }
});

test('swagArt: trim begins M0,<r2(h * 12 / 60)> [holds]', () => {
  for (const [w, n, h] of cases) assert.ok(art(w, n, h).trim.startsWith(`M0,${r2((h * 12) / 60)}C`), `${w},${n},${h}: ${art(w, n, h).trim.slice(0, 20)}`);
});

test('swagArt: the result has no shape property', () => {
  for (const [w, n, h] of cases) assert.equal('shape' in art(w, n, h), false, `${w},${n},${h}`);
});

test('swagArt: the result has no beads property', () => {
  for (const [w, n, h] of cases) assert.equal('beads' in art(w, n, h), false, `${w},${n},${h}`);
});

test('swagArt: tassels holds n + 1, left to right', () => {
  for (const [w, n, h] of cases) {
    const t = art(w, n, h).tassels;
    assert.ok(Array.isArray(t), `${w},${n},${h}: tassels is a list`);
    assert.equal(t.length, n + 1, `${w},${n},${h}`);
    for (let i = 1; i < t.length; i++) assert.ok(t[i]!.x > t[i - 1]!.x, `tassel ${i} is right of tassel ${i - 1}`);
  }
});

test('swagArt: every tassel has w = r2(16 k) and h = r2(32 k)', () => {
  for (const [w, n, h] of cases) {
    const k = kOf(h);
    for (const [i, t] of art(w, n, h).tassels.entries()) {
      near(t.w, r2(16 * k), `tassel ${i} w for ${w},${n},${h}`);
      near(t.h, r2(32 * k), `tassel ${i} h for ${w},${n},${h}`);
      twoPlaces(t.w, 'w'); twoPlaces(t.h, 'h');
    }
  }
  assert.equal(art(600, 6, 64).tassels[0]!.w, 16);
  assert.equal(art(600, 6, 64).tassels[0]!.h, 32);
  assert.equal(art(600, 6, 40).tassels[0]!.w, 12);
  assert.equal(art(600, 6, 40).tassels[0]!.h, 24);
});

test('swagArt: tassel i has x = r2(i * sw - 8 k), centered on the join', () => {
  for (const [w, n, h] of cases) {
    const k = kOf(h), sw = w / n;
    for (const [i, t] of art(w, n, h).tassels.entries()) {
      near(t.x, r2(i * sw - 8 * k), `tassel ${i} x for ${w},${n},${h}`);
      twoPlaces(t.x, 'x');
    }
  }
  const a = art(600, 6, 64);
  assert.equal(a.tassels[0]!.x, -8);
  assert.equal(a.tassels[1]!.x, 92);
  assert.equal(a.tassels[6]!.x, 592);
});

test('swagArt: every tassel has y = r2(h * 12 / 60 - k)', () => {
  for (const [w, n, h] of cases) {
    const k = kOf(h);
    for (const [i, t] of art(w, n, h).tassels.entries()) {
      near(t.y, r2((h * 12) / 60 - k), `tassel ${i} y for ${w},${n},${h}`);
      twoPlaces(t.y, 'y');
    }
  }
  assert.equal(art(600, 6, 64).tassels[3]!.y, 11.8);
});

test('swagArt: the first and the last tassel hang half off the art', () => {
  for (const [w, n, h] of cases) {
    const t = art(w, n, h).tassels, first = t[0]!, last = t[n]!;
    near(first.x + first.w / 2, 0, `first center for ${w},${n},${h}`, 0.011);
    near(last.x + last.w / 2, w, `last center for ${w},${n},${h}`, 0.011);
  }
});

test('swagArt: specks holds n + 1, one for each tassel, in the same order', () => {
  for (const [w, n, h] of cases) {
    const a = art(w, n, h);
    assert.ok(Array.isArray(a.specks), 'specks is a list');
    assert.equal(a.specks.length, n + 1, `${w},${n},${h}`);
    assert.equal(a.specks.length, a.tassels?.length, `${w},${n},${h}: one for each tassel`);
  }
});

test('swagArt: speck i is { x: r2(i * sw - 0.9 k), y: r2(h * 12 / 60 + 3 k), r: r2(1.3 k) }', () => {
  for (const [w, n, h] of cases) {
    const k = kOf(h), sw = w / n;
    for (const [i, s] of art(w, n, h).specks.entries()) {
      near(s.x, r2(i * sw - 0.9 * k), `speck ${i} x for ${w},${n},${h}`);
      near(s.y, r2((h * 12) / 60 + 3 * k), `speck ${i} y for ${w},${n},${h}`);
      near(s.r, r2(1.3 * k), `speck ${i} r for ${w},${n},${h}`);
      twoPlaces(s.x, 'x'); twoPlaces(s.y, 'y'); twoPlaces(s.r, 'r');
    }
  }
  const s = art(600, 6, 64).specks;
  assert.deepEqual(s[0], { x: -0.9, y: 15.8, r: 1.3 });
  assert.deepEqual(s[2], { x: 199.1, y: 15.8, r: 1.3 });
});

test('swagArt: a speck is on its tassel\'s head, whatever the size', () => {
  for (const [w, n, h] of cases) {
    const a = art(w, n, h);
    for (const [i, t] of a.tassels.entries()) {
      const s = a.specks[i]!;
      assert.ok(s.x > t.x && s.x < t.x + t.w, `speck ${i} is within its tassel's width for ${w},${n},${h}`);
      assert.ok(s.y > t.y && s.y < t.y + t.h, `speck ${i} is within its tassel's height for ${w},${n},${h}`);
    }
  }
});

/* ---------- DRAPE ---------- */

test('DRAPE holds the spec\'s values', () => {
  assert.deepEqual({ ...DRAPE }, { pleats: 12, top: 168, hem: 136, topShare: 0.44, hemShare: 0.34 });
});

test('DRAPE.pleats is twice the pleats of a half', () => {
  assert.equal(DRAPE.pleats, 2 * TUNING.shape.pleatsPerHalf);
});

/* ---------- drapeSections ---------- */

const wantedSections = (height: number): { top: number; hem: number } => (Number.isFinite(height) && height > 0
  ? { top: Math.round(Math.min(168, 0.44 * height)), hem: Math.round(Math.min(136, 0.34 * height)) }
  : { top: 0, hem: 0 });

test('drapeSections: top = round(min(168, 0.44 height)) and hem = round(min(136, 0.34 height))', () => {
  for (const height of [1, 2, 3, 10, 50, 100, 150, 200, 250, 300, 333.3, 350, 380, 381, 382, 383, 390, 399, 399.9, 400, 401, 500, 1000, 2000]) {
    assert.deepEqual({ ...drapeSections(height) }, wantedSections(height), `height ${height}`);
  }
});

test('drapeSections: known values below the thresholds', () => {
  assert.deepEqual({ ...drapeSections(100) }, { top: 44, hem: 34 });
  assert.deepEqual({ ...drapeSections(200) }, { top: 88, hem: 68 });
  assert.deepEqual({ ...drapeSections(380) }, { top: 167, hem: 129 });
  assert.deepEqual({ ...drapeSections(381) }, { top: 168, hem: 130 });
  assert.deepEqual({ ...drapeSections(399) }, { top: 168, hem: 136 });
});

test('drapeSections: at 400 px and taller they are 168 and 136', () => {
  for (const height of [400, 400.5, 401, 450, 600, 900, 1500, 5000, 1e6]) {
    assert.deepEqual({ ...drapeSections(height) }, { top: 168, hem: 136 }, `height ${height}`);
  }
});

test('drapeSections: both are whole numbers, for whole and for fractional heights', () => {
  for (let height = 0; height <= 500; height += 0.37) {
    const s = drapeSections(height);
    assert.ok(Number.isInteger(s.top), `top at ${height}: ${s.top}`);
    assert.ok(Number.isInteger(s.hem), `hem at ${height}: ${s.hem}`);
  }
});

test('drapeSections: top + hem <= height for every whole height from 0 to 2000', () => {
  for (let height = 0; height <= 2000; height++) {
    const s = drapeSections(height);
    assert.ok(s.top + s.hem <= height, `height ${height}: ${s.top} + ${s.hem}`);
    assert.ok(s.top >= 0 && s.hem >= 0, `height ${height} is not negative`);
  }
});

test('drapeSections: zero, a negative and a height that is not finite give 0 and 0', () => {
  for (const height of [0, -0, -1, -400, -0.5, Number.NaN, Infinity, -Infinity]) {
    assert.deepEqual({ ...drapeSections(height) }, { top: 0, hem: 0 }, `height ${height}`);
  }
});

/* ---------- pleatSlice ---------- */

test('pleatSlice: with perHalf 6 the twelve values are the twelfths of the pictures', () => {
  for (let g = 0; g < 12; g++) {
    const right = g >= 6, i = g % 6;
    near(pleatSlice(i, right, 6), (g / 11) * 100, `pleat ${i} of the ${right ? 'right' : 'left'} half`);
  }
});

test('pleatSlice: the left half\'s first pleat is 0 and the right half\'s last is 100', () => {
  for (const perHalf of [1, 2, 3, 4, 6, 8, 12]) {
    assert.equal(pleatSlice(0, false, perHalf), 0, `perHalf ${perHalf}`);
    near(pleatSlice(perHalf - 1, true, perHalf), 100, `perHalf ${perHalf}`);
  }
});

test('pleatSlice: (g / (2 perHalf - 1)) * 100 with g = (right ? perHalf : 0) + i, for several perHalf', () => {
  for (const perHalf of [1, 2, 3, 5, 6, 7, 10]) {
    for (const right of [false, true]) {
      for (let i = 0; i < perHalf; i++) {
        const g = (right ? perHalf : 0) + i;
        near(pleatSlice(i, right, perHalf), (g / (2 * perHalf - 1)) * 100, `i ${i} ${right ? 'right' : 'left'} perHalf ${perHalf}`);
      }
    }
  }
});

test('pleatSlice: the right half continues where the left half stopped, in even steps', () => {
  for (const perHalf of [2, 4, 6, 9]) {
    const seq = [false, true].flatMap((right) => Array.from({ length: perHalf }, (_, i) => pleatSlice(i, right, perHalf)));
    const step = 100 / (2 * perHalf - 1);
    for (let j = 1; j < seq.length; j++) near(seq[j]! - seq[j - 1]!, step, `step ${j} for perHalf ${perHalf}`);
  }
});
