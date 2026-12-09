/**
 * The pixels a baked haze layer holds (raster-size.ts): the size in CSS pixels times the ratio, capped at 2, and never past the pixel budget.
 */
import { describe, expect, it } from 'vitest';
import { MAX_DPR, MAX_PIXELS, rasterSize } from './raster-size.ts';

describe('the raster\'s size', () => {
  it('is the size in CSS pixels times the ratio capped at 2, and never past the pixel budget of 2 million', () => {
    expect(rasterSize({ width: 1440, height: 900 }, 1)).toEqual({ width: 1440, height: 900, scale: 1 });
    expect(rasterSize({ width: 390, height: 844 }, 3)).toEqual({ width: 780, height: 1688, scale: 2 });
    const capped = rasterSize({ width: 1440, height: 900 }, 3);
    expect(capped.width * capped.height).toBeLessThanOrEqual(MAX_PIXELS);
    expect(capped.scale).toBeGreaterThan(1);
    expect(capped.scale).toBeLessThan(2);
    const huge = rasterSize({ width: 3840, height: 2160 }, 2);
    expect(huge.width * huge.height).toBeLessThanOrEqual(MAX_PIXELS);
    expect(huge.scale).toBeGreaterThan(0);
    expect(MAX_DPR).toBe(2);
  });
});
