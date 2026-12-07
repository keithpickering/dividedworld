/**
 * The banner toy's body (docs/plans/2026-12-07-fan-site-banner-plan.md, Task 3): a mushroom that walks until a wall turns it, jumps keeping
 * its speed across, bumps a block from below, falls into a pit and comes back where it started.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { seededRng } from '../../../../engine/ui/shine/seeded.ts';
import { press, start, step, type Body } from './body.ts';
import { makeLevel, type Level, type Tile } from './level.ts';
import { BODY_W, FLOAT_ROW, MAX_STEPS, RESPAWN_MS, STEP, WALK } from './numbers.ts';

/** A hand-made level: `cols` of ground, with pits and floating blocks where asked, the mushroom starting at `x`. */
function level(cols: number, x: number, { pits = [] as number[], floats = [] as number[] } = {}): Level {
  const tiles: Tile[][] = Array.from({ length: 4 }, (_, r) => Array<Tile>(cols).fill(r === 0 ? 'ground' : 'empty'));
  for (const c of pits) tiles[0]![c] = 'empty';
  for (const c of floats) tiles[FLOAT_ROW]![c] = 'block';
  return { cols, offset: 0, tiles, start: { x } };
}
/** Steps a body for `seconds` in frames of 1/60 s, collecting every bump. */
function run(b: Body, l: Level, seconds: number, each?: (b: Body) => void): { body: Body; bumps: { col: number; row: number }[] } {
  const bumps: { col: number; row: number }[] = [];
  for (let t = 0; t < seconds; t += 1 / 60) {
    const r = step(b, l, 1 / 60);
    b = r.body;
    if (r.bumped) bumps.push(r.bumped);
    each?.(b);
  }
  return { body: b, bumps };
}

test('a body stands until pressed, then walks away from the nearer edge', () => {
  const l = level(30, 24);
  const b = start(l);
  assert.equal(b.mode, 'standing');
  assert.equal(run(b, l, 1).body.x, b.x, 'standing still');
  const w = press(b, l);
  assert.equal(w.mode, 'walking');
  assert.equal(w.vx, -WALK, 'near the right edge, it walks left');
  assert.equal(press(start(level(30, 2)), level(30, 2)).vx, WALK, 'near the left edge, it walks right');
});

test('a walking body reaches a wall, turns, and comes back', () => {
  const l = level(20, 10);
  let b = press(start(l), l);
  let turned = false;
  b = run(b, l, 8, (x) => { if (x.vx > 0) turned = true; assert.ok(x.x >= 0 && x.x <= 20 - BODY_W, `inside the banner at ${x.x}`); }).body;
  assert.ok(turned, 'it turned at the left wall');
});

test('a jump keeps the speed across; a press in the air changes nothing', () => {
  const l = level(40, 30);
  let b = run(press(start(l), l), l, 0.2).body;
  const before = b.vx;
  b = press(b, l);
  assert.equal(b.mode, 'jumping');
  assert.equal(b.vx, before);
  b = run(b, l, 0.1).body;
  assert.equal(b.vx, before);
  assert.deepEqual(press(b, l), b, 'a press in the air');
});

/** Walks left at a pit whose right edge is at column 20, and jumps when the body's front edge reaches it. Did it land beyond? */
function leap(width: number): boolean {
  const pits = Array.from({ length: width }, (_, k) => 19 - k);
  const l = level(40, 24, { pits });
  let b = press(start(l), l);
  for (let n = 0; b.x > 20 && n < 10_000; n++) b = step(b, l, STEP).body;
  assert.ok(b.x <= 20, 'it reached the pit');
  b = press(b, l);
  b = run(b, l, 3).body;
  return b.mode !== 'gone' && b.y >= 1 && b.x + BODY_W <= 20 - width;
}

test('a running jump from the pit\'s brink clears a pit three wide, and none six wide', () => {
  assert.equal(leap(3), true, 'three wide');
  assert.equal(leap(6), false, 'six wide');
});

test('a body that falls into a pit is gone, then stands at its start again after the beat', () => {
  const l = level(30, 24, { pits: [10, 11, 12] });
  let b = press(start(l), l);
  b = run(b, l, 6, (x) => { if (x.mode === 'gone') assert.ok(x.goneMs <= RESPAWN_MS); }).body;
  let wentAway = false;
  b = press(start(l), l);
  for (let t = 0; t < 12; t += 1 / 60) {
    b = step(b, l, 1 / 60).body;
    if (b.mode === 'gone') wentAway = true;
    if (wentAway && b.mode === 'standing') break;
  }
  assert.ok(wentAway, 'it fell');
  assert.equal(b.mode, 'standing');
  assert.equal(b.x, l.start.x);
  assert.equal(b.y, 1);
});

test('a jump under a floating block stops the rise and bumps that block', () => {
  const l = level(30, 15, { floats: [14, 15, 16] });
  let b = press(start(l), l);
  b = press(b, l);
  const { bumps, body } = run(b, l, 1);
  assert.equal(bumps.length, 1);
  assert.equal(bumps[0]!.row, FLOAT_ROW);
  assert.ok([14, 15, 16].includes(bumps[0]!.col));
  assert.equal(body.y, 1, 'it came back down to the ground');
});

test('a body walks under the floating blocks without touching them', () => {
  const l = level(30, 20, { floats: [10, 11, 12, 13, 14] });
  const { bumps, body } = run(press(start(l), l), l, 4);
  assert.equal(bumps.length, 0);
  assert.notEqual(body.mode, 'gone');
});

test('one long frame takes MAX_STEPS steps, no more', () => {
  const l = level(60, 40);
  const b = { ...press(start(l), l) };
  const after = step(b, l, 1).body;
  assert.ok(Math.abs(b.x - after.x - WALK * STEP * MAX_STEPS) < 1e-9, `moved ${b.x - after.x}`);
});

test('over 500 levels, a body pressed once never leaves the banner except down a pit', () => {
  for (let i = 0; i < 500; i++) {
    const l = makeLevel(1200, seededRng(`b${i}`));
    let b = press(start(l), l);
    for (let t = 0; t < 60; t += 1 / 30) {
      b = step(b, l, 1 / 30).body;
      if (b.mode === 'gone') continue;
      assert.ok(b.x >= -1e-9 && b.x + BODY_W <= l.cols + 1e-9, `seed b${i}: x ${b.x}`);
      assert.ok(b.y > -2, `seed b${i}: y ${b.y}`);
    }
  }
});
