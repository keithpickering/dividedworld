/**
 * Present For You's lid (docs/plans/2026-12-05-present-renders-design.md, section 3, step 3): the same machine as the can's lid (steel-chair/lid.ts) with another rule. The lid is thrown
 * within LID_SPREAD_DEG of straight up, fast enough that its peak is GONE_PX above the content area's top from wherever it starts in the box, so it always leaves through the top.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GRAVITY, rng } from '../steel-chair/body.ts';
import { seedOfIds } from '../steel-chair/seed.ts';
import { GONE_PX, LID_FRAMES, LID_SECONDS, LID_SPREAD_DEG, LID_TURNS_MAX, LID_TURNS_MIN, presentLidArcOf, presentLidAt } from './lid.ts';

const BOXES = [{ width: 640, height: 330 }, { width: 340, height: 520 }, { width: 980, height: 240 }, { width: 300, height: 1600 }];
const SEEDS = 300;
function arcs() {
  return BOXES.flatMap((box) => Array.from({ length: SEEDS }, (_, seed) => {
    const rand = rng(seed + 1);
    const start = { x: box.width * rand(), y: box.height * rand() };
    return { box, start, seed, arc: presentLidArcOf(rand, start, box) };
  }));
}

test("the constants are the plan's", () => {
  assert.equal(LID_SPREAD_DEG, 12); assert.equal(GONE_PX, 80); assert.equal(LID_SECONDS, 1.2); assert.equal(LID_TURNS_MIN, 1.5); assert.equal(LID_TURNS_MAX, 3); assert.equal(LID_FRAMES, 12);
});

test('the launch is within LID_SPREAD_DEG of straight up, and both sides are drawn', () => {
  const sides = new Set<number>();
  for (const { arc, seed } of arcs()) {
    assert.ok(arc.vy < 0, `seed ${seed}: goes up`);
    const off = Math.abs(Math.atan(arc.vx / -arc.vy)) * 180 / Math.PI;
    assert.ok(off <= LID_SPREAD_DEG + 1e-9, `seed ${seed}: ${off} deg off`);
    sides.add(Math.sign(arc.vx));
  }
  assert.deepEqual([...sides].sort(), [-1, 1]);
});

test("the peak is at least GONE_PX above the content area's top, from any start in the box, and the lid is out (through the top, or a side on a tall narrow post) before it fades", () => {
  for (const { arc, start, box, seed } of arcs()) {
    const rise = (arc.vy * arc.vy) / (2 * GRAVITY);
    assert.ok(rise >= start.y + GONE_PX, `seed ${seed}: rises ${rise} from ${start.y}`);
    let t = 0, done = -1;
    while (t <= LID_SECONDS * 0.8) { if (presentLidAt(arc, t).done) { done = t; break; } t += 1 / 240; }
    assert.ok(done >= 0, `seed ${seed} (box ${box.height} tall): not done by 80% of the time`);
    const at = presentLidAt(arc, done).position;
    assert.ok(at.y <= -GONE_PX + 1e-6 || at.x <= -GONE_PX + 1e-6 || at.x >= box.width + GONE_PX - 1e-6, `seed ${seed}: done but not past the top or a side`);
  }
});

test('the spin is 1.5 to 3 turns a second, either way, drawn from rand', () => {
  const signs = new Set<number>();
  let low = Infinity, high = 0;
  for (const { arc, seed } of arcs()) {
    const turns = Math.abs(arc.turns);
    assert.ok(turns >= LID_TURNS_MIN && turns <= LID_TURNS_MAX, `seed ${seed}: ${turns}`);
    signs.add(Math.sign(arc.turns)); low = Math.min(low, turns); high = Math.max(high, turns);
  }
  assert.deepEqual([...signs].sort(), [-1, 1]);
  assert.ok(low < 1.7 && high > 2.8, `spread ${low}..${high}`);
});

test("the same rand gives the same arc, and a different play's a different arc", () => {
  const box = { width: 600, height: 300 }, from = { x: 200, y: 100 };
  const of = (id: string) => presentLidArcOf(rng(seedOfIds([id, 'present-lid'])), from, box);
  assert.deepEqual(of('box-1'), of('box-1'));
  assert.notDeepEqual(of('box-1'), of('box-2'));
});

test("presentLidAt starts at the start, opaque, on the first frame, and moves under the body's GRAVITY", () => {
  const arc = presentLidArcOf(rng(7), { x: 100, y: 120 }, { width: 400, height: 300 });
  const s0 = presentLidAt(arc, 0);
  assert.deepEqual(s0.position, { x: 100, y: 120 }); assert.equal(s0.opacity, 1); assert.equal(s0.frame, 0); assert.equal(s0.done, false);
  const t = 0.1, s = presentLidAt(arc, t);
  assert.ok(Math.abs(s.position.y - (120 + arc.vy * t + 0.5 * GRAVITY * t * t)) < 1e-9);
  assert.ok(Math.abs(s.position.x - (100 + arc.vx * t)) < 1e-9);
});

test('presentLidAt: the frame follows the spin phase (reversed for a negative spin) and stays in range', () => {
  const arc = presentLidArcOf(rng(7), { x: 100, y: 120 }, { width: 400, height: 300 });
  for (let t = 0; t < LID_SECONDS; t += 0.013) { const f = presentLidAt(arc, t).frame; assert.ok(Number.isInteger(f) && f >= 0 && f < LID_FRAMES, `t ${t}: ${f}`); }
  const turn = 1 / Math.abs(arc.turns), quarter = presentLidAt(arc, turn / 4 + 1e-6).frame;
  assert.equal(quarter, arc.turns > 0 ? LID_FRAMES / 4 : LID_FRAMES - LID_FRAMES / 4);
  assert.equal(presentLidAt(arc, turn + 1e-6).frame, 0);
});

test('presentLidAt is done once GONE_PX past the top or a side, or at LID_SECONDS, fading over the last fifth', () => {
  const box = { width: 400, height: 300 };
  const base = presentLidArcOf(rng(3), { x: 200, y: 150 }, box);
  const still = { ...base, vx: 0, vy: 0 };
  assert.equal(presentLidAt(still, LID_SECONDS - 0.001).done, false);
  assert.equal(presentLidAt(still, LID_SECONDS).done, true);
  assert.equal(presentLidAt({ ...still, vy: -3000 }, 0.1).done, true, 'past the top');
  assert.equal(presentLidAt({ ...still, vx: 2000 }, 0.11).done, false, 'x = 420: 20 past the side');
  assert.equal(presentLidAt({ ...still, vx: 2000 }, 0.2).done, true, 'x = 600: 200 past the side');
  assert.equal(presentLidAt(still, LID_SECONDS * 0.8).opacity, 1);
  assert.ok(Math.abs(presentLidAt(still, LID_SECONDS * 0.9).opacity - 0.5) < 1e-9);
  assert.equal(presentLidAt(still, LID_SECONDS).opacity, 0);
});
