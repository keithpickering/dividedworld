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

/** A screen whose frames cost what is drawn: shorter as the density falls. */
const loaded = (d: Density, seconds: number) => {
  for (let t = 0; t < seconds;) {
    const frame = 0.04 * d.ratio;
    d.note(frame);
    t += frame;
  }
};

test('it falls where frames run long and shorter for it, and not under its least', () => {
  const d = densityOf(2);
  loaded(d, 1.05);
  assert.equal(d.ratio, 1.75);
  loaded(d, 20);
  assert.equal(d.ratio, 0.75);
});

test('a screen held to 30 frames a second is not lowered for nothing: the drop is put back, and it lowers no more', () => {
  const d = densityOf(2);
  run(d, 5.2, 1 / 30);
  assert.equal(d.ratio, 0.75, 'every density is tried');
  run(d, 1.05, 1 / 30);
  assert.equal(d.ratio, 2);
  run(d, 10, 1 / 30);
  assert.equal(d.ratio, 2);
  run(d, 2.1, 1 / 15);
  assert.ok(d.ratio < 2, 'frames twice as long as that are slow for something else, and it lowers again');
});

test('a screen that waits for the next of its 60 is lowered until the frames fit one, though the first drop shows nothing', () => {
  const d = densityOf(2);
  for (let t = 0; t < 20;) {
    const frame = Math.ceil((0.014 * d.ratio * 60) - 1e-9) / 60;
    d.note(frame);
    t += frame;
  }
  assert.ok(d.ratio < 1.25 && d.ratio >= 0.75, String(d.ratio));
});

test('a second between long and smooth starts the count of smooth ones again', () => {
  const d = densityOf(2);
  loaded(d, 1.05);
  run(d, 3.1, 1 / 60);
  for (let i = 0; i < 60; i++) d.note(i % 6 ? 1 / 60 : 1 / 30);
  run(d, 2.4, 1 / 60);
  assert.equal(d.ratio, 1.75);
  run(d, 2.4, 1 / 60);
  assert.equal(d.ratio, 2);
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
