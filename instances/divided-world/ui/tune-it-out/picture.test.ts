/**
 * The cover crop (docs/plans/2026-11-29-tune-it-out-channel-roll-plan.md, Task 1): the part of a video the copy of a rolling channel takes, as `object-fit: cover` shows it. Pure, no DOM.
 *
 *   node --experimental-strip-types --no-warnings=ExperimentalWarning --test instances/divided-world/ui/tune-it-out/picture.test.ts
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { coverCrop } from './picture.ts';

test('a wide source in a box wider still is cropped top and bottom, equally', () => {
  assert.deepEqual(coverCrop(1600, 900, 200, 100), { x: 0, y: 50, w: 1600, h: 800 });
});
test('a wide source in a square box is cropped at the sides, equally', () => {
  assert.deepEqual(coverCrop(1600, 900, 100, 100), { x: 350, y: 0, w: 900, h: 900 });
});
test('a source of the box\'s own shape is whole', () => {
  assert.deepEqual(coverCrop(640, 360, 320, 180), { x: 0, y: 0, w: 640, h: 360 });
});
test('a side of 0 gives the whole source, never a division by zero', () => {
  assert.deepEqual(coverCrop(0, 0, 320, 180), { x: 0, y: 0, w: 0, h: 0 });
  assert.deepEqual(coverCrop(640, 360, 0, 180), { x: 0, y: 0, w: 640, h: 360 });
});
