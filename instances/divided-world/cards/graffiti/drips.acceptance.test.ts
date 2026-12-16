/**
 * Acceptance (the Graffiti wet paint plan, Task 1): where a line runs. The drips a stroke lets fall: how many, where each is rooted, how long
 * and how wide, the same on every call, and the same at every size.
 *
 *   node --experimental-strip-types --no-warnings=ExperimentalWarning --test instances/divided-world/cards/graffiti/drips.acceptance.test.ts
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DRIPS, dripsOf, type Drip } from './drips.ts';

/** The caps' widths in ems: CAPS_EM in instances/divided-world/cards/graffiti.ts (skinny is 0.4, but a skinny line has no drips). */
const CAPS_EM = { skinny: 0.4, stock: 1.07, fat: 2.67 } as const;

type Pt = readonly [number, number];
const TOL = 1e-9;

/** A small seeded generator (mulberry32), so the lines below are the same on every run. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const between = (r: () => number, lo: number, hi: number): number => lo + (hi - lo) * r();

const lengthOf = (pts: readonly Pt[]): number => {
  let n = 0;
  for (let i = 1; i < pts.length; i++) n += Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]);
  return n;
};
const radiusOf = (cap: 'stock' | 'fat', em: number): number => (CAPS_EM[cap] / 2) * em;

/** A walk of `n` points whose segments are `seg[0]` to `seg[1]` ems long, in points units of `em` each, from a random start. */
function walk(r: () => number, n: number, seg: [number, number], em: number): Pt[] {
  let x = between(r, -50, 50) * em;
  let y = between(r, -50, 50) * em;
  const out: Pt[] = [[x, y]];
  for (let i = 1; i < n; i++) {
    const a = between(r, 0, Math.PI * 2);
    const d = between(r, seg[0], seg[1]) * em;
    x += Math.cos(a) * d;
    y += Math.sin(a) * d;
    out.push([x, y]);
  }
  return out;
}
/** Points on a grid of hundredths of an em, each a quarter of a hundredth past a grid line, so no rounding to a hundredth is near a tie. */
function gridWalk(r: () => number, n: number, seg: [number, number], em: number): Pt[] {
  return walk(r, n, seg, 1).map(([x, y]): Pt => [(Math.round(x * 100) + 0.25) / 100 * em, (Math.round(y * 100) + 0.25) / 100 * em]);
}

const EMS = [1, 0.5, 2, 7.3, 16, 100];
const FATTY: ('stock' | 'fat')[] = ['stock', 'fat'];

interface Sample { readonly pts: Pt[]; readonly cap: 'stock' | 'fat'; readonly em: number }
/** Many lines of many lengths (from nothing to hundreds of ems), both caps, several ems. */
function samples(seed: number, count: number): Sample[] {
  const r = rng(seed);
  const out: Sample[] = [];
  for (let i = 0; i < count; i++) {
    const em = EMS[Math.floor(r() * EMS.length)]!;
    const cap = FATTY[Math.floor(r() * 2)]!;
    const n = 1 + Math.floor(r() * 9);
    const top = [0.5, 3, 12, 40][Math.floor(r() * 4)]!;
    out.push({ pts: walk(r, n, [0, top], em), cap, em });
  }
  return out;
}

/** The count's bounds for a line, per the table. */
function countBounds(pts: readonly Pt[], em: number): { min: number; max: number } {
  const ems = lengthOf(pts) / em;
  return { min: Math.min(DRIPS.most, Math.floor(ems / DRIPS.perEms)), max: Math.min(DRIPS.most, Math.ceil(ems / DRIPS.perEms) + 1) };
}

