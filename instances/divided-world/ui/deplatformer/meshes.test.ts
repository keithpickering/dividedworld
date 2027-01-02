/** Where a piece of the post lies on a platform, the builder's tests (docs/plans/2027-01-01-deplatformer-plan.md, Task 7). */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { faceFit, sliceFit } from './meshes.ts';

const piece = (h: number, w = 190) => ({ x: 20, y: 30, w, h, said: 'words' });
const near = (got: number, want: number) => assert.ok(Math.abs(got - want) < 1e-9, `${got} is not ${want}`);

test('a piece cut short where the row ends is taken at its own height, and not stretched', () => {
  const fit = faceFit(piece(40), 3.4, 2.7, 'top')!;
  assert.deepEqual(fit.region, { x: 20, y: 30, w: 190, h: 40 });
  near(fit.w, 3.4);
  near(fit.h, (3.4 / 190) * 40);
});

test('a face keeps the shape of the part of the piece it shows', () => {
  for (const [w, h, how] of [[3.4, 2.7, 'top'], [4.6, 1.9, 'top'], [5.2, 1.33, 'top'], [3.4, 0.7, 'flat']] as const) {
    const fit = faceFit(piece(144), w, h, how)!;
    near(fit.w / fit.h, fit.region.w / fit.region.h);
    assert.ok(fit.w <= w + 1e-9 && fit.h <= h + 1e-9);
    assert.ok(fit.region.h <= 144 + 1e-9);
  }
});

test('a piece with no layout leaves the platform plain', () => {
  assert.equal(faceFit(piece(0, 0), 3, 2, 'top'), null);
  assert.equal(faceFit(undefined, 3, 2, 'top'), null);
});

test('a bridge is cut over its blocks, and a block past the words has none', () => {
  const fit = faceFit(piece(144), 5.4, 2.3, 'top')!;
  const middle = sliceFit(fit, -0.54, 0.54)!;
  near(middle.region.w, (1.08 / fit.w) * 190);
  near(middle.region.x + middle.region.w / 2, 20 + 95);
  assert.equal(sliceFit(fit, fit.w / 2 + 0.1, fit.w / 2 + 1), null);
});
