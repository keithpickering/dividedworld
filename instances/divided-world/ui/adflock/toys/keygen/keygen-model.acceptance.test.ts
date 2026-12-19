/**
 * Acceptance tests for the keygen (Task 8): `keygenAt(startedAt, now, lines)` and `STEP_MS`.
 * Boundary: instances/divided-world/ui/adflock/toys/keygen/model.ts.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { STEP_MS, keygenAt } from './model.ts';

test('STEP_MS is 700', () => {
  assert.equal(STEP_MS, 700);
});

test('with 4 lines: nothing started shows nothing', () => {
  assert.deepEqual(keygenAt(null, 0, 4), { shown: 0, progress: 0, done: false });
  assert.deepEqual(keygenAt(null, 99999, 4), { shown: 0, progress: 0, done: false });
});

test('with 4 lines: a line more every 700 ms from the start, done at the fourth', () => {
  const rows: Array<[number, { shown: number; progress: number; done: boolean }]> = [
    [1000, { shown: 1, progress: 0.25, done: false }],
    [1699, { shown: 1, progress: 0.25, done: false }],
    [1700, { shown: 2, progress: 0.5, done: false }],
    [3100, { shown: 4, progress: 1, done: true }],
    [99999, { shown: 4, progress: 1, done: true }],
  ];
  for (const [now, want] of rows) assert.deepEqual(keygenAt(1000, now, 4), want, `now ${now}`);
});

test('with no lines: all shown, done, for any start', () => {
  assert.deepEqual(keygenAt(null, 0, 0), { shown: 0, progress: 1, done: true });
  assert.deepEqual(keygenAt(1000, 1000, 0), { shown: 0, progress: 1, done: true });
  assert.deepEqual(keygenAt(1000, 99999, 0), { shown: 0, progress: 1, done: true });
});