/** Every per-drip bound of the spec, for one line. */
function assertDripsHold(drips: readonly Drip[], pts: readonly Pt[], cap: 'stock' | 'fat', em: number, what: string): void {
  const R = radiusOf(cap, em);
  for (const [i, d] of drips.entries()) {
    const at = `${what}, drip ${i}`;
    for (const k of ['x', 'y', 'length', 'r', 'bulb'] as const) assert.ok(Number.isFinite(d[k]), `${at}: ${k} is ${d[k]}`);
    assert.ok(d.length >= DRIPS.length[0] * em - TOL && d.length <= DRIPS.length[1] * em + TOL, `${at}: length ${d.length} outside ${DRIPS.length[0] * em}..${DRIPS.length[1] * em}`);
    assert.ok(d.r >= DRIPS.width[0] * R - TOL && d.r <= DRIPS.width[1] * R + TOL, `${at}: r ${d.r} outside ${DRIPS.width[0] * R}..${DRIPS.width[1] * R}`);
    assert.ok(d.bulb >= DRIPS.bulb[0] * d.r - TOL && d.bulb <= DRIPS.bulb[1] * d.r + TOL, `${at}: bulb ${d.bulb} outside ${DRIPS.bulb[0]}..${DRIPS.bulb[1]} times r ${d.r}`);
    const rooted = pts.some((p) => Math.abs(d.x - p[0]) <= DRIPS.sway * R + TOL && Math.abs(d.y - (p[1] + DRIPS.drop * R)) <= TOL);
    assert.ok(rooted, `${at}: root (${d.x}, ${d.y}) is not within sway of a point of the line and drop under it`);
  }
}

test('DRIPS holds the spec values', () => {
  assert.equal(DRIPS.most, 5);
  assert.equal(DRIPS.perEms, 9);
  assert.deepEqual([...DRIPS.length], [0.8, 2.5]);
  assert.deepEqual([...DRIPS.width], [0.16, 0.28]);
  assert.deepEqual([...DRIPS.bulb], [1.1, 1.5]);
  assert.equal(DRIPS.sway, 0.4);
  assert.equal(DRIPS.drop, 0.55);
});

test('a skinny line has no drips, however long', () => {
  const pts = walk(rng(1), 6, [20, 40], 1);
  assert.deepEqual(dripsOf(pts, 'skinny'), []);
  assert.deepEqual(dripsOf(pts, 'skinny', 3), []);
});

test('a name that is not a cap has no drips', () => {
  const pts = walk(rng(2), 6, [20, 40], 1);
  for (const cap of ['', 'huge', 'Stock', 'FAT', 'constructor', 'toString', '__proto__', 'hasOwnProperty', ' fat']) {
    assert.deepEqual(dripsOf(pts, cap), [], `cap ${JSON.stringify(cap)}`);
  }
});

test('a line of no points has no drips, for every cap', () => {
  for (const cap of ['stock', 'fat', 'skinny', 'nonsense']) {
    assert.deepEqual(dripsOf([], cap), [], cap);
    assert.deepEqual(dripsOf([], cap, 4), [], `${cap} at 4`);
  }
});

test('an em that is not a finite number over 0 has no drips', () => {
  const pts = walk(rng(3), 6, [20, 40], 1);
  for (const cap of ['stock', 'fat']) {
    for (const em of [0, -0, -1, -16, -0.0001, NaN, Infinity, -Infinity]) assert.deepEqual(dripsOf(pts, cap, em), [], `${cap} em ${em}`);
    assert.deepEqual(dripsOf(pts, cap, '2' as unknown as number), [], `${cap} em as a string`);
  }
});

test('a tiny positive em is still an em: the line is long in ems and the drips hold', () => {
  const em = 1e-3;
  const pts = walk(rng(4), 5, [20, 40], em);
  const got = dripsOf(pts, 'fat', em);
  const { min, max } = countBounds(pts, em);
  assert.ok(got.length >= min && got.length <= max, `count ${got.length} not in ${min}..${max}`);
  assertDripsHold(got, pts, 'fat', em, 'tiny em');
});

test('em left out is 1: the same drips as em given as 1', () => {
  for (const cap of FATTY) {
    const pts = walk(rng(5), 5, [8, 14], 1);
    const left = dripsOf(pts, cap);
    assert.ok(left.length >= 1, 'a long line has drips');
    assert.deepEqual(left, dripsOf(pts, cap, 1), cap);
    assertDripsHold(left, pts, cap, 1, `${cap} without em`);
  }
});

