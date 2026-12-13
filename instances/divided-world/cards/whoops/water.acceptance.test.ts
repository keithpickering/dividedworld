/**
 * Acceptance: the water, drips and beads (suds-mass plan, Task 3). Through water.ts only.
 * In the spec, `r` of a wash is the brush radius (brush / 2); a drop's own radius is `.r`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DROP, HEAVY, MOST, layWater, stepWater, type Bead, type Drip } from './water.ts';

/** A seeded generator, 0 up to 1. */
const seed = (a: number) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const near = (a: number, b: number, tol: number, msg = '') => assert.ok(Math.abs(a - b) <= tol, `${msg} ${a} is not within ${tol} of ${b}`);
type P = { readonly x: number; readonly y: number };
const DT = 1 / 60;
const drip = (o: Partial<Drip> = {}): Drip => ({ x: 100, y: 100, v: 15, acc: 10, r: 2, born: 0, life: 4, ph: 0, ph2: 0, ...o });
const bead = (o: Partial<Bead> = {}): Bead => ({ x: 100, y: 100, r: 2, born: 0, life: 4, ...o });
const same = (a: Bead, b: Bead) => a.x === b.x && a.y === b.y && a.r === b.r && a.born === b.born && a.life === b.life;
const has = (list: Bead[], b: Bead) => list.some((q) => same(q, b));
const key = (b: Bead) => `${b.x},${b.y},${b.r},${b.born},${b.life}`;

/** The Chebyshev distance from `p` to the segment a-b, by ternary search on its convex shape. */
const reachTo = (p: P, a: P, b: P) => {
  const f = (t: number) => Math.max(Math.abs(p.x - (a.x + t * (b.x - a.x))), Math.abs(p.y - (a.y + t * (b.y - a.y))));
  let lo = 0, hi = 1;
  for (let i = 0; i < 100; i++) { const m1 = lo + (hi - lo) / 3, m2 = hi - (hi - lo) / 3; if (f(m1) < f(m2)) hi = m2; else lo = m1; }
  return f((lo + hi) / 2);
};

// ---- layWater

const towards = (i: number): { from: P; to: P } => {
  const from = { x: 60 + (i % 13) * 9, y: 80 + (i % 7) * 11 };
  const a = (i * 2.399963) % (2 * Math.PI);
  return { from, to: { x: from.x + 30 * Math.cos(a), y: from.y + 30 * Math.sin(a) } };
};

test('layWater: over 2,000 calls of 30px at rate 2, 700 to 900 drips over ink, 220 to 340 off it, and 990 to 1,190 beads either way', () => {
  for (const [overInk, drips, lo, hi] of [[true, 'over ink', 700, 900], [false, 'off ink', 220, 340]] as const) {
    const rnd = seed(1);
    let nDrips = 0, nBeads = 0;
    for (let i = 0; i < 2000; i++) {
      const { from, to } = towards(i);
      const w = layWater(from, to, 30, overInk, 1000, 2, rnd);
      assert.ok(w.drips.length <= 1 && w.beads.length <= 1, 'at most one of each a call');
      nDrips += w.drips.length; nBeads += w.beads.length;
    }
    assert.ok(nDrips >= lo && nDrips <= hi, `${nDrips} drips ${drips}`);
    assert.ok(nBeads >= 990 && nBeads <= 1190, `${nBeads} beads ${drips}`);
  }
});

test('layWater: at rate 0 nothing is left', () => {
  const rnd = seed(2);
  let seen = 0;
  for (let i = 0; i < 500; i++) {
    const { from, to } = towards(i);
    for (const overInk of [true, false]) { const w = layWater(from, to, 30, overInk, 0, 0, rnd); seen += w.drips.length + w.beads.length; }
  }
  assert.equal(seen, 0);
  const some = layWater({ x: 0, y: 0 }, { x: 150, y: 0 }, 30, true, 0, 2, () => 0);
  assert.ok(some.drips.length + some.beads.length > 0, 'and at rate 2 something is');
});

