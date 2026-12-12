/**
 * Acceptance: the lather (suds-mass plan, Task 2): cells, the push, the amounts and the shading.
 * Through lather.ts and bubbles.ts only. In the spec, `r` of a stroke is the brush radius (brush / 2); a cell's own radius is `cell.r`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bubbleTile } from './bubbles.ts';
import {
  FULL, LACE, MAX_TRAVEL, REACH, RELIEF, SAG, amountsOf, cellLook, layCells, moveCells, pushCells, shadeMass,
  type Amounts, type Cell, type MassLook, type Pt,
} from './lather.ts';

/** A seeded generator, 0 up to 1. */
const seed = (a: number) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const BRUSH = 30, RAD = BRUSH / 2;
const cell = (o: Partial<Cell> = {}): Cell => ({ x: 0, y: 0, vx: 0, vy: 0, r: 3, born: 0, life: 10, ink: false, ...o });
const near = (a: number, b: number, tol: number, msg = '') => assert.ok(Math.abs(a - b) <= tol, `${msg} ${a} is not within ${tol} of ${b}`);

/** Distance from `p` to the segment a-b (to the point a when they are the same). */
const toSegment = (p: Pt, a: Pt, b: Pt) => {
  const dx = b.x - a.x, dy = b.y - a.y, len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
};
/** Signed distance from `p` to the infinite line a-b (positive on one side, negative on the other). */
const toLine = (p: Pt, a: Pt, b: Pt) => ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / Math.hypot(b.x - a.x, b.y - a.y);

test('no function of the lather reads Math.random', () => {
  const real = Math.random;
  let read = 0;
  Math.random = () => { read++; return 0.5; };
  try {
    const rnd = seed(3);
    const cells = layCells({ x: 10, y: 10 }, { x: 170, y: 10 }, BRUSH, true, 0, 2.2, rnd);
    assert.ok(cells.length >= 60);
    pushCells(cells, { x: 50, y: 10 }, { x: 150, y: 10 }, BRUSH, rnd);
    moveCells(cells, 1 / 60);
    const a = amountsOf(cells, 100, { x: 0, y: 0, w: 300, h: 300 });
    assert.ok(a);
    shadeMass(a, 1, bubbleTile(1), { relief: RELIEF, lace: LACE, tint: [236, 200, 205] });
    assert.equal(read, 0, 'Math.random was read');
  } finally { Math.random = real; }
});

// ---- layCells

const lay = (from: Pt, to: Pt, rnd: () => number, o: { overInk?: boolean; now?: number; lasts?: number; brush?: number } = {}) =>
  layCells(from, to, o.brush ?? BRUSH, o.overInk ?? true, o.now ?? 5000, o.lasts ?? 2.2, rnd);

test('layCells: 160px of travel lays 60 to 147 cells, whatever the draws', () => {
  const rnd = seed(1);
  let seen = 0;
  for (let i = 0; i < 100; i++) {
    const n = lay({ x: 20, y: 100 }, { x: 180, y: 100 }, rnd).length;
    assert.ok(n >= 60 && n <= 147, `${n} cells`);
    seen += n;
  }
  assert.ok(seen / 100 > 80, 'about 20 clusters of 5');
  /* The low and the high end of the draw: 20 clusters, and 21. */
  const low = lay({ x: 20, y: 100 }, { x: 180, y: 100 }, () => 0).length;
  assert.ok(low >= 60 && low <= 140, `${low} cells at the lowest draw`);
});

test('layCells: 2,000px of travel lays no more than 400px does, 150 to 357 cells', () => {
  const rnd = seed(2);
  for (let i = 0; i < 100; i++) {
    const far = lay({ x: 0, y: 100 }, { x: 2000, y: 100 }, rnd).length;
    const edge = lay({ x: 0, y: 100 }, { x: 400, y: 100 }, rnd).length;
    assert.ok(far >= 150 && far <= 357, `${far} cells for 2000px`);
    assert.ok(edge >= 150 && edge <= 357, `${edge} cells for 400px`);
  }
  assert.equal(MAX_TRAVEL, 400);
  /* Over the same draws the two are the same count. */
  assert.equal(lay({ x: 0, y: 100 }, { x: 2000, y: 100 }, seed(9)).length, lay({ x: 0, y: 100 }, { x: 400, y: 100 }, seed(9)).length);
});

test('layCells: no travel lays 0 to 7 cells', () => {
  const rnd = seed(3);
  let most = 0, laid = 0;
  for (let i = 0; i < 200; i++) {
    const n = lay({ x: 50, y: 50 }, { x: 50, y: 50 }, rnd).length;
    assert.ok(n >= 0 && n <= 7, `${n} cells`);
    most = Math.max(most, n);
    if (n > 0) laid++;
  }
  assert.ok(most >= 3, 'a cluster is laid now and then');
  assert.ok(laid > 40 && laid < 160, `${laid} of 200 washes laid a cluster: about half`);
  assert.equal(lay({ x: 50, y: 50 }, { x: 50, y: 50 }, () => 0).length, 0, 'the lowest draw lays nothing');
});

