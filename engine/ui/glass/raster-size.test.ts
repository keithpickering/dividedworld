/**
 * The pixels a baked haze layer holds (raster-size.ts): the size in CSS pixels times the ratio, capped at 2, and never past the pixel budget.
 */
import assert from 'node:assert/strict';
import { describe, test as it } from 'node:test';
import { MAX_DPR, MAX_PIXELS, rasterSize } from './raster-size.ts';

describe('the raster\'s size', () => {
  it('is the size in CSS pixels times the ratio capped at 2, and never past the pixel budget of 2 million', () => {
    assert.deepEqual(rasterSize({ width: 1440, height: 900 }, 1), { width: 1440, height: 900, scale: 1 });
    assert.deepEqual(rasterSize({ width: 390, height: 844 }, 3), { width: 780, height: 1688, scale: 2 });
    const capped = rasterSize({ width: 1440, height: 900 }, 3);
    assert.ok(capped.width * capped.height <= MAX_PIXELS);
    assert.ok(capped.scale > 1 && capped.scale < 2);
    const huge = rasterSize({ width: 3840, height: 2160 }, 2);
    assert.ok(huge.width * huge.height <= MAX_PIXELS);
    assert.ok(huge.scale > 0);
    assert.equal(MAX_DPR, 2);
  });
});