test('the count is between the table\'s bounds, over many lines of many lengths', () => {
  let seenEmpty = false;
  let seenMost = false;
  let seenMid = false;
  for (const [i, s] of samples(11, 600).entries()) {
    const got = dripsOf(s.pts, s.cap, s.em);
    const { min, max } = countBounds(s.pts, s.em);
    assert.ok(got.length >= min && got.length <= max, `line ${i} (${s.cap}, em ${s.em}, ${(lengthOf(s.pts) / s.em).toFixed(3)} ems): ${got.length} drips, wanted ${min}..${max}`);
    assert.ok(got.length <= DRIPS.most, `line ${i}: more than most`);
    if (got.length === 0) seenEmpty = true;
    if (got.length === DRIPS.most) seenMost = true;
    if (got.length > 0 && got.length < DRIPS.most) seenMid = true;
  }
  assert.ok(seenEmpty && seenMost && seenMid, 'the sample covers no drips, some drips and the most');
});

test('a line of exactly 18 ems has 2 or 3 drips; of exactly 9, 1 to 2; of exactly 45, 5', () => {
  const straight = (ems: number, em: number): Pt[] => [[3 * em, 4 * em], [(3 + ems) * em, 4 * em]];
  for (const cap of FATTY) {
    for (const em of [1, 2, 0.5]) {
      const a = dripsOf(straight(18, em), cap, em).length;
      assert.ok(a >= 2 && a <= 3, `${cap} em ${em}, 18 ems: ${a}`);
      const b = dripsOf(straight(9, em), cap, em).length;
      assert.ok(b >= 1 && b <= 2, `${cap} em ${em}, 9 ems: ${b}`);
      assert.equal(dripsOf(straight(45, em), cap, em).length, 5, `${cap} em ${em}, 45 ems`);
    }
  }
});

test('a very long line has exactly the most drips, and never more', () => {
  for (const cap of FATTY) {
    for (const em of [1, 3, 16]) {
      const pts = walk(rng(21), 8, [30, 60], em);
      const got = dripsOf(pts, cap, em);
      assert.equal(got.length, 5, `${cap} em ${em}`);
      assertDripsHold(got, pts, cap, em, `${cap} em ${em}`);
    }
  }
});

test('a short line (under 9 ems) has at most 2 drips', () => {
  for (const cap of FATTY) {
    const r = rng(31);
    for (let i = 0; i < 40; i++) {
      const em = EMS[i % EMS.length]!;
      const pts = walk(r, 2, [0.1, 8.5], em);
      assert.ok(dripsOf(pts, cap, em).length <= 2, `${cap} short line ${i}`);
    }
  }
});

test('a line of one point has 0 or 1 drip, and its drip holds', () => {
  const r = rng(41);
  for (const cap of FATTY) {
    for (const em of EMS) {
      const pts: Pt[] = [[between(r, -30, 30) * em, between(r, -30, 30) * em]];
      const got = dripsOf(pts, cap, em);
      assert.ok(got.length <= 1, `${cap} em ${em}: ${got.length}`);
      assertDripsHold(got, pts, cap, em, `one point, ${cap} em ${em}`);
    }
  }
});

test('a line of no length (the same point again) has 0 or 1 drip, and its drip holds', () => {
  const r = rng(42);
  for (const cap of FATTY) {
    for (const em of EMS) {
      const p: Pt = [between(r, -30, 30) * em, between(r, -30, 30) * em];
      const pts: Pt[] = [p, p, [p[0], p[1]], p];
      const got = dripsOf(pts, cap, em);
      assert.ok(got.length <= 1, `${cap} em ${em}: ${got.length}`);
      assertDripsHold(got, pts, cap, em, `no length, ${cap} em ${em}`);
    }
  }
});

test('a line of one point or no length is 0 or 1 drip at the origin and at negative coordinates too', () => {
  for (const pts of [[[0, 0]], [[-5, -7]], [[0, 0], [0, 0]], [[-2.5, 9], [-2.5, 9], [-2.5, 9]]] as Pt[][]) {
    for (const cap of FATTY) {
      const got = dripsOf(pts, cap, 1);
      assert.ok(got.length <= 1, `${JSON.stringify(pts)} ${cap}`);
      assertDripsHold(got, pts, cap, 1, JSON.stringify(pts));
    }
  }
});

test('every drip of every line holds its bounds: length, width, bulb and root', () => {
  let drips = 0;
  for (const [i, s] of samples(51, 500).entries()) {
    const got = dripsOf(s.pts, s.cap, s.em);
    drips += got.length;
    assertDripsHold(got, s.pts, s.cap, s.em, `line ${i} (${s.cap}, em ${s.em})`);
  }
  assert.ok(drips > 500, `the sample made only ${drips} drips`);
});