test('layCells: each cell is born now, over ink as told, at rest, 1.4 to 4.8 across, and lives 0.385 to 1.885 times lasts', () => {
  for (const [lasts, overInk, now] of [[2.2, true, 7000], [5, false, 123.5]] as const) {
    const rnd = seed(4);
    let n = 0, rMin = Infinity, rMax = 0, lMin = Infinity, lMax = 0;
    for (let i = 0; i < 40; i++) {
      for (const c of lay({ x: 20, y: 100 }, { x: 180, y: 100 }, rnd, { overInk, now, lasts })) {
        n++;
        assert.equal(c.born, now);
        assert.equal(c.ink, overInk);
        assert.equal(c.vx, 0);
        assert.equal(c.vy, 0);
        assert.ok(c.r >= 1.4 && c.r <= 4.8, `r ${c.r}`);
        assert.ok(c.life >= 0.385 * lasts - 1e-9 && c.life <= 1.885 * lasts + 1e-9, `life ${c.life} for lasts ${lasts}`);
        rMin = Math.min(rMin, c.r); rMax = Math.max(rMax, c.r); lMin = Math.min(lMin, c.life); lMax = Math.max(lMax, c.life);
      }
    }
    assert.ok(n > 2000);
    assert.ok(rMax - rMin > 2, 'sizes vary');
    assert.ok(lMax - lMin > lasts * 0.8, 'lives vary');
  }
});

test('layCells: no cell is farther than 1.1 of the brush radius plus 6 from the segment', () => {
  const rnd = seed(5);
  const paths: [Pt, Pt][] = [[{ x: 20, y: 100 }, { x: 180, y: 100 }], [{ x: 50, y: 50 }, { x: 146, y: 178 }], [{ x: 90, y: 90 }, { x: 90, y: 90 }]];
  for (const [from, to] of paths) {
    let n = 0;
    for (let i = 0; i < 60; i++) {
      for (const c of lay(from, to, rnd)) { n++; assert.ok(toSegment(c, from, to) <= 1.1 * RAD + 6 + 1e-9, `${toSegment(c, from, to)} from the segment`); }
    }
    assert.ok(n > 0);
  }
});

test('layCells: over 200 washes of 160px most cells are well off the path, with some on each side', () => {
  const rnd = seed(6);
  for (const [from, to] of [[{ x: 100, y: 100 }, { x: 260, y: 100 }], [{ x: 50, y: 50 }, { x: 146, y: 178 }]] as [Pt, Pt][]) {
    let n = 0, far = 0, a = 0, b = 0, onLine = 0;
    for (let i = 0; i < 200; i++) {
      for (const c of lay(from, to, rnd)) {
        n++;
        const d = toLine(c, from, to);
        if (Math.abs(d) > RAD / 2) far++;
        if (Math.abs(d) <= 0.3 * RAD) onLine++;
        if (d > 0) a++; else if (d < 0) b++;
      }
    }
    assert.ok(n > 0);
    assert.ok(far / n >= 0.65, `${far / n} of the cells are over half a brush radius from the line`);
    assert.ok(onLine / n <= 0.2, `${onLine / n} of the cells are within 0.3 of a brush radius of the line`);
    assert.ok(a / n >= 0.25 && b / n >= 0.25, `${a / n} on one side, ${b / n} on the other`);
  }
});

test('layCells: over 200 washes with no travel most cells are over half a brush radius from the point', () => {
  const rnd = seed(7);
  const at = { x: 80, y: 80 };
  let n = 0, far = 0;
  for (let i = 0; i < 200; i++) for (const c of lay(at, at, rnd)) { n++; if (Math.hypot(c.x - at.x, c.y - at.y) > RAD / 2) far++; }
  assert.ok(n > 100, `${n} cells`);
  assert.ok(far / n >= 0.6, `${far / n} of the cells are over half a brush radius from the point`);
});

test('layCells: the same draws give the same cells', () => {
  const run = () => lay({ x: 20, y: 100 }, { x: 180, y: 130 }, seed(8), { now: 900 });
  const first = run();
  assert.ok(first.length >= 60);
  assert.deepEqual(run(), first);
  assert.notDeepEqual(lay({ x: 20, y: 100 }, { x: 180, y: 130 }, seed(9), { now: 900 }), first);
});

// ---- pushCells and moveCells

