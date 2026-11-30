/**
 * The voice (docs/plans/2026-11-30-autocorrect-sounds-plan.md, Task 3): which start a peek plays, and each loop's gain from how
 * far tape moved, with no DOM and no mixer.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Travel } from './hands.ts';
import { Voice, DECIDE_MS, LOOP_IN_MS } from './voice.ts';

const S = { pace: 90, peekSettle: 120 };
const still: Travel = { lift: 0, lay: 0, peel: 0, unroll: 0, starts: 0 };
const move = (p: Partial<Travel>): Travel => ({ ...still, ...p });

test('a fast drag plays a fast take, and the next fast peek plays the other', () => {
  const v = new Voice(S);
  assert.deepEqual(v.step(move({ lift: 30, starts: 1 }), 50).once, ['peek-fast-1']);
  for (let i = 0; i < 40; i++) v.step(still, 16);
  assert.deepEqual(v.step(move({ lift: 30, starts: 1 }), 50).once, ['peek-fast-2']);
});

test('a slow drag plays the slow start once, at 80 ms', () => {
  const v = new Voice(S);
  const plays: { at: number; once: readonly string[] }[] = [];
  for (let i = 1; i <= 12; i++) {
    const r = v.step(move({ lift: 5, starts: i === 1 ? 1 : 0 }), 16);
    if (r.once.length) plays.push({ at: i * 16, once: r.once });
  }
  assert.deepEqual(plays, [{ at: 80, once: ['peek-slow-start'] }]);
});

test('a peek that stops before 24 px still decides at 80 ms, on the frame that brings the window to 80', () => {
  const v = new Voice(S);
  const plays: { at: number; once: readonly string[] }[] = [];
  let at = 0;
  const frame = (t: Travel): void => {
    at += 16;
    const r = v.step(t, 16);
    if (r.once.length) plays.push({ at, once: r.once });
  };
  frame(move({ lift: 10, starts: 1 }));
  for (let i = 0; i < 8; i++) frame(still);
  assert.deepEqual(plays, [{ at: 80, once: ['peek-slow-start'] }]);
});

test('a start while a window is open is ignored', () => {
  const v = new Voice(S);
  v.step(move({ lift: 2, starts: 1 }), 16);
  v.step(move({ lift: 2, starts: 1 }), 16);
  let n = 0;
  for (let i = 0; i < 10; i++) n += v.step(still, 16).once.length;
  assert.equal(n, 1);
});

test('the peek loop is exactly 0 when the window closes, and rises through the lead-in', () => {
  const v = new Voice(S);
  const at = v.step(move({ lift: 30, starts: 1 }), 50);
  assert.equal(at.gains.peek, 0);
  let g = 0;
  let mid = 0;
  const frames = Math.ceil(LOOP_IN_MS / 16);
  for (let i = 0; i < frames + 20; i++) {
    g = v.step(move({ lift: 8 }), 16).gains.peek;
    if (i === Math.floor(frames / 2)) mid = g;
  }
  assert.ok(mid > 0, `mid ${mid}`);
  assert.ok(mid < g, `part-way ${mid} should be below after ${g}`);
  assert.ok(g > 0.4, `peek gain ${g}`);
});

test('a start whose window closes on a 0 ms frame with px above 0 plays a fast take', () => {
  assert.deepEqual(new Voice(S).step(move({ lift: 30, starts: 1 }), 0).once, ['peek-fast-1']);
});

test('a pace or peekSettle of 0 gives target 0 and no NaN gain', () => {
  const v = new Voice({ pace: 0, peekSettle: 0 });
  let r!: ReturnType<Voice['step']>;
  for (let i = 0; i < 20; i++) r = v.step(move({ peel: 5, unroll: 5, lay: 5 }), 16);
  assert.deepEqual(r.gains, { peek: 0, settle: 0, peel: 0, unroll: 0 });
});

test('with no start ever, a peek lift drives the peek loop up', () => {
  const v = new Voice(S);
  let g = 0;
  for (let i = 0; i < 10; i++) g = v.step(move({ lift: 8 }), 16).gains.peek;
  assert.ok(g > 0.2, `peek gain ${g}`);
});

test('a steady peel at pace approaches 1, and at half pace approaches 0.5', () => {
  const a = new Voice(S);
  const b = new Voice(S);
  let ga = 0;
  let gb = 0;
  for (let i = 0; i < 60; i++) {
    ga = a.step(move({ peel: 90 * 0.016 }), 16).gains.peel;
    gb = b.step(move({ peel: 45 * 0.016 }), 16).gains.peel;
  }
  assert.ok(ga > 0.97, `${ga}`);
  assert.ok(Math.abs(gb - 0.5) < 0.02, `${gb}`);
});

test('frames with no travel bring every gain to 0', () => {
  const v = new Voice(S);
  for (let i = 0; i < 60; i++) v.step(move({ peel: 2, unroll: 2, lay: 2 }), 16);
  let r!: ReturnType<Voice['step']>;
  for (let i = 0; i < 100; i++) r = v.step(still, 16);
  assert.deepEqual(r.gains, { peek: 0, settle: 0, peel: 0, unroll: 0 });
});

test('the release is slower than the attack', () => {
  const up = new Voice(S).step(move({ peel: 90 * 0.04 }), 40).gains.peel;
  const v = new Voice(S);
  let g = 0;
  for (let i = 0; i < 100; i++) g = v.step(move({ peel: 90 * 0.04 }), 40).gains.peel;
  const fall = g - v.step(still, 40).gains.peel;
  assert.ok(up > fall, `rise ${up} fall ${fall}`);
});

test('lay drives settle alone, and unroll drives unroll alone', () => {
  const v = new Voice(S);
  let r!: ReturnType<Voice['step']>;
  for (let i = 0; i < 20; i++) r = v.step(move({ lay: 1 }), 16);
  assert.ok(r.gains.settle > 0);
  assert.deepEqual([r.gains.peek, r.gains.peel, r.gains.unroll], [0, 0, 0]);
  const u = new Voice(S);
  for (let i = 0; i < 20; i++) r = u.step(move({ unroll: 1 }), 16);
  assert.ok(r.gains.unroll > 0);
  assert.deepEqual([r.gains.peek, r.gains.peel, r.gains.settle], [0, 0, 0]);
});

test('a frame of 0 ms leaves the gains as they were', () => {
  const v = new Voice(S);
  const before = v.step(move({ peel: 1.4 }), 16).gains;
  assert.deepEqual(v.step(move({ peel: 50 }), 0).gains, before);
});
