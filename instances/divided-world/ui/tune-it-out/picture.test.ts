/**
 * The cover crop (docs/plans/2026-11-29-tune-it-out-channel-roll-plan.md, Task 1): the part of a video the copy of a rolling channel takes, as `object-fit: cover` shows it. Pure, no DOM.
 * Each test names the defect it is for.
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
test('a tall source in a wide box is cropped top and bottom (not squashed), and a crop that does not divide evenly is not rounded', () => {
  const r = coverCrop(360, 640, 300, 100);
  assert.equal(r.x, 0);
  assert.equal(r.w, 360);
  assert.ok(Math.abs(r.h - 120) < 1e-9 && Math.abs(r.y - 260) < 1e-9, JSON.stringify(r));
  const odd = coverCrop(1000, 563, 100, 100);
  assert.ok(Math.abs(odd.x - 218.5) < 1e-9 && odd.w === 563 && odd.h === 563, JSON.stringify(odd));
});
test('a source of the box\'s own shape is whole', () => {
  assert.deepEqual(coverCrop(640, 360, 320, 180), { x: 0, y: 0, w: 640, h: 360 });
});
test('a side that is 0, negative or not a number gives no crop to draw, never a division by zero or a NaN in drawImage', () => {
  const none = { x: 0, y: 0, w: 0, h: 0 };
  for (const [sw, sh, dw, dh] of [[0, 0, 320, 180], [640, 0, 320, 180], [640, 360, 0, 180], [640, 360, 320, 0], [-5, 360, 320, 180], [Number.NaN, 360, 320, 180], [640, 360, Number.POSITIVE_INFINITY, 180]] as const) {
    assert.deepEqual(coverCrop(sw, sh, dw, dh), none, JSON.stringify([sw, sh, dw, dh]));
  }
});
