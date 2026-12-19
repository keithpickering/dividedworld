/**
 * Acceptance tests for the flock arriving one window at a time (Task 5): `ARRIVAL_GAP` and `arrivalTimes(n, r)`.
 * Boundary: instances/divided-world/ui/adflock/arrival.ts.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ARRIVAL_GAP, arrivalTimes } from './arrival.ts';

test('ARRIVAL_GAP is 340 to 600 ms', () => {
  assert.deepEqual(ARRIVAL_GAP, { min: 340, max: 600 });
});

test('no windows is no times and draws nothing; one window arrives at 0 and draws nothing', () => {
  let draws = 0;
  const r = () => { draws++; return 0.5; };
  assert.deepEqual(arrivalTimes(0, r), []);
  assert.deepEqual(arrivalTimes(1, r), [0]);
  assert.equal(draws, 0);
});

test('four windows with r at 0, 0.5, 1: 0, 340, 810, 1410, and r drawn three times', () => {
  const draws = [0, 0.5, 1];
  let k = 0;
  const times = arrivalTimes(4, () => draws[k++]!);
  assert.deepEqual(times, [0, 340, 810, 1410]);
  assert.equal(k, 3);
});

test('for 2 to 16 windows and any r in [0, 1): the first is 0, every gap is 340 to 600, so no more than three land in any one second', () => {
  const rs: Array<(i: number) => number> = [() => 0, () => 0.999999, () => 0.5, (i) => (i * 0.37) % 1, (i) => (i % 2 ? 0 : 0.999999)];
  for (let n = 2; n <= 16; n++) {
    for (const f of rs) {
      let i = 0;
      const t = arrivalTimes(n, () => f(i++));
      assert.equal(t.length, n);
      assert.equal(t[0], 0);
      for (let k = 1; k < n; k++) {
        const gap = t[k]! - t[k - 1]!;
        assert.ok(gap >= 340 && gap <= 600, `n ${n} gap ${gap}`);
      }
      for (let k = 3; k < n; k++) assert.ok(t[k]! - t[k - 3]! >= 1020, `n ${n}: four within a second at ${k}`);
    }
  }
});