test('layWater: a drip starts within half a brush radius of to.x, a third of a radius below to.y, and is 1.8 to 3.4 DROP, v 10 to 28, acc 8 to 30, life 1.8 to 4, born now', () => {
  assert.equal(DROP, 1);
  for (const brush of [30, 20]) {
    const r = brush / 2, rnd = seed(3);
    let n = 0, xMin = Infinity, xMax = -Infinity;
    for (let i = 0; i < 400; i++) {
      const to = { x: 200 + (i % 5), y: 300 - (i % 11) };
      const { drips } = layWater({ x: to.x - 150, y: to.y }, to, brush, true, 4321, 10, rnd);
      assert.ok(drips.length <= 1);
      for (const d of drips) {
        n++;
        assert.ok(Math.abs(d.x - to.x) <= 0.5 * r + 1e-9, `x ${d.x - to.x} off to.x, brush ${brush}`);
        near(d.y, to.y + 0.35 * r, 1e-9, 'y');
        assert.ok(d.r >= 1.8 * DROP && d.r <= 3.4 * DROP, `r ${d.r}`);
        assert.ok(d.v >= 10 && d.v <= 28, `v ${d.v}`);
        assert.ok(d.acc >= 8 && d.acc <= 30, `acc ${d.acc}`);
        assert.ok(d.life >= 1.8 && d.life <= 4, `life ${d.life}`);
        assert.equal(d.born, 4321);
        xMin = Math.min(xMin, d.x - to.x); xMax = Math.max(xMax, d.x - to.x);
      }
    }
    assert.ok(n > 300, `${n} drips`);
    assert.ok(xMin < -0.2 * r && xMax > 0.2 * r, 'it starts to either side');
  }
});

test('layWater: a bead lies within 0.75 brush radii across and down from a point of the segment, 1 to 4.2 DROP, life 2.2 to 4.8, born now', () => {
  for (const brush of [30, 20]) {
    const r = brush / 2, rnd = seed(4);
    let n = 0;
    for (let i = 0; i < 600; i++) {
      const { from, to } = towards(i);
      for (const overInk of [true, false]) {
        const { beads } = layWater(from, to, brush, overInk, 777, 10, rnd);
        assert.ok(beads.length <= 1);
        for (const b of beads) {
          n++;
          assert.ok(reachTo(b, from, to) <= 0.75 * r + 1e-6, `bead ${reachTo(b, from, to)} from the segment, brush ${brush}`);
          assert.ok(b.r >= 1 * DROP && b.r <= 4.2 * DROP, `r ${b.r}`);
          assert.ok(b.life >= 2.2 && b.life <= 4.8, `life ${b.life}`);
          assert.equal(b.born, 777);
        }
      }
    }
    assert.ok(n > 600, `${n} beads`);
  }
  const wide = layWater({ x: 0, y: 0 }, { x: 150, y: 0 }, 30, false, 0, 2, () => 0).beads;
  assert.ok(wide.length === 1, 'a low draw leaves its bead');
});

test('layWater: the same draws give the same water, and Math.random is never read', () => {
  const real = Math.random;
  let read = 0;
  Math.random = () => { read++; return 0.5; };
  try {
    const run = () => { const rnd = seed(5); const out = []; for (let i = 0; i < 100; i++) { const { from, to } = towards(i); out.push(layWater(from, to, 30, i % 2 === 0, 100 + i, 2, rnd)); } return out; };
    const first = run();
    assert.ok(first.some((w) => w.drips.length > 0) && first.some((w) => w.beads.length > 0));
    assert.deepEqual(run(), first);
    assert.equal(read, 0, 'Math.random was read');
  } finally { Math.random = real; }
});

// ---- stepWater

const FLOOR = 100_000;
const stepOnce = (drips: Drip[], beads: Bead[], at: number, rnd = seed(1), floor = FLOOR) => stepWater(drips, beads, at, DT, floor, rnd);

