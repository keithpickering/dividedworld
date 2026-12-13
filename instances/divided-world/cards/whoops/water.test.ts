/** The builder's own tests for water.ts: bounds and shapes the acceptance pack leaves to the arithmetic. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DROP, HEAVY, MOST, layWater, stepWater, type Bead, type Drip } from './water.ts';

const seed = (a: number) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const DT = 1 / 60;
const drip = (o: Partial<Drip> = {}): Drip => ({ x: 100, y: 100, v: 15, acc: 10, r: 2, born: 0, life: 4, ph: 0, ph2: 0, ...o });
const bead = (o: Partial<Bead> = {}): Bead => ({ x: 100, y: 100, r: 2, born: 0, life: 4, ...o });
const pace = (age: number, ph: number) => Math.max(0.06, Math.min(1.7, 0.2 + 0.55 * (Math.sin(2.3 * age + ph) + Math.sin(5.1 * age + 1.7 * ph) + 1.1)));

test('layWater: every drop starts inside its stated ranges', () => {
  const rnd = seed(7);
  let nd = 0, nb = 0;
  for (let i = 0; i < 3000; i++) {
    const from = { x: 50, y: 60 }, to = { x: 80, y: 60 };
    const w = layWater(from, to, 30, true, 500, 2, rnd);
    for (const d of w.drips) {
      nd++;
      assert.ok(Math.abs(d.x - to.x) <= 7.5 + 1e-9 && d.y === to.y + 0.35 * 15 && d.born === 500);
      assert.ok(d.r >= 1.8 * DROP && d.r <= 3.4 * DROP && d.v >= 10 && d.v <= 28 && d.acc >= 8 && d.acc <= 30 && d.life >= 1.8 && d.life <= 4);
    }
    for (const b of w.beads) {
      nb++;
      assert.ok(b.x >= 50 - 11.25 && b.x <= 80 + 11.25 && Math.abs(b.y - 60) <= 11.25 + 1e-9);
      assert.ok(b.r >= 1 * DROP && b.r <= 4.2 * DROP && b.life >= 2.2 && b.life <= 4.8 && b.born === 500);
    }
  }
  assert.ok(nd > 0 && nb > 0);
});

test('layWater: travel is capped at 400 and is 4 when there is none', () => {
  const count = (to: number, n: number) => { const rnd = seed(3); let c = 0; for (let i = 0; i < n; i++) c += layWater({ x: 0, y: 0 }, { x: to, y: 0 }, 30, true, 0, 0.5, rnd).beads.length; return c; };
  assert.equal(count(400, 200), count(9000, 200));
  const still = count(0, 4000);
  assert.ok(still > 0 && still < 4000 * 0.5 * 4 / 110 * 1.4, `${still}`);
});

test('layWater: the same rnd gives the same water', () => {
  const a = layWater({ x: 0, y: 0 }, { x: 90, y: 20 }, 30, true, 1, 2, seed(5));
  const b = layWater({ x: 0, y: 0 }, { x: 90, y: 20 }, 30, true, 1, 2, seed(5));
  assert.deepEqual(a, b);
});

test('stepWater: a drip never rises and wanders at most 12 x dt', () => {
  const rnd = seed(9);
  for (let k = 0; k < 40; k++) {
    const d = drip({ ph: k * 0.7, ph2: k * 1.3, v: 0, acc: 30, life: 100, r: 7 });
    const ds = [d];
    for (let s = 1; s <= 240; s++) {
      const x = d.x, y = d.y;
      stepWater(ds, [], s * 1000 / 60, DT, 10000, rnd);
      assert.ok(d.y >= y);
      assert.ok(Math.abs(d.x - x) <= 12 * DT + 1e-9);
    }
  }
});

test('stepWater: the pace follows the formula, held between 0.06 and 1.7', () => {
  let lo = 9, hi = 0;
  for (let ph = 0; ph < 6.3; ph += 0.1) for (let a = 0; a < 10; a += 0.05) { const p = pace(a, ph); lo = Math.min(lo, p); hi = Math.max(hi, p); }
  assert.ok(lo >= 0.06 && hi <= 1.7 && hi > 1.5 && lo < 0.1);
  const d = drip({ ph: 1, v: 20, acc: 12 });
  const p = pace(0, 1);
  stepWater([d], [], 0, DT, 1000, seed(1));
  assert.ok(Math.abs(d.v - (20 + 12 * DT * p)) < 1e-9);
  assert.ok(Math.abs(d.y - (100 + d.v * p * DT)) < 1e-9);
});

test('stepWater: a drip leaves at its life, under r 0.7, and past the floor', () => {
  const ds = [drip({ born: 0, life: 1 }), drip({ r: 0.69 }), drip({ y: 211 }), drip({ y: 209 })];
  stepWater(ds, [], 1000, DT, 200, seed(1));
  assert.equal(ds.length, 1);
  assert.ok(ds[0]!.y > 209);
});

test('stepWater: trails run from where the drip was to where it is, raised by half r', () => {
  const d = drip();
  const t = stepWater([d], [], 16, DT, 1000, seed(1));
  assert.equal(t.length, 1);
  assert.ok(Math.abs(t[0]!.from.y - (100 - d.r * 0.5)) < 1e-9);
  assert.ok(Math.abs(t[0]!.to.y - (d.y - d.r * 0.5)) < 1e-9 && Math.abs(t[0]!.width - Math.max(1, 1.1 * d.r)) < 1e-9);
  const thin = drip({ r: 0.8 });
  assert.equal(stepWater([thin], [], 16, DT, 1000, seed(1))[0]!.width, 1);
});

test('stepWater: a heavy bead runs, grown drips stop at MOST, expired beads go', () => {
  const heavy = bead({ r: HEAVY * DROP + 0.1, born: 0 });
  const drips: Drip[] = [], beads = [heavy];
  stepWater(drips, beads, 600, DT, 1000, seed(2));
  assert.equal(beads.length, 0);
  assert.equal(drips.length, 1);
  assert.equal(drips[0]!.r, heavy.r);
  const d = drip({ r: 7.4 });
  const bs = [bead({ x: 100, y: 103, r: 5 }), bead({ x: 100, y: 104, r: 5 })];
  stepWater([d], bs, 16, DT, 1000, seed(2));
  assert.ok(d.r <= MOST * DROP);
  const old = [bead({ born: 0, life: 1 })];
  stepWater([], old, 1000, DT, 1000, seed(2));
  assert.equal(old.length, 0);
});
