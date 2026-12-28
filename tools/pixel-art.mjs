/**
 * Pixel art as vector squares (docs/plans/2026-12-20-guide-polaroid-plan.md, Task 1; design section 2.8): `pixelArt` reads a PNG drawn at a
 * whole-number scale back to the grid it was drawn on, and says each color's squares as runs; `pixelArtPlugin` turns an import of
 * `<file>.png?pixel-art` into that module at build time. The PNG is the only source: nothing is written beside it, so there is no second
 * file to drift from it (CLAUDE.md, "Two lists that must agree are one list").
 *
 * The scale is stated in the file's name (`picture@3x.png`; a name with none is 1×), never worked out from the pixels. A blurred or
 * resampled export is uniform at scale 1, so a reader that guessed the scale would take it silently as thousands of one-pixel shapes,
 * which is the fault the refusal below exists for. With the scale stated, a block of the file's pixels that is not one color and one
 * alpha means the export was not drawn at that scale (resampled, blurred, anti-aliased), and the build fails naming the block, so the
 * page never ships a muddied picture. An alpha between 0 and 255 is refused for the same reason: a shape is either there or it is not.
 *
 * Also in the module is `raster`, the grid at 1× as a PNG data URI. The drawing lays it under the vector squares so that the hairline
 * seams between adjacent squares at a fractional size show the neighboring color, not the page behind.
 */
import fs from 'node:fs';
import { PNG } from 'pngjs';

const QUERY = '?pixel-art';

/**
 * A pixel-art PNG as the grid it was drawn on. `png` is the file's bytes; `scale` the whole number of the file's pixels to a grid pixel.
 * @param {Uint8Array} png
 * @param {number} scale
 * @returns {{ width: number, height: number, paths: { fill: string, d: string }[], raster: string }}
 */
export function pixelArt(png, scale) {
  if (!Number.isInteger(scale) || scale < 1) throw new Error(`scale must be a whole number above 0, got ${scale}`);

  let image;
  try {
    image = PNG.sync.read(Buffer.from(png));
  } catch (e) {
    throw new Error(`not a readable PNG: ${e instanceof Error ? e.message : String(e)}`);
  }
  const { width: fileWidth, height: fileHeight, data } = image;
  if (fileWidth % scale !== 0 || fileHeight % scale !== 0) {
    throw new Error(`the PNG is ${fileWidth} × ${fileHeight}, not a multiple of ${scale}`);
  }
  const width = fileWidth / scale;
  const height = fileHeight / scale;

  /** The grid, one RGBA per grid pixel, read from each block's first pixel once the block is shown to be uniform. */
  const grid = Buffer.alloc(width * height * 4);
  for (let gy = 0; gy < height; gy++) {
    for (let gx = 0; gx < width; gx++) {
      const first = ((gy * scale) * fileWidth + gx * scale) * 4;
      const clear = data[first + 3] === 0;
      for (let dy = 0; dy < scale; dy++) {
        for (let dx = 0; dx < scale; dx++) {
          const at = ((gy * scale + dy) * fileWidth + gx * scale + dx) * 4;
          /* A fully transparent block is one clear pixel whatever colors its pixels hold: an editor leaves any under alpha 0. */
          const same = clear
            ? data[at + 3] === 0
            : data[at] === data[first] && data[at + 1] === data[first + 1] && data[at + 2] === data[first + 2] && data[at + 3] === data[first + 3];
          if (!same) throw new Error(`block ${gx},${gy} holds more than one color or alpha at scale ${scale}`);
        }
      }
      const out = (gy * width + gx) * 4;
      const alpha = data[first + 3];
      if (alpha !== 0 && alpha !== 255) throw new Error(`pixel ${gx},${gy} has alpha ${alpha}, which is neither 0 nor 255`);
      if (clear) continue;
      grid[out] = data[first];
      grid[out + 1] = data[first + 1];
      grid[out + 2] = data[first + 2];
      grid[out + 3] = 255;
    }
  }

  /** @type {Map<string, string>} Each color to its runs; a Map keeps the order each color first appears. */
  const byColor = new Map();
  for (let y = 0; y < height; y++) {
    let x = 0;
    while (x < width) {
      const at = (y * width + x) * 4;
      if (grid[at + 3] === 0) {
        x++;
        continue;
      }
      let n = 1;
      while (x + n < width) {
        const next = at + n * 4;
        if (grid[next + 3] === 0 || grid[next] !== grid[at] || grid[next + 1] !== grid[at + 1] || grid[next + 2] !== grid[at + 2]) break;
        n++;
      }
      const fill = `#${[grid[at], grid[at + 1], grid[at + 2]].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
      byColor.set(fill, `${byColor.get(fill) ?? ''}M${x} ${y}h${n}v1h-${n}z`);
      x += n;
    }
  }

  const raster = new PNG({ width, height });
  grid.copy(raster.data);
  return {
    width,
    height,
    paths: [...byColor].map(([fill, d]) => ({ fill, d })),
    raster: `data:image/png;base64,${PNG.sync.write(raster).toString('base64')}`,
  };
}

/** A Vite plugin: an import of `<file>.png?pixel-art` is the module `export default <pixelArt(file, scale)>;`. */
export function pixelArtPlugin() {
  return {
    name: 'pixel-art',
    /* Before Vite's own asset plugin, which would otherwise take a `.png` id as a URL. */
    enforce: /** @type {const} */ ('pre'),
    /**
     * @this {{ addWatchFile?: (file: string) => void } | undefined}
     * @param {string} id
     * @returns {string | null | undefined}
     */
    load(id) {
      if (!id.endsWith(QUERY)) return null;
      const file = id.slice(0, -QUERY.length);
      /* A complete `@<n>x` ending the base name states the scale; anything else (`a@x`, `a@2`) is 1×, and `@0x` is a scale of 0, which is refused. */
      const scale = Number(/@(\d+)x\.png$/u.exec(file)?.[1] ?? 1);
      try {
        const source = fs.readFileSync(file);
        this?.addWatchFile?.(file);
        return `export default ${JSON.stringify(pixelArt(source, scale))};`;
      } catch (e) {
        throw new Error(`${file}: ${e instanceof Error ? e.message : String(e)}`);
      }
    },
  };
}