test('the same points, cap and em give the same drips in the same order on every call', () => {
  for (const [i, s] of samples(71, 150).entries()) {
    const a = dripsOf(s.pts, s.cap, s.em);
    const b = dripsOf(s.pts, s.cap, s.em);
    const copy = dripsOf(s.pts.map(([x, y]): Pt => [x, y]), `${s.cap}`.slice(), s.em);
    assert.deepEqual(b, a, `line ${i} second call`);
    assert.deepEqual(copy, a, `line ${i} on copies of the inputs`);
  }
});

test('calls in between do not change what a line gets', () => {
  const r = rng(72);
  const mine = walk(r, 6, [10, 20], 1);
  const first = dripsOf(mine, 'fat', 1);
  for (let i = 0; i < 20; i++) dripsOf(walk(r, 5, [5, 30], 1), 'stock', 1);
  assert.deepEqual(dripsOf(mine, 'fat', 1), first);
});

test('two fat lines of 30 ems or more whose points differ in one coordinate by 0.01 em give drips that differ', () => {
  const r = rng(81);
  let lines = 0;
  for (const em of [1, 2, 0.5, 7.3, 16]) {
    for (let i = 0; i < 16; i++) {
      const n = 4 + (i % 3);
      const pts = gridWalk(r, n, [10, 30], em);
      assert.ok(lengthOf(pts) / em >= 30, 'the line is 30 ems or more');
      const which = i % n;
      const axis = i % 2;
      const moved: Pt[] = pts.map((p, j): Pt => (j === which ? (axis === 0 ? [p[0] + 0.01 * em, p[1]] : [p[0], p[1] + 0.01 * em]) : [p[0], p[1]]));
      assert.ok(lengthOf(moved) / em >= 30, 'the moved line is 30 ems or more');
      const a = dripsOf(pts, 'fat', em);
      const b = dripsOf(moved, 'fat', em);
      assert.ok(a.length >= 3 && b.length >= 3, 'both lines have drips');
      assert.notDeepEqual(b, a, `em ${em}, line ${i}: point ${which} moved in ${axis === 0 ? 'x' : 'y'}`);
      lines++;
    }
  }
  assert.equal(lines, 80);
});

test('scaling: the drips of points scaled by k with em scaled by k are the first\'s with every number scaled by k', () => {
  const r = rng(91);
  let compared = 0;
  for (const cap of FATTY) {
    for (const baseEm of [1, 2.5]) {
      for (const k of [0.5, 2, 3.7, 10, 16, 0.1]) {
        for (let i = 0; i < 4; i++) {
          const pts = gridWalk(r, 3 + i, [8, 30], baseEm);
          const first = dripsOf(pts, cap, baseEm);
          const scaled = dripsOf(pts.map(([x, y]): Pt => [x * k, y * k]), cap, baseEm * k);
          assert.ok(first.length >= 2, 'the line has drips');
          assert.equal(scaled.length, first.length, `${cap} em ${baseEm} k ${k}: count`);
          for (const [j, d] of first.entries()) {
            for (const f of ['x', 'y', 'length', 'r', 'bulb'] as const) {
              const want = d[f] * k;
              const got = scaled[j]![f];
              assert.ok(Math.abs(got - want) <= 1e-6 * Math.abs(want) + 1e-9, `${cap} em ${baseEm} k ${k} drip ${j} ${f}: wanted ${want}, got ${got}`);
              compared++;
            }
          }
        }
      }
    }
  }
  assert.ok(compared > 500);
});

test('scaling: a group drawn in image widths (em of 40) has the drips of the same group drawn in ems, scaled by 40', () => {
  const pts = gridWalk(rng(92), 5, [10, 20], 1);
  const inEms = dripsOf(pts, 'fat', 1);
  const inImage = dripsOf(pts.map(([x, y]): Pt => [x * 40, y * 40]), 'fat', 40);
  assert.ok(inEms.length >= 3);
  assert.equal(inImage.length, inEms.length);
  for (const [j, d] of inEms.entries()) {
    for (const f of ['x', 'y', 'length', 'r', 'bulb'] as const) {
      assert.ok(Math.abs(inImage[j]![f] - d[f] * 40) <= 1e-6 * Math.abs(d[f] * 40) + 1e-9, `drip ${j} ${f}`);
    }
  }
});
