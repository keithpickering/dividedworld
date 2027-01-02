/** How densely Deplatformer is drawn, the builder's tests (docs/plans/2027-01-01-deplatformer-plan.md, Task 7). */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { densityOf, type Density } from './density.ts';

const run = (d: Density, seconds: number, frame: number) => {
  for (let t = 0; t < seconds; t += frame) d.note(frame);
};

test('the device\'s own, at most 2', () => {
  assert.equal(densityOf(3).ratio, 2);
  assert.equal(densityOf(1).ratio, 1);
});

test('it falls where the last second ran long, and not under its least', () => {
  const d = densityOf(2);
  run(d, 1.1, 1 / 20);
  assert.equal(d.ratio, 1.75);
  run(d, 20, 1 / 20);
  assert.equal(d.ratio, 0.75);
});

test('it comes back after a while of smooth frames, and waits longer each time coming back was wrong', () => {
  const d = densityOf(2);
  run(d, 1.1, 1 / 20);
  run(d, 2.5, 1 / 60);
  assert.equal(d.ratio, 1.75, 'not at once');
  run(d, 3, 1 / 60);
  assert.equal(d.ratio, 2);
  run(d, 1.1, 1 / 20);
  run(d, 5.5, 1 / 60);
  assert.equal(d.ratio, 1.75, 'the wait is doubled after it had to come down again');
  run(d, 4, 1 / 60);
  assert.equal(d.ratio, 2);
});
