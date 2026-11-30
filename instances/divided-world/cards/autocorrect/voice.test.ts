/**
 * The voice (docs/plans/2026-11-30-autocorrect-sounds-plan.md, Task 3): which start a peek plays, and each loop's gain from how
 * far tape moved, with no DOM and no mixer.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Travel } from './hands.ts';
import { Voice, LOOP_IN_MS } from './voice.ts';

const S = { pace: 90, peekSettle: 120 };
const still: Travel = { lift: 0, lay: 0, peel: 0, unroll: 0, starts: 0, corner: 0 };
const move = (p: Partial<Travel>): Travel => ({ ...still, ...p });

test('a fast drag plays a fast take, and the next fast peek plays the other', () => {
  const v = new Voice(S);
  assert.deepEqual(v.step(move({ lift: 30, starts: 1 }), 50).once, ['peek-start', 'peek-fast-1']);
  for (let i = 0; i < 40; i++) v.step(still, 16);
  assert.deepEqual(v.step(move({ lift: 30, starts: 1 }), 50).once, ['peek-start', 'peek-fast-2']);
});

test('a slow drag plays the pick-up once, and the peek loop\'s lead-in begins when the window closes, at 80 ms', () => {
  const v = new Voice(S);
  const once: string[] = [];
  const gains: number[] = [];
  for (let i = 1; i <= 12; i++) {
    const r = v.step(move({ lift: 5, starts: i === 1 ? 1 : 0 }), 16);
    once.push(...r.once);
    gains.push(r.gains.peek);
  }
  assert.deepEqual(once, ['peek-start']);
  assert.equal(gains[4], 0, 'gain on the closing frame (80 ms)');
  assert.ok(gains[5]! > 0, `gain after the close ${gains[5]}`);
  assert.ok(gains[11]! > gains[5]!, 'still rising');
});

test('a peek that stops before 24 px still closes its window at 80 ms, on the frame that brings it to 80, and plays the pick-up once, at its start', () => {
  const v = new Voice(S);
  const once: string[] = [];
  const gains: number[] = [];
  const frame = (t: Travel): void => {
    const r = v.step(t, 16);
    once.push(...r.once);
    gains.push(r.gains.peek);
  };
  frame(move({ lift: 10, starts: 1 }));
  for (let i = 0; i < 4; i++) frame(move({ lift: 0.1 }));
  frame(move({ lift: 3 }));
  assert.deepEqual(once, ['peek-start']);
  assert.equal(gains[4], 0, 'gain on the closing frame (80 ms)');
  assert.ok(gains[5]! > 0, `lead-in rising after the close ${gains[5]}`);
});

test('a start while a window is open is ignored', () => {
  const v = new Voice(S);
  const once: string[] = [...v.step(move({ lift: 2, starts: 1 }), 16).once, ...v.step(move({ lift: 2, starts: 1 }), 16).once];
  let g = 0;
  for (let i = 0; i < 10; i++) { const r = v.step(move({ lift: 2 }), 16); once.push(...r.once); if (i === 2) g = r.gains.peek; }
  assert.deepEqual(once, ['peek-start'], 'one start, one start sound');
  assert.equal(g, 0, 'the second start did not restart the window: it closed at 80 ms from the first');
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
  assert.deepEqual(new Voice(S).step(move({ lift: 30, starts: 1 }), 0).once, ['peek-start', 'peek-fast-1']);
});

test('a pace or peekSettle of 0 gives target 0 and no NaN gain', () => {
  const v = new Voice({ pace: 0, peekSettle: 0 });
  let r!: ReturnType<Voice['step']>;
  for (let i = 0; i < 20; i++) r = v.step(move({ peel: 5, unroll: 5, lay: 5 }), 16);
  assert.deepEqual(r.gains, { peek: 0, settle: 0, peel: 0, unroll: 0, corner: 0 });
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
  assert.deepEqual(r.gains, { peek: 0, settle: 0, peel: 0, unroll: 0, corner: 0 });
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

test('a press held still, then a flick: the still time before the move is not the move\'s, so the flick plays a fast take', () => {
  const v = new Voice(S);
  /* The press's own frame: the peek begins with no lift. Then the hand rests, and the first move after the rest is a frame of 100 ms (the Effect's clamp). */
  assert.deepEqual(v.step(move({ starts: 1 }), 0).once, ['peek-start'], 'the pick-up plays on the press, before any lift');
  assert.deepEqual(v.step(move({ lift: 26 }), 100).once, ['peek-fast-1']);
});

test('a slow peek that speeds up plays a fast take, once, until it slows again; the next speed-up plays the other take', () => {
  const v = new Voice(S);
  const once: string[] = [];
  const frames = (n: number, lift: number): void => { for (let i = 0; i < n; i++) once.push(...v.step(move({ lift }), 16).once); };
  once.push(...v.step(move({ lift: 2, starts: 1 }), 16).once);
  frames(15, 2);
  assert.deepEqual(once, ['peek-start']);
  frames(10, 10);
  assert.deepEqual(once, ['peek-start', 'peek-fast-1'], 'a fast take on the speed-up, and only one while it stays fast');
  frames(10, 1);
  frames(10, 10);
  assert.deepEqual(once, ['peek-start', 'peek-fast-1', 'peek-fast-2']);
});

test('a fast start plays the pick-up and a fast take, and no second take while it stays fast', () => {
  const v = new Voice(S);
  const once: string[] = [...v.step(move({ lift: 30, starts: 1 }), 50).once];
  for (let i = 0; i < 20; i++) once.push(...v.step(move({ lift: 10 }), 16).once);
  assert.deepEqual(once, ['peek-start', 'peek-fast-1']);
});

test('one quick twitch of a few px mid-peek is not a speed-up', () => {
  const v = new Voice(S);
  const once: string[] = [];
  for (let i = 0; i < 16; i++) once.push(...v.step(move({ lift: 1, starts: i === 0 ? 1 : 0 }), 16).once);
  once.push(...v.step(move({ lift: 6 }), 8).once);
  for (let i = 0; i < 4; i++) once.push(...v.step(move({ lift: 1 }), 16).once);
  assert.deepEqual(once, ['peek-start']);
});

test('the corner loop sounds while a pick\'s corner lifts, alone, and falls once it stops', () => {
  const v = new Voice(S);
  let r!: ReturnType<Voice['step']>;
  for (let i = 0; i < 20; i++) r = v.step(move({ corner: 16 }), 16);
  assert.ok(r.gains.corner > 0.9, `${r.gains.corner}`);
  assert.deepEqual([r.gains.peek, r.gains.settle, r.gains.peel, r.gains.unroll], [0, 0, 0, 0]);
  assert.deepEqual(r.once, []);
  for (let i = 0; i < 100; i++) r = v.step(still, 16);
  assert.equal(r.gains.corner, 0);
});
