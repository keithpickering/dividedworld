/** The keygen's model beyond the acceptance table: other line counts, and a clock that runs backward. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { STEP_MS, keygenAt } from './model.ts';

test('a single line is done at once', () => {
  assert.deepEqual(keygenAt(500, 500, 1), { shown: 1, progress: 1, done: true });
});

test('three lines: progress is thirds, and each step lasts STEP_MS', () => {
  assert.equal(keygenAt(0, 0, 3).progress, 1 / 3);
  assert.equal(keygenAt(0, STEP_MS - 1, 3).shown, 1);
  assert.equal(keygenAt(0, STEP_MS, 3).shown, 2);
  assert.deepEqual(keygenAt(0, 2 * STEP_MS, 3), { shown: 3, progress: 1, done: true });
});

test('a now before the start still shows the first line, never fewer', () => {
  assert.equal(keygenAt(1000, 900, 4).shown, 1);
});
