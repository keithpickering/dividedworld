/**
 * Pixel art as vector squares (docs/plans/2026-12-20-guide-polaroid-plan.md, Task 1): `pixelArt` reads a PNG drawn at a whole-number scale back
 * to the grid it was drawn on, and says each color's squares as runs; `pixelArtPlugin` turns `<file>.png?pixel-art` into that module.
 *
 * The test PNGs are built here with node:zlib (no PNG package is a dependency of the test), and `raster` is decoded here the same way.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { pixelArt, pixelArtPlugin } from './pixel-art.mjs';

type Rgba = readonly [number, number, number, number];
const RED: Rgba = [255, 0, 0, 255];
const BLUE: Rgba = [0, 0, 255, 255];
const GREEN: Rgba = [0, 128, 0, 255];
const NONE: Rgba = [0, 0, 0, 0];

/* ------------------------------------------------------------------ a small PNG encoder and decoder ---- */

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf: Buffer): number => {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type: string, data: Buffer): Buffer => {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'ascii');
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, tail]);
};

/** An RGBA 8-bit PNG of `width` × `height`, its pixels left to right, top to bottom, every row with filter 0. */
function encode(width: number, height: number, pixels: readonly Rgba[]): Uint8Array {
  assert.equal(pixels.length, width * height);
  const rows = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    const at = y * (1 + width * 4);
    rows[at] = 0;
    for (let x = 0; x < width; x++) Buffer.from(pixels[y * width + x]!).copy(rows, at + 1 + x * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  return new Uint8Array(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]));
}

/** A grid (rows of colors) drawn at `scale`: each grid pixel a `scale` × `scale` block. */
function drawn(grid: readonly (readonly Rgba[])[], scale: number): Uint8Array {
  const width = grid[0]!.length * scale;
  const height = grid.length * scale;
  const pixels: Rgba[] = [];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) pixels.push(grid[Math.floor(y / scale)]![Math.floor(x / scale)]!);
  return encode(width, height, pixels);
}

interface Decoded { readonly width: number; readonly height: number; readonly pixels: Rgba[] }
/** Any 8-bit non-interlaced PNG of gray, RGB, gray+alpha or RGBA, as RGBA pixels. */
function decode(bytes: Uint8Array): Decoded {
  const b = Buffer.from(bytes);
  assert.deepEqual([...b.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], 'the raster has the PNG signature');
  let at = 8;
  let width = 0;
  let height = 0;
  let type = 0;
  const idat: Buffer[] = [];
  while (at < b.length) {
    const len = b.readUInt32BE(at);
    const name = b.toString('ascii', at + 4, at + 8);
    const data = b.subarray(at + 8, at + 8 + len);
    if (name === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      assert.equal(data[8], 8, 'the raster is 8 bits a channel');
      type = data[9]!;
      assert.equal(data[12], 0, 'the raster is not interlaced');
    } else if (name === 'IDAT') idat.push(data);
    at += 12 + len;
  }
  const channels = ({ 0: 1, 2: 3, 4: 2, 6: 4 } as Record<number, number>)[type];
  assert.ok(channels, `the raster's color type ${type} is gray, RGB, gray+alpha or RGBA`);
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const out = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    for (let i = 0; i < stride; i++) {
      const x = raw[y * (stride + 1) + 1 + i]!;
      const left = i >= channels ? out[y * stride + i - channels]! : 0;
      const up = y > 0 ? out[(y - 1) * stride + i]! : 0;
      const upLeft = y > 0 && i >= channels ? out[(y - 1) * stride + i - channels]! : 0;
      const p = left + up - upLeft;
      const pa = Math.abs(p - left);
      const pb = Math.abs(p - up);
      const pc = Math.abs(p - upLeft);
      const paeth = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
      out[y * stride + i] = (x + [0, left, up, (left + up) >> 1, paeth][filter]!) & 0xff;
    }
  }
  const pixels: Rgba[] = [];
  for (let i = 0; i < width * height; i++) {
    const o = i * channels;
    if (channels === 4) pixels.push([out[o]!, out[o + 1]!, out[o + 2]!, out[o + 3]!]);
    else if (channels === 3) pixels.push([out[o]!, out[o + 1]!, out[o + 2]!, 255]);
    else if (channels === 2) pixels.push([out[o]!, out[o]!, out[o]!, out[o + 1]!]);
    else pixels.push([out[o]!, out[o]!, out[o]!, 255]);
  }
  return { width, height, pixels };
}