const A: Pt = { x: 100, y: 100 }, B: Pt = { x: 200, y: 100 };
const secondOf = (cells: Cell[]) => { for (let i = 0; i < 60; i++) moveCells(cells, 1 / 60); };
const R_LO = 0.8 * RAD - 4, R_HI = 1.25 * RAD + 4;

test('pushCells: a cell under the stroke ends out at the brush edge, on the side it was on', () => {
  const rnd = seed(10);
  for (const d0 of [0.5, 3, 7, 11]) {
    for (const side of [1, -1]) {
      const c = cell({ x: 150, y: 100 + side * d0 });
      pushCells([c], A, B, BRUSH, rnd);
      secondOf([c]);
      const d = (c.y - 100) * side;
      assert.ok(d >= R_LO && d <= R_HI, `from ${d0} on side ${side} to ${d}`);
    }
  }
});

test('pushCells: a cell on the line is pushed to the brush edge, to either side', () => {
  const rnd = seed(11);
  let up = 0, down = 0;
  for (let i = 0; i < 200; i++) {
    const c = cell({ x: 120 + (i % 7) * 10, y: 100 });
    pushCells([c], A, B, BRUSH, rnd);
    secondOf([c]);
    const d = Math.abs(c.y - 100);
    assert.ok(d >= R_LO && d <= R_HI, `on the line to ${d}`);
    if (c.y > 100) down++; else up++;
  }
  assert.ok(up > 20 && down > 20, `${up} one way, ${down} the other`);
});

test('pushCells: a cell the brush radius times 0.8 or more from the line is not touched', () => {
  const rnd = seed(12);
  for (const d0 of [12.5, 15, 20, 40]) {
    for (const side of [1, -1]) {
      const c = cell({ x: 150, y: 100 + side * d0, born: 777 }), twin = cell({ ...c });
      pushCells([c], A, B, BRUSH, rnd);
      assert.equal(c.vx, 0);
      assert.equal(c.vy, 0);
      assert.equal(c.born, 777);
      secondOf([c]);
      secondOf([twin]);
      near(c.x, twin.x, 1e-9); near(c.y, twin.y, 1e-9);
    }
  }
});

test('pushCells: a cell pushed moves along the stroke by no more than 0.2 of its length', () => {
  const rnd = seed(13);
  const cells = Array.from({ length: 60 }, (_, i) => cell({ x: 110 + (i % 8) * 10, y: 100 + ((i * 7) % 23) - 11 }));
  const x0 = cells.map((c) => c.x);
  pushCells(cells, A, B, BRUSH, rnd);
  secondOf(cells);
  cells.forEach((c, i) => assert.ok(Math.abs(c.x - x0[i]!) <= 0.2 * 100 + 1e-9, `moved ${c.x - x0[i]!} along`));
  assert.ok(cells.some((c) => Math.abs(c.y - 100) >= R_LO), 'and the cells were pushed');
});

test('pushCells: ten pushes by one stroke before the cell moves put it no farther than 1.25 radii and 4px from the line', () => {
  const rnd = seed(14);
  for (const d0 of [0, 2, 6, 11]) {
    for (const side of [1, -1]) {
      const c = cell({ x: 150, y: 100 + side * d0 });
      for (let i = 0; i < 10; i++) pushCells([c], A, B, BRUSH, rnd);
      secondOf([c]);
      assert.ok(Math.abs(c.y - 100) <= R_HI, `from ${d0}: ${Math.abs(c.y - 100)} from the line`);
    }
  }
  const pushed = cell({ x: 150, y: 105 });
  pushCells([pushed], A, B, BRUSH, rnd);
  secondOf([pushed]);
  assert.ok(Math.abs(pushed.y - 100) >= R_LO, 'one push does move it out');
});

test('pushCells: a push never makes born later, and makes it earlier by 0.35 of the life for between 4% and 25% of the cells', () => {
  const rnd = seed(15);
  const cells = Array.from({ length: 1000 }, (_, i) => cell({ x: 110 + (i % 80), y: 100 + (((i * 37) % 21) - 10) * 1.05, born: 10_000, life: 5 }));
  const born0 = cells.map((c) => c.born);
  pushCells(cells, A, B, BRUSH, rnd);
  let earlier = 0;
  cells.forEach((c, i) => {
    assert.ok(c.born <= born0[i]!, `born made later: ${c.born}`);
    if (c.born < born0[i]!) { earlier++; near(born0[i]! - c.born, 0.35 * 5 * 1000, 1e-6, 'earlier by'); }
  });
  assert.ok(earlier >= 40 && earlier <= 250, `${earlier} of 1000 made earlier`);
});

