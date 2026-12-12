/** The builder's own tests for the lather: what the acceptance pack leaves open (buffers, pushes sent twice, ink, stale bytes). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bubbleTile } from './bubbles.ts';
import {
  FULL, LACE, RELIEF, amountsOf, cellLook, layCells, moveCells, pushCells, shadeMass,
  type Cell, type MassLook,
} from './lather.ts';

const seed = (a: number) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const cell = (o: Partial<Cell> = {}): Cell => ({ x: 0, y: 0, vx: 0, vy: 0, r: 4, born: 4000, life: 10, ink: false, ...o });
const NOW = 5000;
const WHOLE = { x: 0, y: 0, w: 400, h: 400 };
const LOOK: MassLook = { relief: RELIEF, lace: LACE, tint: [236, 200, 205] };

test('amountsOf reuses its arrays across calls and never shrinks them', () => {
  const big = amountsOf([cell({ x: 100.5, y: 100.5, r: 4.8 }), cell({ x: 160.5, y: 130.5, r: 4.8 })], NOW, WHOLE)!;
  const small = amountsOf([cell({ x: 50.5, y: 50.5, r: 2 })], NOW, WHOLE)!;
  assert.ok(big && small);
  assert.ok(small.w * small.h < big.w * big.h);
  assert.equal(small.all, big.all);
  assert.equal(small.ink, big.ink);
  /* A smaller box is cleared: no lather left over from the larger one. */
  let sum = 0;
  for (let i = 0; i < small.w * small.h; i++) sum += small.all[i]!;
  assert.ok(sum > 0);
  const again = amountsOf([cell({ x: 50.5, y: 50.5, r: 2 })], NOW, WHOLE)!;
  for (let i = 0; i < again.w * again.h; i++) assert.equal(again.all[i], small.all[i]);
});

test('amountsOf: ink holds only the cells over ink, and never more than all', () => {
  const a = amountsOf([cell({ x: 50.5, y: 50.5, ink: true }), cell({ x: 60.5, y: 50.5, ink: false })], NOW, WHOLE)!;
  let inkSum = 0, allSum = 0;
  for (let i = 0; i < a.w * a.h; i++) { assert.ok(a.ink[i]! <= a.all[i]! + 1e-6); inkSum += a.ink[i]!; allSum += a.all[i]!; }
  assert.ok(inkSum > 0 && inkSum < allSum);
  const none = amountsOf([cell({ x: 50.5, y: 50.5 })], NOW, WHOLE)!;
  for (let i = 0; i < none.w * none.h; i++) assert.equal(none.ink[i], 0);
});

test('amountsOf: a cell born this instant has no amount, so it is not live', () => {
  assert.equal(amountsOf([cell({ born: NOW })], NOW, WHOLE), null);
});

test('cellLook: the amount falls steadily and the reach grows steadily once the lather starts to thin', () => {
  const c = cell({ life: 4, born: 0 });
  let last = cellLook(c, 125)!;
  for (let t = 150; t < 3990; t += 10) {
    const l = cellLook(c, t)!;
    assert.ok(l.amount <= last.amount + 1e-12 && l.reach >= last.reach - 1e-12, `at ${t}`);
    last = l;
  }
});

test('pushCells: a cell already on its way out is not sent out twice', () => {
  const A = { x: 100, y: 100 }, B = { x: 200, y: 100 };
  const rnd = seed(1);
  const c = cell({ x: 150, y: 104 });
  pushCells([c], A, B, 30, rnd);
  const first = { vx: c.vx, vy: c.vy };
  for (let i = 0; i < 9; i++) pushCells([c], A, B, 30, rnd);
  /* Out speed is at most (1.1 r - d) * 8 and along speed 1.2 times the stroke, however many pushes. */
  assert.ok(c.vy <= (1.1 * 15 - 4) * 8 + 1e-9, `vy ${c.vy}`);
  assert.ok(c.vx <= 1.2 * 100 + 1e-9, `vx ${c.vx}`);
  assert.ok(c.vy >= first.vy - 1e-9 && c.vx >= first.vx - 1e-9);
});