const hex = (c: Rgba): string => `#${c.slice(0, 3).map((v) => v.toString(16).padStart(2, '0')).join('')}`;

/** The runs of one color in a grid, as the spec writes them: `M<x> <y>h<n>v1h-<n>z`, in reading order, joined with nothing. */
function runsOf(grid: readonly (readonly Rgba[])[], color: string): string {
  let d = '';
  grid.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      if (row[x]![3] === 0 || hex(row[x]!) !== color) { x++; continue; }
      let n = 1;
      while (x + n < row.length && row[x + n]![3] !== 0 && hex(row[x + n]!) === color) n++;
      d += `M${x} ${y}h${n}v1h-${n}z`;
      x += n;
    }
  });
  return d;
}
/** What `pixelArt` should say of a grid, worked out the plain way: one entry for each color, in the order each first appears. */
function expectedPaths(grid: readonly (readonly Rgba[])[]): { fill: string; d: string }[] {
  const order: string[] = [];
  for (const row of grid) for (const c of row) if (c[3] !== 0 && !order.includes(hex(c))) order.push(hex(c));
  return order.map((fill) => ({ fill, d: runsOf(grid, fill) }));
}

const messageOf = (fn: () => unknown): string => {
  try {
    fn();
  } catch (e) {
    assert.ok(e instanceof Error, 'it throws an Error');
    return e.message;
  }
  return assert.fail('it did not throw');
};

/* ------------------------------------------------------------------------------------------ pixelArt ---- */