test('pushCells: a stroke with no travel pushes the cells within 0.8 radii of its point away from the point', () => {
  const rnd = seed(16);
  const at: Pt = { x: 100, y: 100 };
  for (const dist of [3, 6, 10, 11.5]) {
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const c = cell({ x: at.x + dist * Math.cos(a), y: at.y + dist * Math.sin(a) }), twin = cell({ ...c });
      pushCells([c], at, at, BRUSH, rnd);
      secondOf([c]); secondOf([twin]);
      const away = Math.hypot(c.x - at.x, c.y - at.y), alone = Math.hypot(twin.x - at.x, twin.y - at.y);
      assert.ok(away > alone + 0.5, `from ${dist} at angle ${k}: ${away} against ${alone} unpushed`);
    }
  }
  for (const dist of [12.5, 20, 40]) {
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const c = cell({ x: at.x + dist * Math.cos(a), y: at.y + dist * Math.sin(a), born: 555 }), was = { ...c };
      pushCells([c], at, at, BRUSH, rnd);
      assert.deepEqual(c, was, `a cell ${dist}px from the point is left as it was`);
    }
  }
});

test('moveCells: a cell with no velocity moves down by SAG times dt and not sideways', () => {
  assert.equal(SAG, 3);
  for (const dt of [1 / 60, 0.05, 0.5]) {
    const c = cell({ x: 40, y: 70 });
    moveCells([c], dt);
    near(c.y, 70 + SAG * dt, 1e-9, `dt ${dt}`);
    near(c.x, 40, 1e-9, `dt ${dt}`);
  }
});

test('moveCells: a cell whose vy is 0 or more never moves up', () => {
  for (const [vx, vy] of [[0, 0], [40, 0], [-25, 12], [0, 80]] as const) {
    const c = cell({ x: 40, y: 70, vx, vy });
    let last = c.y;
    for (let i = 0; i < 90; i++) {
      moveCells([c], 1 / 60);
      assert.ok(c.y >= last - 1e-12, `moved up from ${last} to ${c.y} at ${vx}, ${vy}`);
      last = c.y;
    }
  }
});

test('moveCells: after a second in steps of 1/60 a cell is under 1% of the velocity it had', () => {
  for (const [vx, vy] of [[100, -50], [-80, 30], [0, 120]] as const) {
    const c = cell({ vx, vy });
    secondOf([c]);
    assert.ok(Math.abs(c.vx) < Math.abs(vx) * 0.01 + 1e-12, `vx ${vx} became ${c.vx}`);
    assert.ok(Math.abs(c.vy) < Math.abs(vy) * 0.01 + 1e-12, `vy ${vy} became ${c.vy}`);
  }
  const c = cell({ x: 0, y: 0, vx: 100, vy: -50 });
  moveCells([c], 1 / 60);
  assert.ok(c.x > 0, 'it moved by its velocity');
});

// ---- cellLook

const BORN = 1000;
const look = (life: number, age: number, r = 3) => cellLook(cell({ r, life, born: BORN }), BORN + age * 1000);

test('cellLook: null before it is born and once its life is over', () => {
  assert.equal(look(10, -0.001), null);
  assert.equal(look(10, -5), null);
  assert.equal(look(10, 10), null);
  assert.equal(look(10, 12), null);
  assert.equal(look(2.2, 2.2), null);
  assert.notEqual(look(10, 0), null);
});

test('cellLook: at age 0 the amount is 0 and the lather reaches REACH radii; it is half full at 1/16 and full from 1/8', () => {
  for (const [life, r] of [[10, 3], [2.2, 4.5]] as const) {
    assert.deepEqual(look(life, 0, r), { amount: 0, reach: REACH * r });
    const q = look(life, 1 / 16, r)!;
    near(q.amount, FULL / 2, 1e-9); near(q.reach, REACH * r, 1e-9);
    for (const age of [1 / 8, 0.5, 1, 0.6 * life]) {
      const f = look(life, age, r)!;
      near(f.amount, FULL, 1e-9, `age ${age}`); near(f.reach, REACH * r, 1e-9, `age ${age}`);
    }
  }
});

test('cellLook: at k = 0.8 the amount is half and the reach 1.175 times as far; just under k = 1 the amount is just over 0 and the reach just under 1.35 times', () => {
  for (const [life, r] of [[10, 3], [2.2, 4.5]] as const) {
    const m = look(life, 0.8 * life, r)!;
    near(m.amount, FULL / 2, 1e-9); near(m.reach, REACH * r * 1.175, 1e-9);
    const e = look(life, 0.999 * life, r)!;
    assert.ok(e.amount > 0 && e.amount < 0.01, `amount ${e.amount}`);
    assert.ok(e.reach < REACH * r * 1.35 && e.reach > REACH * r * 1.34, `reach ${e.reach}`);
  }
});

