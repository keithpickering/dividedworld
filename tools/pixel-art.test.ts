/**
 * The builder's own tests for tools/pixel-art.mjs: what the acceptance pack (which builds its PNGs by hand) leaves out. pngjs builds the
 * fixtures here, so the palette and gray color types the reader must also take are covered, and the plugin is called with and without a
 * Vite `this`.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PNG } from 'pngjs';
import { pixelArt, pixelArtPlugin } from './pixel-art.mjs';

type Rgba = readonly [number, number, number, number];
const RED: Rgba = [255, 0, 0, 255];
const BLUE: Rgba = [0, 0, 255, 255];

function png(width: number, height: number, pixels: readonly Rgba[], colorType?: number): Uint8Array {
  const p = new PNG({ width, height });
  pixels.forEach((c, i) => p.data.set(c, i * 4));
  return new Uint8Array(PNG.sync.write(p, colorType === undefined ? {} : { colorType, inputColorType: 6 }));
}
const messageOf = (fn: () => unknown): string => {
  try {
    fn();
  } catch (e) {
    assert.ok(e instanceof Error);
    return e.message;
  }
  return assert.fail('it did not throw');
};

describe('pixelArt, beyond the pack', () => {
  test('a run that ends at the end of a row and one that starts the next row are two runs', () => {
    const art = pixelArt(png(2, 2, [BLUE, RED, RED, BLUE]), 1);
    assert.deepEqual(art.paths, [
      { fill: '#0000ff', d: 'M0 0h1v1h-1zM1 1h1v1h-1z' },
      { fill: '#ff0000', d: 'M1 0h1v1h-1zM0 1h1v1h-1z' },
    ]);
  });

  test('a gray, opaque PNG (no alpha channel) reads as gray colors', () => {
    const art = pixelArt(png(2, 1, [[10, 10, 10, 255], [200, 200, 200, 255]], 0), 1);
    assert.deepEqual(art.paths.map((p) => p.fill), ['#0a0a0a', '#c8c8c8']);
  });

  test('an RGB PNG without alpha reads every pixel as opaque', () => {
    const art = pixelArt(png(2, 1, [RED, BLUE], 2), 1);
    assert.deepEqual(art.paths.map((p) => p.fill), ['#ff0000', '#0000ff']);
  });

  test('a transparent pixel has alpha 0 in the raster, whatever its color', () => {
    const art = pixelArt(png(2, 1, [[1, 2, 3, 0], RED]), 1);
    const raster = PNG.sync.read(Buffer.from(art.raster.slice('data:image/png;base64,'.length), 'base64'));
    assert.equal(raster.data[3], 0);
    assert.deepEqual([...raster.data.subarray(4, 8)], [...RED]);
  });

  test('blocks that are all transparent are one transparent pixel even when their colors differ', () => {
    const art = pixelArt(png(2, 2, [[1, 2, 3, 0], [9, 9, 9, 0], [5, 5, 5, 0], [0, 0, 0, 0]]), 2);
    assert.equal(art.width, 1);
    assert.deepEqual(art.paths, []);
  });

  test('a scale larger than the picture is refused as not a multiple', () => {
    assert.match(messageOf(() => pixelArt(png(1, 1, [RED]), 2)), /not a multiple of 2/u);
  });

  test('a mixed block is refused before a half-transparent pixel elsewhere', () => {
    const pixels: Rgba[] = [RED, BLUE, [255, 0, 0, 100], RED];
    /* Row 0 is [RED, BLUE | half, RED]; row 1 is all RED: block 0,0 is mixed and block 1,0 holds a half alpha. */
    assert.match(messageOf(() => pixelArt(png(4, 2, [...pixels, ...pixels.map((): Rgba => RED)]), 2)), /block 0,0/u);
  });
});