describe('pixelArt', () => {
  const GRID: Rgba[][] = [
    [RED, RED, BLUE],
    [BLUE, RED, RED],
  ];

  test('reads a grid left to right and top to bottom: its size, and each color\'s runs in reading order', () => {
    const art = pixelArt(drawn(GRID, 1), 1);
    assert.equal(art.width, 3);
    assert.equal(art.height, 2);
    assert.deepEqual(art.paths, [
      { fill: '#ff0000', d: 'M0 0h2v1h-2zM1 1h2v1h-2z' },
      { fill: '#0000ff', d: 'M2 0h1v1h-1zM0 1h1v1h-1z' },
    ]);
  });

  test('a grid pixel is a scale × scale block: the same picture drawn at 2, 3 and 4 reads as the same grid', () => {
    for (const scale of [2, 3, 4]) {
      const art = pixelArt(drawn(GRID, scale), scale);
      assert.equal(art.width, 3, `width at ${scale}`);
      assert.equal(art.height, 2, `height at ${scale}`);
      assert.deepEqual(art.paths, expectedPaths(GRID), `paths at ${scale}`);
    }
  });

  test('a grid pixel whose alpha is 0 has no shape, and it breaks a run', () => {
    const grid: Rgba[][] = [
      [RED, NONE, RED, RED],
      [NONE, NONE, NONE, GREEN],
    ];
    const art = pixelArt(drawn(grid, 1), 1);
    assert.deepEqual(art.paths, [
      { fill: '#ff0000', d: 'M0 0h1v1h-1zM2 0h2v1h-2z' },
      { fill: '#008000', d: 'M3 1h1v1h-1z' },
    ]);
  });

  test('a run ends where another color stands between, and a run never reaches into the next row', () => {
    const grid: Rgba[][] = [
      [RED, BLUE, RED],
      [RED, RED, RED],
    ];
    const art = pixelArt(drawn(grid, 1), 1);
    assert.deepEqual(art.paths, [
      { fill: '#ff0000', d: 'M0 0h1v1h-1zM2 0h1v1h-1zM0 1h3v1h-3z' },
      { fill: '#0000ff', d: 'M1 0h1v1h-1z' },
    ]);
  });

  test('there is one entry for each color, in the order each color first appears in reading order', () => {
    const grid: Rgba[][] = [
      [BLUE, RED],
      [RED, GREEN],
      [GREEN, BLUE],
    ];
    const art = pixelArt(drawn(grid, 1), 1);
    assert.deepEqual(art.paths.map((p) => p.fill), ['#0000ff', '#ff0000', '#008000']);
    assert.deepEqual(art.paths, expectedPaths(grid));
  });

  test('a fill is `#rrggbb` in lowercase', () => {
    const art = pixelArt(drawn([[[0xab, 0x12, 0xef, 255]]], 1), 1);
    assert.deepEqual(art.paths, [{ fill: '#ab12ef', d: 'M0 0h1v1h-1z' }]);
  });

  test('an all-transparent picture has no paths', () => {
    const art = pixelArt(drawn([[NONE, NONE]], 1), 1);
    assert.equal(art.width, 2);
    assert.equal(art.height, 1);
    assert.deepEqual(art.paths, []);
  });

  test('the raster is a PNG of the grid at 1×: width × height, every pixel its grid pixel\'s color and alpha', () => {
    const grid: Rgba[][] = [
      [RED, NONE, [10, 20, 30, 255]],
      [GREEN, BLUE, NONE],
    ];
    for (const scale of [1, 3]) {
      const art = pixelArt(drawn(grid, scale), scale);
      assert.match(art.raster, /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/u);
      const png = decode(Buffer.from(art.raster.slice('data:image/png;base64,'.length), 'base64'));
      assert.equal(png.width, 3);
      assert.equal(png.height, 2);
      grid.flat().forEach((c, i) => {
        if (c[3] === 0) assert.equal(png.pixels[i]![3], 0, `pixel ${i} stays clear at scale ${scale}`);
        else assert.deepEqual(png.pixels[i], c, `pixel ${i} at scale ${scale}`);
      });
    }
  });

  test('a scale that is not a whole number above 0 is refused, naming scale', () => {
    const png = drawn(GRID, 1);
    for (const scale of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      assert.match(messageOf(() => pixelArt(png, scale)), /scale/u, `scale ${scale}`);
    }
  });

  test('a PNG whose width or height is not a multiple of the scale is refused, naming the scale', () => {
    assert.match(messageOf(() => pixelArt(encode(4, 3, Array<Rgba>(12).fill(RED)), 3)), /not a multiple of 3/u);
    assert.match(messageOf(() => pixelArt(encode(6, 5, Array<Rgba>(30).fill(RED)), 3)), /not a multiple of 3/u);
    assert.match(messageOf(() => pixelArt(encode(5, 4, Array<Rgba>(20).fill(RED)), 2)), /not a multiple of 2/u);
  });

  test('a block of more than one color or alpha is refused, naming the first such block in reading order in grid pixels', () => {
    /* Scale 3, a grid of 3 × 2. Blocks (2,0) and (1,1) are mixed; (2,0) comes first. */
    const grid: Rgba[][] = [
      [RED, RED, RED],
      [RED, RED, RED],
    ];
    const pixels: Rgba[] = [];
    for (let y = 0; y < 6; y++) for (let x = 0; x < 9; x++) pixels.push(grid[Math.floor(y / 3)]![Math.floor(x / 3)]!);
    const at = (x: number, y: number) => y * 9 + x;
    pixels[at(7, 1)] = BLUE; /* block 2,0 */
    pixels[at(4, 5)] = BLUE; /* block 1,1 */
    assert.match(messageOf(() => pixelArt(encode(9, 6, pixels), 3)), /block 2,0/u);
    /* The earlier one fixed, the later is named. */
    pixels[at(7, 1)] = RED;
    assert.match(messageOf(() => pixelArt(encode(9, 6, pixels), 3)), /block 1,1/u);
  });

  test('a block that differs in alpha alone is refused as a mixed block', () => {
    const pixels: Rgba[] = Array<Rgba>(4).fill(RED);
    pixels[3] = [255, 0, 0, 0];
    assert.match(messageOf(() => pixelArt(encode(2, 2, pixels), 2)), /block 0,0/u);
  });

  test('a grid pixel whose alpha is neither 0 nor 255 is refused, naming the first in reading order in grid pixels', () => {
    for (const scale of [1, 2]) {
      const grid: Rgba[][] = [
        [RED, RED, RED],
        [RED, [255, 0, 0, 128], RED],
        [RED, RED, [0, 0, 255, 1]],
      ];
      assert.match(messageOf(() => pixelArt(drawn(grid, scale), scale)), /pixel 1,1/u, `at scale ${scale}`);
    }
  });

  test('bytes that are not a PNG are refused, naming PNG', () => {
    assert.match(messageOf(() => pixelArt(new TextEncoder().encode('this is not a picture'), 1)), /PNG/u);
    assert.match(messageOf(() => pixelArt(new Uint8Array(0), 1)), /PNG/u);
    const png = encode(2, 1, [RED, BLUE]);
    assert.match(messageOf(() => pixelArt(png.slice(0, 20), 1)), /PNG/u);
  });
});

/* -------------------------------------------------------------------------------------- the plugin ---- */