test('cellLook: from age 1/8 on the amount never rises and the reach never falls', () => {
  for (const life of [10, 2.2]) {
    let amount = Infinity, reach = 0, steps = 0;
    for (let age = 1 / 8; age < life; age += life / 997) {
      const l = look(life, age);
      if (!l) break;
      assert.ok(l.amount <= amount + 1e-9, `amount rose to ${l.amount} at age ${age}`);
      assert.ok(l.reach >= reach - 1e-9, `reach fell to ${l.reach} at age ${age}`);
      amount = l.amount; reach = l.reach; steps++;
    }
    assert.ok(steps > 900);
    assert.ok(amount < FULL / 4 && reach > REACH * 3 * 1.2, 'and it did change over the life');
  }
});

// ---- amountsOf

const WHOLE = { x: 0, y: 0, w: 200, h: 200 };
/** A full cell: aged a second of a ten second life, so its amount is FULL and its reach REACH * r. */
const NOW = 5000;
const full = (o: Partial<Cell> = {}) => cell({ x: 50.5, y: 50.5, r: 4, born: NOW - 1000, life: 10, ...o });
const at = (a: Amounts, x: number, y: number) => a.all[(y - a.y) * a.w + (x - a.x)]!;
const inkAt = (a: Amounts, x: number, y: number) => a.ink[(y - a.y) * a.w + (x - a.x)]!;

test('amountsOf: a full cell adds amount times (1 - dist^2 / reach^2)^3 near its middle and nothing beyond its reach', () => {
  const a = amountsOf([full()], NOW, WHOLE)!;
  assert.ok(a);
  near(at(a, 50, 50), FULL, 0.001);
  near(at(a, 54, 50), 0.9 * (1 - 16 / 134.56) ** 3, 0.001);
  near(at(a, 50, 56), 0.9 * (1 - 36 / 134.56) ** 3, 0.001);
  let checked = 0;
  for (let y = a.y; y < a.y + a.h; y++) {
    for (let x = a.x; x < a.x + a.w; x++) {
      if (Math.hypot(x + 0.5 - 50.5, y + 0.5 - 50.5) > 11.6) { assert.equal(at(a, x, y), 0, `px ${x}, ${y}`); checked++; }
    }
  }
  assert.ok(checked > 0, 'the box holds px past the reach');
  assert.equal(inkAt(a, 50, 50), 0, 'a cell laid off ink has no ink');
});

test('amountsOf: amounts add, and ink is the sum of the cells over ink', () => {
  const a = amountsOf([full(), full({ ink: true })], NOW, WHOLE)!;
  assert.ok(a);
  near(at(a, 50, 50), 2 * FULL, 0.002);
  near(inkAt(a, 50, 50), FULL, 0.001);
  near(at(a, 54, 50), 2 * 0.9 * (1 - 16 / 134.56) ** 3, 0.002);
  near(inkAt(a, 54, 50), 0.9 * (1 - 16 / 134.56) ** 3, 0.001);
  const b = amountsOf([full({ ink: true })], NOW, WHOLE)!;
  near(inkAt(b, 53, 49), at(b, 53, 49), 1e-6);
  assert.ok(at(b, 53, 49) > 0.1);
});

test('amountsOf: a cell as it ages adds the amount and the reach of its look', () => {
  const young = cell({ x: 50.5, y: 50.5, r: 4, born: NOW - 62.5, life: 10 });
  const a = amountsOf([young], NOW, WHOLE)!;
  near(at(a, 50, 50), FULL / 2, 0.001);
  const old = cell({ x: 50.5, y: 50.5, r: 4, born: NOW - 8000, life: 10 });
  const b = amountsOf([old], NOW, WHOLE)!;
  const reach = REACH * 4 * 1.175;
  near(at(b, 50, 50), FULL / 2, 0.001);
  near(at(b, 53, 50), (FULL / 2) * (1 - 9 / (reach * reach)) ** 3, 0.001);
  /* Past the young cell's reach, within the old one's: only the old one holds lather there. */
  assert.ok(at(b, 62, 50) > 0);
});