describe('pixelArtPlugin, beyond the pack', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-art-own-'));
  const write = (name: string, bytes: Uint8Array): string => {
    const file = path.join(dir, name);
    fs.writeFileSync(file, bytes);
    return file;
  };
  const expected = (bytes: Uint8Array, scale: number): string => `export default ${JSON.stringify(pixelArt(bytes, scale))};`;
  type Load = (this: unknown, id: string) => string | null | undefined;

  test('the scale is read from the last `@<n>x` of the base name, and only a complete one counts', () => {
    const plugin = pixelArtPlugin();
    const one = png(2, 1, [RED, BLUE]);
    /* `a@x.png`, `a@0x.png` and `a@2.png` state no scale: they are read at 1. */
    for (const name of ['a@x.png', 'a@2.png', 'a2x.png', 'a@1.5x.png']) {
      assert.equal(plugin.load(`${write(name, one)}?pixel-art`), expected(one, 1), name);
    }
    /* `@0x` names scale 0, which is refused rather than read as 1. */
    const zero = write('a@0x.png', one);
    assert.match(messageOf(() => plugin.load(`${zero}?pixel-art`)), /scale/u);
    /* A directory named like a scale does not set the file's. */
    const sub = path.join(dir, 'dir@3x');
    fs.mkdirSync(sub, { recursive: true });
    const inDir = path.join(sub, 'plain.png');
    fs.writeFileSync(inDir, one);
    assert.equal(plugin.load(`${inDir}?pixel-art`), expected(one, 1));
  });

  test('load works with no Vite context, and with one, which is told to watch the file', () => {
    const bytes = png(3, 3, Array<Rgba>(9).fill(RED));
    const file = write('ctx@3x.png', bytes);
    const load = pixelArtPlugin().load as Load;
    assert.equal(load.call(undefined, `${file}?pixel-art`), expected(bytes, 3));
    assert.equal(load.call({}, `${file}?pixel-art`), expected(bytes, 3));
    const watched: string[] = [];
    assert.equal(load.call({ addWatchFile: (f: string) => watched.push(f) }, `${file}?pixel-art`), expected(bytes, 3));
    assert.deepEqual(watched, [file]);
  });

  test('the plugin is named, runs before the asset plugin, and leaves other ids alone', () => {
    const plugin = pixelArtPlugin() as { name: string; enforce?: string; load(id: string): unknown };
    assert.equal(plugin.name, 'pixel-art');
    assert.equal(plugin.enforce, 'pre');
    assert.equal(plugin.load('/x/y.png?url'), null);
    assert.equal(plugin.load('/x/y.png?pixel-art-not'), null);
  });

  test('a missing file is refused with its path', () => {
    const file = path.join(dir, 'gone@3x.png');
    assert.ok(messageOf(() => pixelArtPlugin().load(`${file}?pixel-art`)).includes(file));
  });
});


describe('pixelArt, each channel and each clear pixel held to', () => {
  const BLACK: Rgba = [0, 0, 0, 255];
  const NONE: Rgba = [0, 0, 0, 0];
  const NAVY: Rgba = [0, 0, 254, 255];

  test('a block whose first pixel is clear and whose others are not is refused, not taken as one clear pixel', () => {
    assert.match(messageOf(() => pixelArt(png(2, 2, [NONE, RED, RED, RED]), 2)), /block 0,0/u);
  });

  test('a block whose pixels differ only in blue is refused', () => {
    assert.match(messageOf(() => pixelArt(png(2, 2, [BLUE, BLUE, BLUE, NAVY]), 2)), /block 0,0/u);
  });

  test('a run of black stops at a clear pixel, whose own color is black with no alpha', () => {
    assert.deepEqual(pixelArt(png(3, 1, [BLACK, NONE, BLACK]), 1).paths, [{ fill: '#000000', d: 'M0 0h1v1h-1zM2 0h1v1h-1z' }]);
  });

  test('two neighbors that differ only in blue are two colors, not one run', () => {
    assert.deepEqual(pixelArt(png(2, 1, [BLUE, NAVY]), 1).paths, [
      { fill: '#0000ff', d: 'M0 0h1v1h-1z' },
      { fill: '#0000fe', d: 'M1 0h1v1h-1z' },
    ]);
  });
});