/** Fifty drips from layWater, a hundred px apart, each given a life of 4. */
const fifty = (rnd: () => number): Drip[] => {
  const out: Drip[] = [];
  for (let i = 0; i < 50; i++) {
    const to = { x: 100 + i * 100, y: 100 };
    const { drips } = layWater({ x: to.x - 150, y: to.y }, to, 30, true, 0, 10, rnd);
    assert.equal(drips.length, 1, 'a long wash at a high rate lays its drip');
    drips[0]!.life = 4;
    out.push(drips[0]!);
  }
  return out;
};
/** Three seconds of steps; `keep` says whether the beads left are kept. Calls `each` after every step. */
const threeSeconds = (drips: Drip[], beads: Bead[], rnd: () => number, keep: boolean, each?: (t: number) => void) => {
  for (let k = 1; k <= 180; k++) {
    stepWater(drips, beads, (k * 1000) / 60, DT, FLOOR, rnd);
    if (!keep) beads.length = 0;
    each?.(k);
  }
};

test('stepWater: a drip never moves up, and sideways by no more than 12 dt a step', () => {
  for (const keep of [false, true]) {
    const rnd = seed(6), drips = fifty(rnd), beads: Bead[] = [];
    const last = new Map(drips.map((d) => [d, { x: d.x, y: d.y }]));
    let moved = 0;
    threeSeconds(drips, beads, rnd, keep, () => {
      for (const d of drips) {
        const l = last.get(d) ?? { x: d.x, y: d.y };
        assert.ok(d.y >= l.y - 1e-9, `moved up from ${l.y} to ${d.y}`);
        assert.ok(Math.abs(d.x - l.x) <= 12 * DT + 1e-9, `moved sideways by ${d.x - l.x}`);
        if (d.y > l.y) moved++;
        last.set(d, { x: d.x, y: d.y });
      }
    });
    assert.ok(drips.length > 0 && moved > 1000, `${moved} steps of running`);
  }
});

test('stepWater: with no bead near, a drip\'s r falls by 0.22 dt a step', () => {
  const d = drip({ r: 3 });
  stepOnce([d], [], 100);
  near(d.r, 3 - 0.22 * DT, 1e-6);
  const e = drip({ r: 5 });
  for (let k = 1; k <= 60; k++) stepWater([e], [], 100 + (k * 1000) / 60, DT, FLOOR, seed(2));
  near(e.r, 5 - 0.22, 1e-4);
});

test('stepWater: a drip is taken out when its age reaches its life, when its r falls under 0.7, and when its y passes floor + 10', () => {
  const old = drip({ born: 0, life: 1, x: 100 });
  let list = [old];
  stepOnce(list, [], 990);
  assert.equal(list.length, 1, 'not yet its life');
  stepOnce(list, [], 1000);
  assert.equal(list.length, 0, 'age reaches life');

  const thin = drip({ r: 0.701, life: 40 });
  list = [thin];
  stepOnce(list, [], 100);
  assert.equal(list.length, 0, 'r under 0.7');
  const slim = drip({ r: 1.5, life: 40 });
  list = [slim];
  stepOnce(list, [], 100);
  assert.equal(list.length, 1);

  const low = drip({ y: 111, v: 0, acc: 0, life: 40 }), high = drip({ y: 105, v: 0, acc: 0, life: 40, x: 300 });
  list = [low, high];
  stepOnce(list, [], 100, seed(3), 100);
  assert.deepEqual(list, [high], 'y past floor + 10 is gone and y under it stays');
});

