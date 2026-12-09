/**
 * The size classes the haze is baked at (#1510; the owner's answer of 2026-12-09: "Bake at build time"). The clouds keep a fixed size in CSS
 * pixels (haze.ts: `scale` is cycles for each 1000px), so a bigger window shows more cloud and a bake stretched over it magnifies the clouds.
 * The runtime that drew the haze for the window's own size accepted a stretch of 15% across and 25% down before it drew again, so the classes
 * stand about 35% apart across (each reaches 15% either side of its width): 600px to 3680px in seven, and the phones' below 600px in three.
 * The heights are what a window of that width has, a browser's window being shorter than its screen (a 1920 by 1080 screen shows about 1000): a tablet held
 * upright is taller than a laptop of the same width, so the two narrowest wide classes are taller than they are wide, and a window a class is not made for is
 * shown that class, stretched (field.ts, `pickMaskClass`).
 *
 * A class is a viewport: its layers are drawn for the width and the height here, each layer its own drift travel wider (`hazeLayerSize`), at each of the
 * `HAZE_DENSITIES` (the pixel ratio `rasterSize` is given: 1 for a screen of one pixel to a CSS pixel, 2 for the denser ones, at the highest the cap allows). A
 * screen is shown the density nearest its own, so a screen of ratio 1 does not fetch the pixels only a ratio of 2 shows; where the pixel cap makes the two the
 * same raster (the large classes), one file serves both. The wide classes hold the field's `layers` and the narrow the field's `narrow`.
 *
 * The file imports only a type, so the bake and its guard can hash it with the shader (tools/mask-assets.mjs): a class moved, added or taken
 * away changes the images, and tools/check-haze-assets.mjs refuses the baked ones until they are made again.
 */
import type { FieldLayer } from '../types.ts';

/** A class: the viewport, in CSS pixels, its layers are drawn for. */
export interface HazeClass { readonly width: number; readonly height: number }

/** The pixel ratios each class is baked at. */
export const HAZE_DENSITIES: readonly number[] = [1, 2];

/** The wide field's classes (600px and over), narrowest first, and the narrow field's (under 600px). */
export const HAZE_CLASSES: { readonly wide: readonly HazeClass[]; readonly narrow: readonly HazeClass[] } = {
  wide: [
    { width: 700, height: 1000 },
    { width: 940, height: 800 },
    { width: 1280, height: 720 },
    { width: 1440, height: 900 },
    { width: 1920, height: 1000 },
    { width: 2560, height: 1300 },
    { width: 3200, height: 1600 },
  ],
  narrow: [
    { width: 360, height: 800 },
    { width: 480, height: 900 },
    { width: 590, height: 900 },
  ],
};

/** The size, in CSS pixels, one layer is drawn for in `cls`: the viewport, and the layer's drift travel more across, so sliding it by the travel never bares its edge. */
export const hazeLayerSize = (layer: Pick<FieldLayer, 'drift'>, cls: HazeClass): HazeClass => ({ width: cls.width + layer.drift.travel, height: cls.height });