test('pushCells: born is moved earlier in ms, by 0.35 of the life', () => {
  const rnd = seed(2);
  const cells = Array.from({ length: 300 }, (_, i) => cell({ x: 120 + (i % 50), y: 100 + (i % 7), born: 9000, life: 2 }));
  pushCells(cells, { x: 100, y: 100 }, { x: 200, y: 100 }, 30, rnd);
  const moved = cells.filter((c) => c.born !== 9000);
  assert.ok(moved.length > 0);
  for (const c of moved) assert.ok(Math.abs(c.born - (9000 - 700)) < 1e-6);
});

test('layCells: lays nothing outside the brush on a stroke of 2,000px, and from 0.385 lasts up', () => {
  const cells = layCells({ x: 0, y: 0 }, { x: 2000, y: 0 }, 30, false, 0, 2, seed(3));
  for (const c of cells) { assert.ok(Math.abs(c.y) <= 1.1 * 15 + 6); assert.ok(c.life >= 0.77 - 1e-9); }
});

test('moveCells: a cell pushed sideways ends where its speed said, a fraction of a second', () => {
  const c = cell({ vx: 80 });
  for (let i = 0; i < 60; i++) moveCells([c], 1 / 60);
  /* Distance is v / 8 for a speed that dies as exp(-8 t). */
  assert.ok(Math.abs(c.x - 10) < 1, `x ${c.x}`);
});

test('shadeMass reuses its bytes across calls, and a px with no lather is all zero bytes', () => {
  const field = (w: number, h: number, v: number) => ({ x: 0, y: 0, w, h, all: new Float32Array(w * h).fill(v), ink: new Float32Array(w * h) });
  const tile = bubbleTile(1);
  const a = shadeMass(field(64, 64, 1.5), 1, tile, LOOK)!;
  const bigData = a.data;
  const mid = shadeMass(field(40, 40, 1.5), 1, tile, LOOK)!;
  assert.notEqual(mid.data.buffer, bigData.buffer, 'the last picture is left alone by the next');
  const b = shadeMass(field(40, 40, 0), 1, tile, LOOK)!;
  assert.equal(b.data.buffer, bigData.buffer, 'the one before last is used again');
  assert.equal(b.data.length, b.width * b.height * 4, 'a smaller picture after a larger one is exactly its own bytes, as ImageData wants');
  for (let i = 0; i < b.width * b.height * 4; i++) assert.equal(b.data[i], 0, `byte ${i}`);
});

test('shadeMass: a full amount is opaque foam and the picture reaches FULL of lather as white', () => {
  const w = 20, h = 20;
  const p = shadeMass({ x: 0, y: 0, w, h, all: new Float32Array(w * h).fill(FULL), ink: new Float32Array(w * h) }, 1, null, LOOK)!;
  const o = 4 * (10 * p.width + 10);
  assert.ok(p.data[o + 3]! >= 210);
  assert.ok(p.data[o]! >= 235 && p.data[o + 1]! >= 235 && p.data[o + 2]! >= 235);
});

test('shadeMass at a density between whole numbers: the box is rounded at its corner and floored in size, and every px is read', () => {
  const w = 30, h = 20, all = new Float32Array(w * h).fill(1.5);
  const p = shadeMass({ x: 3, y: 5, w, h, all, ink: new Float32Array(w * h) }, 1.5, bubbleTile(1.5), { ...LOOK, lace: 0 })!;
  assert.deepEqual([p.x, p.y, p.width, p.height], [5, 8, 45, 30]);
  for (let i = 0; i < p.width * p.height; i++) assert.ok(p.data[i * 4 + 3]! >= 250, `px ${i} is foam`);
});