test('amountsOf: the box is whole px, holds every point a live cell reaches with at most 3px to spare, and stays in the clip', () => {
  const a = amountsOf([full()], NOW, WHOLE)!;
  assert.ok(a);
  for (const v of [a.x, a.y, a.w, a.h]) assert.ok(Number.isInteger(v), `${v} is whole`);
  assert.ok(a.all.length >= a.w * a.h && a.ink.length >= a.w * a.h);
  assert.ok(a.x <= 38 && a.x >= 36, `x ${a.x}`);
  assert.ok(a.y <= 38 && a.y >= 36, `y ${a.y}`);
  assert.ok(a.x + a.w >= 63 && a.x + a.w <= 65, `right edge ${a.x + a.w}`);
  assert.ok(a.y + a.h >= 63 && a.y + a.h <= 65, `bottom edge ${a.y + a.h}`);

  const edge = amountsOf([full({ x: 3.5, y: 3.5 })], NOW, WHOLE)!;
  assert.ok(edge);
  assert.ok(edge.x >= 0 && edge.y >= 0 && edge.x + edge.w <= 200 && edge.y + edge.h <= 200, 'inside the clip');
  assert.equal(edge.x, 0);
  near(at(edge, 0, 0), 0.9 * (1 - (2 * 3.0 ** 2) / 134.56) ** 3, 0.001);

  const clip = { x: 40, y: 40, w: 20, h: 20 };
  const c = amountsOf([full()], NOW, clip)!;
  assert.ok(c);
  assert.deepEqual({ x: c.x, y: c.y, w: c.w, h: c.h }, clip, 'the reach covers the whole clip');
  near(at(c, 50, 50), FULL, 0.001);
  near(at(c, 54, 50), 0.9 * (1 - 16 / 134.56) ** 3, 0.001);
});

test('amountsOf: a dead cell holds no part of the box', () => {
  const a = amountsOf([full(), full({ x: 150.5, y: 150.5, born: NOW - 20_000 }), full({ x: 150.5, y: 20.5, born: NOW + 5000 })], NOW, WHOLE)!;
  assert.ok(a);
  assert.ok(a.w <= 30 && a.h <= 30, `${a.w} by ${a.h} for one live cell`);
});

test('amountsOf: null with no live cell, with none reaching into the clip, and when the box would be under 2px', () => {
  assert.equal(amountsOf([], NOW, WHOLE), null);
  assert.equal(amountsOf([full({ born: NOW - 20_000 })], NOW, WHOLE), null, 'life over');
  assert.equal(amountsOf([full({ born: NOW + 1000 })], NOW, WHOLE), null, 'not born');
  assert.equal(amountsOf([full()], NOW, { x: 500, y: 500, w: 100, h: 100 }), null, 'out of the clip');
  assert.equal(amountsOf([full()], NOW, { x: 45, y: 45, w: 1, h: 1 }), null, 'a clip of 1px');
  assert.equal(amountsOf([full()], NOW, { x: 62, y: 0, w: 100, h: 200 }), null, 'a sliver of reach');
  assert.notEqual(amountsOf([full()], NOW, WHOLE), null);
});

// ---- shadeMass

const LOOK: MassLook = { relief: RELIEF, lace: LACE, tint: [236, 200, 205] };
const alphaOf = (p: { width: number; data: Uint8ClampedArray }, i: number, j: number) => p.data[4 * (j * p.width + i) + 3]!;
const rgbOfPx = (p: { width: number; data: Uint8ClampedArray }, i: number, j: number) => [p.data[4 * (j * p.width + i)]!, p.data[4 * (j * p.width + i) + 1]!, p.data[4 * (j * p.width + i) + 2]!];
/** An Amounts of a box of whole px from a function of the px. */
const field = (x: number, y: number, w: number, h: number, f: (i: number, j: number) => number, inkF: (i: number, j: number) => number = () => 0): Amounts => {
  const all = new Float32Array(w * h), ink = new Float32Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { all[j * w + i] = f(i, j); ink[j * w + i] = inkF(i, j); }
  return { x, y, w, h, all, ink };
};
/** What full cells (r 4, FULL at the middle, reach REACH * r) add together over a box. */
const cellsField = (cells: { x: number; y: number; ink: boolean }[], x: number, y: number, w: number, h: number): Amounts => {
  const reach = REACH * 4;
  const sum = (i: number, j: number, only: boolean) => {
    let s = 0;
    for (const c of cells) {
      if (only && !c.ink) continue;
      const d2 = (x + i + 0.5 - c.x) ** 2 + (y + j + 0.5 - c.y) ** 2;
      if (d2 < reach * reach) s += FULL * (1 - d2 / (reach * reach)) ** 3;
    }
    return s;
  };
  return field(x, y, w, h, (i, j) => sum(i, j, false), (i, j) => sum(i, j, true));
};
const copyData = (p: { data: Uint8ClampedArray; width: number; height: number }) => Uint8ClampedArray.from(p.data.subarray(0, p.width * p.height * 4));

test('shadeMass: the picture is the box times the density, and null when either side is under 1px', () => {
  const a = field(7, 9, 33, 17, () => 1);
  const p = shadeMass(a, 1.5, null, LOOK)!;
  assert.ok(p);
  assert.deepEqual([p.x, p.y, p.width, p.height], [Math.round(7 * 1.5), Math.round(9 * 1.5), Math.floor(33 * 1.5), Math.floor(17 * 1.5)]);
  assert.ok(p.data.length >= p.width * p.height * 4);
  const q = shadeMass(field(3, 4, 40, 40, () => 1), 2, null, LOOK)!;
  assert.deepEqual([q.x, q.y, q.width, q.height], [6, 8, 80, 80]);
  assert.equal(shadeMass(field(0, 0, 2, 2, () => 1), 0.4, null, LOOK), null, 'under 1px a side');
  assert.equal(shadeMass(field(0, 0, 40, 2, () => 1), 0.4, null, LOOK), null, 'under 1px high');
});