test('stepWater: of 50 drips followed for 3 seconds with no beads kept, at least 30 have a quarter second of under a third of their fastest', () => {
  const rnd = seed(7), drips = fifty(rnd), beads: Bead[] = [];
  const track = drips.map((d) => [d.y]);
  threeSeconds(drips, beads, rnd, false, () => { drips.forEach((d, i) => track[i]!.push(d.y)); });
  assert.equal(drips.length, 50, 'none was taken out');
  let stalled = 0;
  for (const ys of track) {
    let fastest = 0, slowest = Infinity;
    for (let k = 0; k + 15 < ys.length; k++) { const fall = ys[k + 15]! - ys[k]!; fastest = Math.max(fastest, fall); slowest = Math.min(slowest, fall); }
    assert.ok(fastest > 0, 'it runs');
    if (slowest < fastest / 3) stalled++;
  }
  assert.ok(stalled >= 30, `${stalled} of 50 drips stalled`);
});

test('stepWater: a drip takes up a bead it touches below it, and not one above it or one it does not touch', () => {
  const touched = bead({ x: 100, y: 102.5, r: 1.5, born: 0, life: 9 });
  const d = drip({ x: 100, y: 100, r: 2, v: 15, acc: 10, born: 0, life: 4 });
  const [v0, life0] = [d.v, d.life];
  const beads = [touched];
  stepOnce([d], beads, 50);
  assert.ok(!has(beads, touched), 'the bead is gone');
  near(d.r, Math.sqrt(4 + 2.25), 0.01, 'r');
  assert.ok(d.v >= v0 + 10, `v ${d.v} from ${v0}`);
  near(d.life, life0 + 0.4, 1e-6, 'life');

  const above = bead({ x: 100, y: 97.5, r: 1.5, born: 0, life: 9 });
  const far = bead({ x: 100, y: 112, r: 1.5, born: 0, life: 9 });
  const e = drip({ x: 100, y: 100, r: 2, v: 15, acc: 10, born: 0, life: 4 });
  const list = [above, far];
  stepOnce([e], list, 50);
  assert.ok(has(list, above), 'a bead above stays');
  assert.ok(has(list, far), 'a bead it does not touch stays');
  near(e.r, 2, 0.01);
});

test('stepWater: a drip never grows past MOST times DROP, however many beads it takes up', () => {
  assert.equal(MOST, 7.5);
  const d = drip({ x: 100, y: 100, r: 7.4, v: 20, acc: 10, life: 40 });
  const beads: Bead[] = Array.from({ length: 12 }, (_, i) => bead({ x: 100 + (i % 3) - 1, y: 103 + i * 0.2, r: 3, born: 0, life: 90 }));
  const list = [d];
  for (let k = 1; k <= 10; k++) {
    stepWater(list, beads, (k * 1000) / 60, DT, FLOOR, seed(k));
    assert.ok(d.r <= MOST * DROP + 1e-9, `r ${d.r}`);
  }
  assert.ok(d.r > 7.4, `it did take beads (r ${d.r})`);
});

test('stepWater: a heavy bead over half a second old runs as a drip at its own x, y and r; a lighter one, or a younger one, stays', () => {
  assert.equal(HEAVY, 3.4);
  const heavy = bead({ x: 80, y: 120, r: 3.5, born: 0, life: 9 });
  const drips: Drip[] = [], beads = [heavy];
  stepOnce(drips, beads, 600);
  assert.ok(!has(beads, heavy), 'it leaves beads');
  assert.equal(drips.length, 1, 'and joins drips');
  near(drips[0]!.x, 80, 0.25, 'x'); near(drips[0]!.y, 120, 1, 'y'); near(drips[0]!.r, 3.5, 0.05, 'r');
  assert.ok(drips[0]!.y >= 120 - 1e-9);

  for (const [b, at] of [[bead({ x: 80, y: 120, r: 3.3, born: 0, life: 9 }), 600], [bead({ x: 80, y: 120, r: 3.5, born: 0, life: 9 }), 400]] as const) {
    const ds: Drip[] = [], bs = [b];
    stepOnce(ds, bs, at);
    assert.ok(has(bs, b), `r ${b.r} at ${at}ms stays`);
    assert.equal(ds.length, 0);
  }
});

