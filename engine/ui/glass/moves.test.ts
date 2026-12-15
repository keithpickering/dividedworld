import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CLEAR, MOVE_NAMES, move, play } from './moves.ts';
import { DEFAULT_FEELS } from './motion-tokens.ts';

test('every name has a move with keyframes and the duration given', () => {
  assert.equal(MOVE_NAMES.length, 13);
  for (const name of MOVE_NAMES) {
    const m = move(name, 321, 'smooth');
    assert.ok(m.keyframes.length >= 2, name);
    assert.equal(m.options.duration, 321, name);
    assert.equal(m.options.fill, 'both', name);
  }
});

test('a move that clips ends on the value that clears it, and one that filters ends on none', () => {
  let clipping = 0;
  for (const name of MOVE_NAMES) {
    const last = move(name, 100, 'snappy').keyframes.at(-1)!;
    if (last.clipPath !== undefined) { clipping++; assert.equal(last.clipPath, CLEAR, name); }
    if (last.filter !== undefined) assert.equal(last.filter, 'none', name);
  }
  assert.ok(clipping >= 2);
  for (const name of ['open', 'wipe'] as const) assert.equal(move(name, 100).keyframes.at(-1)!.clipPath, CLEAR);
});

test('each feel gives its own easing', () => {
  for (const feel of ['smooth', 'snappy'] as const) {
    for (const name of MOVE_NAMES) assert.equal(move(name, 100, feel).options.easing, DEFAULT_FEELS[feel].ease, `${feel} ${name}`);
  }
});

test('play delays the animation and cancels it when it finishes', async () => {
  let cancelled = 0;
  let resolve!: () => void;
  const finished = new Promise<void>((r) => { resolve = r; });
  let seen: { keyframes: unknown; options: { delay?: number; duration?: number } } | null = null;
  const el = { animate: (keyframes: unknown, options: { delay?: number; duration?: number }) => { seen = { keyframes, options }; return { finished, cancel: () => { cancelled++; } }; } };
  play(el as unknown as Element, 'wipe', 400, 250);
  assert.equal(seen!.options.delay, 250);
  assert.equal(seen!.options.duration, 400);
  await Promise.resolve();
  assert.equal(cancelled, 0, 'not cancelled before it finishes');
  resolve();
  await finished; await Promise.resolve();
  assert.equal(cancelled, 1);
});

test('play does not cancel a move that is cancelled itself', async () => {
  let cancelled = 0;
  const el = { animate: () => ({ finished: Promise.reject(new Error('aborted')), cancel: () => { cancelled++; } }) };
  play(el as unknown as Element, 'fade', 100);
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(cancelled, 0);
});