test('shadeMass: alpha is 0 wherever the amount is 0.43 or less, and at least 185 where it is 0.57 or more (no tile, or lace 0)', () => {
  const w = 60, h = 6;
  const a = field(0, 0, w, h, (i) => 0.02 * (i + 0.5));
  const tile = bubbleTile(1);
  for (const [t, look] of [[null, LOOK], [tile, { ...LOOK, lace: 0 }], [null, { ...LOOK, lace: 1 }]] as const) {
    const p = shadeMass(a, 1, t, look)!;
    assert.ok(p);
    let low = 0, high = 0;
    for (let j = 1; j < h - 1; j++) {
      for (let i = 1; i < w - 1; i++) {
        const amount = 0.02 * (i + 0.5);
        if (amount <= 0.43) { assert.equal(alphaOf(p, i, j), 0, `alpha at amount ${amount}`); low++; }
        if (amount >= 0.57) { assert.ok(alphaOf(p, i, j) >= 185, `alpha ${alphaOf(p, i, j)} at amount ${amount}`); high++; }
      }
    }
    assert.ok(low > 10 && high > 10);
  }
});

test('shadeMass: the amount at a picture px is read between the amounts px middles', () => {
  const w = 24, h = 4;
  const a = field(0, 0, w, h, (i) => 0.1 * i);
  const p = shadeMass(a, 2, null, LOOK)!;
  assert.ok(p);
  assert.equal(p.width, 48);
  let low = 0, high = 0;
  for (let j = 2; j < p.height - 2; j++) {
    for (let i = 1; i < p.width - 1; i++) {
      const amount = 0.1 * ((i + 0.5) / 2 - 0.5);
      if (amount < 0 || amount > 0.1 * (w - 1)) continue;
      if (amount <= 0.425) { assert.equal(alphaOf(p, i, j), 0, `alpha at ${amount}`); low++; }
      if (amount >= 0.575) { assert.ok(alphaOf(p, i, j) >= 185, `alpha ${alphaOf(p, i, j)} at ${amount}`); high++; }
    }
  }
  assert.ok(low > 4 && high > 4);
});

test('shadeMass: with any tile and lace up to 1, alpha is at least 250 wherever the amount is 1.3 or more', () => {
  const w = 60, h = 6;
  const a = field(0, 0, w, h, (i) => 0.04 * (i + 0.5));
  for (const [t, lace] of [[bubbleTile(1), 1], [bubbleTile(1), LACE], [bubbleTile(1), 0], [null, LACE]] as const) {
    const p = shadeMass(a, 1, t, { ...LOOK, lace })!;
    assert.ok(p);
    let n = 0;
    for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) if (0.04 * (i + 0.5) >= 1.3) { assert.ok(alphaOf(p, i, j) >= 250, `alpha ${alphaOf(p, i, j)} at amount ${0.04 * (i + 0.5)}`); n++; }
    assert.ok(n > 10);
  }
});

test('shadeMass: lace opens between 25% and 80% of a 0.6 sheet into holes with the tile, and none without lace', () => {
  const a = field(0, 0, 160, 160, () => 0.6);
  const tile = bubbleTile(1);
  const holes = (look: MassLook) => {
    const p = shadeMass(a, 1, tile, look)!;
    assert.ok(p);
    assert.equal(p.width, 160); assert.equal(p.height, 160);
    let n = 0;
    for (let j = 0; j < 160; j++) for (let i = 0; i < 160; i++) if (alphaOf(p, i, j) < 40) n++;
    return n / (160 * 160);
  };
  const laced = holes({ ...LOOK, lace: LACE });
  assert.ok(laced >= 0.25 && laced <= 0.8, `${laced} of the px are holes`);
  assert.equal(holes({ ...LOOK, lace: 0 }), 0);
});

test('shadeMass: the bubbles stay where they are: a box one tile over holds the same bytes, and a box 37px over does not', () => {
  const tile = bubbleTile(1);
  const picture = (x: number) => copyData(shadeMass(field(x, 0, 160, 160, () => 0.6), 1, tile, { ...LOOK, lace: LACE })!);
  const home = picture(0);
  assert.deepEqual(picture(160), home);
  assert.notDeepEqual(picture(37), home);
  assert.deepEqual(picture(0), home);
});