describe('pixelArtPlugin', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-art-'));
  const write = (name: string, bytes: Uint8Array): string => {
    const file = path.join(dir, name);
    fs.writeFileSync(file, bytes);
    return file;
  };
  /** The module's default export, read back from the source `load` gives. */
  const moduleOf = (source: string | null | undefined): unknown => {
    assert.equal(typeof source, 'string', 'load gives a module');
    const m = /^export default ([\s\S]*);$/u.exec(source as string);
    assert.ok(m, 'the module is `export default <json>;`');
    return JSON.parse(m[1]!);
  };

  test('`<path>.png?pixel-art` is `export default ${JSON.stringify(pixelArt(bytes, scale))};`, with the scale read from `@<n>x` in the file\'s name', () => {
    const grid: Rgba[][] = [[RED, BLUE], [GREEN, RED]];
    const plugin = pixelArtPlugin();
    for (const [name, scale] of [['pic@3x.png', 3], ['pic@2x.png', 2], ['pic@10x.png', 10]] as const) {
      const bytes = drawn(grid, scale);
      const file = write(name, bytes);
      assert.equal(plugin.load(`${file}?pixel-art`), `export default ${JSON.stringify(pixelArt(bytes, scale))};`, name);
      assert.deepEqual((moduleOf(plugin.load(`${file}?pixel-art`)) as { paths: unknown }).paths, expectedPaths(grid), name);
    }
  });

  test('a name without `@<n>x` is at scale 1', () => {
    const grid: Rgba[][] = [[RED, BLUE], [GREEN, RED]];
    const bytes = drawn(grid, 1);
    const file = write('plain.png', bytes);
    assert.equal(pixelArtPlugin().load(`${file}?pixel-art`), `export default ${JSON.stringify(pixelArt(bytes, 1))};`);
  });

  test('an id without the query `?pixel-art` is not its to load', () => {
    const file = write('other@3x.png', drawn([[RED]], 3));
    const plugin = pixelArtPlugin();
    for (const id of [file, `${file}?raw`, `${file}?preview`, path.join(dir, 'x.css'), path.join(dir, 'x.ts'), '\0virtual:thing']) {
      const got = plugin.load(id);
      assert.ok(got === null || got === undefined, `${id} gives ${String(got)}`);
    }
  });

  test('a file that is refused throws, the message holding the file\'s path and pixelArt\'s message', () => {
    const file = write('bad@3x.png', encode(4, 3, Array<Rgba>(12).fill(RED)));
    const message = messageOf(() => pixelArtPlugin().load(`${file}?pixel-art`));
    assert.ok(message.includes(file), `the message names the file: ${message}`);
    assert.match(message, /not a multiple of 3/u);

    const notPng = write('text@2x.png', new TextEncoder().encode('nope'));
    const m2 = messageOf(() => pixelArtPlugin().load(`${notPng}?pixel-art`));
    assert.ok(m2.includes(notPng), `the message names the file: ${m2}`);
    assert.match(m2, /PNG/u);
  });

  test('the owner\'s sprite, gabe-beach@3x.png, is 119 × 119 with 20 paths, and its paths are exactly its pixels', () => {
    const file = path.resolve(import.meta.dirname, '../docs/plans/2026-12-20-guide-polaroid-pictures/gabe-beach@3x.png');
    const source = decode(fs.readFileSync(file));
    assert.equal(source.width, 357);
    assert.equal(source.height, 357);
    const art = moduleOf(pixelArtPlugin().load(`${file}?pixel-art`)) as { width: number; height: number; paths: { fill: string; d: string }[]; raster: string };
    assert.equal(art.width, 119);
    assert.equal(art.height, 119);
    assert.equal(art.paths.length, 20);
    for (const p of art.paths) assert.match(p.d, /^(?:M\d+ \d+h(\d+)v1h-\1z)+$/u, p.fill);

    /* The grid, read from the file's own block corners, drawn again the plain way: the same entries in the same order, and the raster the same pixels. */
    const grid: Rgba[][] = [];
    for (let y = 0; y < 119; y++) {
      const row: Rgba[] = [];
      for (let x = 0; x < 119; x++) row.push(source.pixels[y * 3 * 357 + x * 3]!);
      grid.push(row);
    }
    assert.deepEqual(art.paths, expectedPaths(grid));
    const raster = decode(Buffer.from(art.raster.slice('data:image/png;base64,'.length), 'base64'));
    assert.equal(raster.width, 119);
    assert.equal(raster.height, 119);
    grid.flat().forEach((c, i) => {
      if (c[3] === 0) assert.equal(raster.pixels[i]![3], 0, `raster pixel ${i} is clear`);
      else assert.deepEqual(raster.pixels[i], c, `raster pixel ${i}`);
    });
  });
});
