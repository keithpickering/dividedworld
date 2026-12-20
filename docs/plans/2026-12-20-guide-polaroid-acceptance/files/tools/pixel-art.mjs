// STUB (acceptance pack, guide polaroid, Task 1): the spec's names; both raise. The build replaces this file.

/**
 * A pixel-art PNG as the grid it was drawn on. `png` is the file's bytes; `scale` the whole number of the file's pixels to a grid pixel.
 * @param {Uint8Array} png
 * @param {number} scale
 * @returns {{ width: number, height: number, paths: { fill: string, d: string }[], raster: string }}
 */
export function pixelArt(png, scale) {
  throw new Error('not built');
}

/** A Vite plugin: an import of `<file>.png?pixel-art` is the module `export default <pixelArt(file, scale)>;`. */
export function pixelArtPlugin() {
  return {
    name: 'pixel-art',
    /** @param {string} id @returns {string | null | undefined} */
    load(id) {
      throw new Error('not built');
    },
  };
}