test('shadeMass: two full cells one reach apart are one body, and three reaches apart are two', () => {
  const reach = REACH * 4;
  const one = cellsField([{ x: 40.5, y: 40.5, ink: false }, { x: 40.5 + reach, y: 40.5, ink: false }], 20, 20, 60, 40);
  const p = shadeMass(one, 1, null, LOOK)!;
  assert.ok(p);
  for (let i = 41; i <= 50; i++) assert.ok(alphaOf(p, i - 20, 40 - 20) > 0, `no body at px ${i}`);
  const two = cellsField([{ x: 40.5, y: 40.5, ink: false }, { x: 40.5 + 3 * reach, y: 40.5, ink: false }], 20, 20, 60, 40);
  const q = shadeMass(two, 1, null, LOOK)!;
  assert.ok(q);
  assert.equal(alphaOf(q, 57 - 20, 40 - 20), 0, 'a gap midway');
  assert.ok(alphaOf(q, 40 - 20, 40 - 20) > 0 && alphaOf(q, 76 - 20, 40 - 20) > 0, 'and each cell is there');
});

test('shadeMass: lit from the upper left, the px up and to the left are lighter than those down and to the right', () => {
  const a = cellsField([{ x: 40.5, y: 40.5, ink: false }], 20, 20, 40, 40);
  const p = shadeMass(a, 1, null, LOOK)!;
  assert.ok(p);
  let ulSum = 0, ulN = 0, drSum = 0, drN = 0;
  for (let j = 0; j < p.height; j++) {
    for (let i = 0; i < p.width; i++) {
      if (alphaOf(p, i, j) <= 200) continue;
      const x = p.x + i + 0.5, y = p.y + j + 0.5;
      const [r, g, b] = rgbOfPx(p, i, j);
      if (x < 40.5 && y < 40.5) { ulSum += r! + g! + b!; ulN++; } else if (x > 40.5 && y > 40.5) { drSum += r! + g! + b!; drN++; }
    }
  }
  assert.ok(ulN >= 3 && drN >= 3, `px up-left ${ulN}, down-right ${drN}`);
  assert.ok(ulSum / ulN > drSum / drN, `up-left ${ulSum / ulN}, down-right ${drSum / drN}`);
});

test('shadeMass: lather over ink takes the tint and lather off it is white', () => {
  const cells = (ink: boolean) => Array.from({ length: 9 }, () => ({ x: 20.5, y: 20.5, ink }));
  const tint = [236, 200, 205] as const;
  const over = shadeMass(cellsField(cells(true), 0, 0, 40, 40), 1, null, { ...LOOK, tint })!;
  assert.ok(over);
  rgbOfPx(over, 20, 20).forEach((v, k) => near(v, tint[k]!, 12, `channel ${k} over ink`));
  const off = shadeMass(cellsField(cells(false), 0, 0, 40, 40), 1, null, { ...LOOK, tint })!;
  rgbOfPx(off, 20, 20).forEach((v) => near(v, 255, 12, 'off ink'));
});

test('shadeMass: at density 2 the picture is twice as wide and as tall, with 3.4 to 4.6 times the px of alpha over 128', () => {
  const grid: { x: number; y: number; ink: boolean }[] = [];
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) grid.push({ x: 30.5 + i * 12, y: 30.5 + j * 12, ink: false });
  const a = cellsField(grid, 10, 10, 60, 60);
  const one = shadeMass(a, 1, null, LOOK)!, two = shadeMass(a, 2, null, LOOK)!;
  assert.ok(one && two);
  assert.ok(Math.abs(two.width - 2 * one.width) <= 1 && Math.abs(two.height - 2 * one.height) <= 1, `${one.width}x${one.height} against ${two.width}x${two.height}`);
  const solid = (p: typeof one) => { let n = 0; for (let j = 0; j < p.height; j++) for (let i = 0; i < p.width; i++) if (alphaOf(p, i, j) > 128) n++; return n; };
  const ratio = solid(two) / solid(one);
  assert.ok(solid(one) > 100);
  assert.ok(ratio >= 3.4 && ratio <= 4.6, `ratio ${ratio}`);
});

test('shadeMass: the same arguments give the same bytes', () => {
  const a = cellsField([{ x: 40.5, y: 40.5, ink: true }, { x: 50.5, y: 44.5, ink: false }], 20, 20, 50, 40);
  const tile = bubbleTile(2);
  const first = shadeMass(a, 2, tile, LOOK)!;
  const bytes = copyData(first);
  const again = shadeMass(a, 2, tile, LOOK)!;
  assert.deepEqual([again.x, again.y, again.width, again.height], [first.x, first.y, first.width, first.height]);
  assert.deepEqual(copyData(again), bytes);
  assert.ok(bytes.some((v) => v !== 0));
});