test('stepWater: a bead whose age reaches its life is taken out, and one that stays never moves or changes size', () => {
  const b = bead({ x: 60, y: 90, r: 2.5, born: 0, life: 3 });
  const beads = [b], drips: Drip[] = [];
  for (let k = 1; k <= 100; k++) { stepWater(drips, beads, (k * 2900) / 100, DT, FLOOR, seed(k)); assert.ok(has(beads, b), `at step ${k}`); assert.equal(beads.length, 1); }
  assert.equal(beads[0]!.x, 60); assert.equal(beads[0]!.y, 90); assert.equal(beads[0]!.r, 2.5);
  stepWater(drips, beads, 3000, DT, FLOOR, seed(1));
  assert.equal(beads.length, 0, 'age reaches life');
});

test('stepWater: over fifty drips with the beads kept, at least 5 beads are left, each no bigger than 0.75 of its drip and no lower', () => {
  const rnd = seed(8), drips = fifty(rnd), beads: Bead[] = [];
  let left = 0;
  for (let k = 1; k <= 180; k++) {
    const known = new Set(beads.map(key));
    stepWater(drips, beads, (k * 1000) / 60, DT, FLOOR, rnd);
    for (const b of beads) {
      if (known.has(key(b))) continue;
      left++;
      const owner = drips.reduce((best, d) => (Math.abs(d.x - b.x) < Math.abs(best.x - b.x) ? d : best));
      assert.ok(Math.abs(owner.x - b.x) < 50, 'it is left by a drip near it');
      assert.ok(b.r <= 0.75 * owner.r + 0.01, `bead r ${b.r} from a drip of ${owner.r}`);
      assert.ok(b.y <= owner.y + 1e-9, `bead at ${b.y} lower than its drip at ${owner.y}`);
    }
  }
  assert.ok(left >= 5, `${left} beads left`);
});

test('stepWater: a trail for each drip still in the list, from where it was to where it is, raised by half its r, width max(1, 1.1 r)', () => {
  const big = drip({ x: 100, y: 100, r: 3, v: 20, acc: 10, life: 40 });
  const thin = drip({ x: 300, y: 100, r: 0.8, v: 20, acc: 10, life: 40 });
  const dead = drip({ x: 500, y: 100, r: 2, v: 20, acc: 10, born: 0, life: 0.05 });
  const list = [big, thin, dead];
  const before = list.map((d) => ({ x: d.x, y: d.y }));
  const trails = stepOnce(list, [], 100);
  assert.equal(list.length, 2);
  assert.equal(trails.length, 2);
  const byX = [...trails].sort((a, b) => a.from.x - b.from.x);
  [[big, before[0]!, 3.3], [thin, before[1]!, 1]].forEach(([d, was, width], i) => {
    const t = byX[i]!, dr = d as Drip, w = was as P;
    near(t.from.x, w.x, 1e-9); near(t.from.y, w.y - dr.r / 2, 0.01, 'from.y');
    near(t.to.x, dr.x, 1e-9); near(t.to.y, dr.y - dr.r / 2, 0.01, 'to.y');
    near(t.width, width as number, 0.01, 'width');
    assert.ok(t.to.y >= t.from.y, 'it did not run up');
  });
});

test('stepWater: the same draws give the same result, and Math.random is never read', () => {
  const real = Math.random;
  let read = 0;
  Math.random = () => { read++; return 0.5; };
  try {
    const run = () => {
      const rnd = seed(9), drips = fifty(rnd), beads: Bead[] = [bead({ x: 100, y: 130, r: 3.5, born: 0, life: 9 })];
      const trails: unknown[] = [];
      for (let k = 1; k <= 120; k++) trails.push(stepWater(drips, beads, (k * 1000) / 60, DT, 300, rnd));
      return { drips, beads, trails };
    };
    const first = run();
    assert.ok(first.trails.length === 120 && first.beads.length > 0);
    assert.deepEqual(run(), first);
    assert.equal(read, 0, 'Math.random was read');
  } finally { Math.random = real; }
});
