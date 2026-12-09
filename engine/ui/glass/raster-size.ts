/**
 * How many pixels a baked haze layer holds (#1510). The haze is drawn when the site is built (tools/make-haze-assets.mjs), once for each layer of each size class
 * (haze-classes.ts), at the pixels this says; the page never draws it. The file has no import so the bake and its guard can hash it with the shader: a change here changes
 * the pixels, and tools/check-haze-assets.mjs refuses the baked images until they are made again.
 */

/** A size in CSS pixels. */
export interface Size { readonly width: number; readonly height: number }

/** The pixel ratio a layer is drawn at is capped here: the haze has no detail finer than a pixel at 2, so more is bytes for nothing. */
export const MAX_DPR = 2;

/**
 * A layer's pixels, at most. A decoded layer is 4 bytes a pixel and the field holds four, so 2 million pixels each is about 32MB for the
 * four. A sharp layer has detail a blurred cloud did not, so 4 million was looked at again against it (the glass look plan, Task 2): the
 * sharp layer at 1440 by 900 and ratio 2, drawn at 1.24 times (2 million) and at 1.76 times (4 million) and shown at ratio 2, side by side
 * and in crops at full size, is not told apart, its wisps' edges being soft in the shader's own smooth steps. So 2 million is kept, and
 * 4 million (about 64MB for the four) is not paid for.
 */
export const MAX_PIXELS = 2_000_000;

/** The pixels a layer is drawn in for `size` CSS pixels at `dpr`: the ratio capped at 2, and lowered where the pixel budget needs it. */
export function rasterSize(size: Size, dpr: number): { readonly width: number; readonly height: number; readonly scale: number } {
  let scale = Math.min(Math.max(dpr || 1, 0.25), MAX_DPR);
  const area = size.width * size.height;
  if (area * scale * scale > MAX_PIXELS) scale = Math.sqrt(MAX_PIXELS / area);
  return { width: Math.max(1, Math.floor(size.width * scale)), height: Math.max(1, Math.floor(size.height * scale)), scale };
}
