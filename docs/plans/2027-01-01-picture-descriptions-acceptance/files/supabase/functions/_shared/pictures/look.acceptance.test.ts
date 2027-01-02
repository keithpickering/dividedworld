/**
 * Acceptance for Task 2 of docs/plans/2027-01-01-picture-descriptions-plan.md: lookAt turns a picture's file into what a
 * model is sent (cases 8 to 16). Every file is written here, and the PNGs that come back are read here.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { lookAt, LOOK, type Look } from './look.ts';

const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const u16 = (n: number) => [n & 255, (n >> 8) & 255];
const u24 = (n: number) => [...u16(n), (n >> 16) & 255];
const le32 = (n: number) => [...u24(n), (n >>> 24) & 255];
const be16 = (n: number) => [(n >> 8) & 255, n & 255];
const be32 = (n: number) => [...be16(n >>> 16), ...be16(n)];

/* ------------------------------------------------------------- colors ---- */

type Rgb = [number, number, number];
const RED: Rgb = [255, 0, 0];
const GREEN: Rgb = [0, 255, 0];
const BLUE: Rgb = [0, 0, 255];
const YELLOW: Rgb = [255, 255, 0];
const WHITE: Rgb = [255, 255, 255];
/** A color of its own for each frame number. */
const shade = (i: number): Rgb => [10 + i * 3, 200 - i * 2, 40 + i];

/* ---------------------------------------------------------------- GIF ---- */

/** LZW with an 8-bit minimum code size, cleared when the table is full. */
function lzw(pixels: Uint8Array): number[] {
  const out: number[] = [];
  let held = 0;
  let bits = 0;
  let size = 9;
  let next = 258;
  const table = new Map<number, number>();
  const emit = (code: number) => {
    held |= code << bits;
    bits += size;
    while (bits >= 8) { out.push(held & 255); held >>>= 8; bits -= 8; }
  };
  emit(256);
  let prefix = pixels[0]!;
  for (let i = 1; i < pixels.length; i++) {
    const k = pixels[i]!;
    const key = prefix * 256 + k;
    const found = table.get(key);
    if (found !== undefined) { prefix = found; continue; }
    emit(prefix);
    if (next === 4096) {
      emit(256);
      table.clear();
      size = 9;
      next = 258;
    } else {
      table.set(key, next);
      if (next === 1 << size) size++;
      next++;
    }
    prefix = k;
  }
  emit(prefix);
  emit(257);
  if (bits) out.push(held & 255);
  const blocks = [8];
  for (let at = 0; at < out.length; at += 255) {
    const block = out.slice(at, at + 255);
    blocks.push(block.length, ...block);
  }
  blocks.push(0);
  return blocks;
}

/** A frame: `pixel` gives each place its color, or null for the transparent index. `cs` is its delay in hundredths. */
interface GifFrame { x?: number; y?: number; w: number; h: number; cs?: number; disposal?: 'keep' | 'clear' | 'restore'; pixel: (x: number, y: number) => Rgb | null }
const solid = (color: Rgb) => () => color;
const DISPOSAL = { keep: 1, clear: 2, restore: 3 } as const;
const TRANSPARENT = 255;

function gif(width: number, height: number, frames: GifFrame[]): Uint8Array {
  const palette: Rgb[] = [];
  const index = (c: Rgb | null) => {
    if (c === null) return TRANSPARENT;
    let at = palette.findIndex((p) => p[0] === c[0] && p[1] === c[1] && p[2] === c[2]);
    if (at < 0) at = palette.push(c) - 1;
    return at;
  };
  const cache = new Map<string, number[]>();
  const blocks = frames.flatMap((f) => {
    const pixels = new Uint8Array(f.w * f.h);
    for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) pixels[y * f.w + x] = index(f.pixel(x, y));
    const key = pixels.length > 10_000 ? `${pixels.length}:${pixels[0]}` : '';
    const data = (key && cache.get(key)) || lzw(pixels);
    if (key) cache.set(key, data);
    return [
      0x21, 0xf9, 4, (DISPOSAL[f.disposal ?? 'keep'] << 2) | 1, ...u16(f.cs ?? 10), TRANSPARENT, 0,
      0x2c, ...u16(f.x ?? 0), ...u16(f.y ?? 0), ...u16(f.w), ...u16(f.h), 0,
      ...data,
    ];
  });
  const table = Array.from({ length: 256 }, (_, i) => palette[i] ?? [0, 0, 0]).flat();
  return new Uint8Array([...ascii('GIF89a'), ...u16(width), ...u16(height), 0xf7, 0, 0, ...table, ...blocks, 0x3b]);
}

/* ---------------------------------------------------------------- PNG ---- */

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const pngChunk = (type: string, data: number[] | Uint8Array) => {
  const body = new Uint8Array([...ascii(type), ...data]);
  return [...be32(data.length), ...body, ...be32(zlib.crc32(body))];
};
const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
const paeth = (a: number, b: number, c: number) => {
  const p = a + b - c;
  const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};
/** Scanlines of `samples`, the rows taking the five filters in turn. */
function scanlines(w: number, h: number, channels: number, samples: (x: number, y: number) => number[]): Uint8Array {
  const rows = Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => samples(x, y)).flat());
  return zlib.deflateSync(new Uint8Array(rows.flatMap((row, y) => {
    const filter = y % 5;
    return [filter, ...row.map((v, i) => {
      const a = i >= channels ? row[i - channels]! : 0;
      const b = y > 0 ? rows[y - 1]![i]! : 0;
      const c = y > 0 && i >= channels ? rows[y - 1]![i - channels]! : 0;
      return (v - [0, a, b, (a + b) >> 1, paeth(a, b, c)][filter]!) & 255;
    })];
  })));
}
const ihdr = (w: number, h: number, colorType: number, depth = 8, interlace = 0) => pngChunk('IHDR', [...be32(w), ...be32(h), depth, colorType, 0, 0, interlace]);
interface PngOptions { depth?: number; interlace?: number; palette?: number[]; transparency?: number[] }
function png(w: number, h: number, colorType: number, samples: (x: number, y: number) => number[], o: PngOptions = {}): Uint8Array {
  return new Uint8Array([
    ...SIGNATURE, ...ihdr(w, h, colorType, o.depth, o.interlace),
    ...(o.palette ? pngChunk('PLTE', o.palette) : []), ...(o.transparency ? pngChunk('tRNS', o.transparency) : []),
    ...pngChunk('IDAT', scanlines(w, h, CHANNELS[colorType]! * (o.depth === 16 ? 2 : 1), samples)), ...pngChunk('IEND', []),
  ]);
}
const rgba = (w: number, h: number) => png(w, h, 6, () => [...RED, 255]);

interface PngFrame { x?: number; y?: number; w: number; h: number; blend: 'over' | 'source'; pixel: (x: number, y: number) => number[] }
/** An APNG of RGBA frames, 100 ms each, every one kept. */
function apng(width: number, height: number, frames: PngFrame[]): Uint8Array {
  let seq = 0;
  const parts = frames.flatMap((f, i) => {
    const control = pngChunk('fcTL', [...be32(seq++), ...be32(f.w), ...be32(f.h), ...be32(f.x ?? 0), ...be32(f.y ?? 0), ...be16(10), ...be16(100), 0, f.blend === 'over' ? 1 : 0]);
    const data = scanlines(f.w, f.h, 4, f.pixel);
    return [...control, ...(i === 0 ? pngChunk('IDAT', data) : pngChunk('fdAT', [...be32(seq++), ...data]))];
  });
  return new Uint8Array([...SIGNATURE, ...ihdr(width, height, 6), ...pngChunk('acTL', [...be32(frames.length), ...be32(0)]), ...parts, ...pngChunk('IEND', [])]);
}

/** A PNG read back: its size and each pixel, laid on nothing (an 8-bit RGB, RGBA, gray or palette PNG). */
function readPng(b: Uint8Array) {
  assert.deepEqual([...b.subarray(0, 8)], SIGNATURE, 'a PNG');
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const chunks = new Map<string, Uint8Array[]>();
  for (let at = 8; at < b.length; at += 12 + view.getUint32(at)) {
    const type = String.fromCharCode(...b.subarray(at + 4, at + 8));
    chunks.set(type, [...(chunks.get(type) ?? []), b.subarray(at + 8, at + 8 + view.getUint32(at))]);
  }
  const head = chunks.get('IHDR')![0]!;
  const [width, height] = [view.getUint32(16), view.getUint32(20)];
  assert.equal(head[8], 8, '8 bits a channel');
  assert.equal(head[12], 0, 'not interlaced');
  const colorType = head[9]!;
  const n = CHANNELS[colorType]!;
  const raw = zlib.inflateSync(Buffer.concat(chunks.get('IDAT')!));
  const line = width * n;
  const out = new Uint8Array(line * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (line + 1)]!;
    for (let i = 0; i < line; i++) {
      const at = y * line + i;
      const a = i >= n ? out[at - n]! : 0;
      const up = y > 0 ? out[at - line]! : 0;
      const c = y > 0 && i >= n ? out[at - line - n]! : 0;
      out[at] = raw[y * (line + 1) + 1 + i]! + [0, a, up, (a + up) >> 1, paeth(a, up, c)][filter]!;
    }
  }
  const palette = chunks.get('PLTE')?.[0];
  const alphas = chunks.get('tRNS')?.[0];
  /** The color seen at a place: white where it is transparent. */
  const at = (x: number, y: number): Rgb => {
    const p = y * line + x * n;
    if (colorType === 3) {
      const i = out[p]!;
      return (alphas?.[i] ?? 255) === 0 ? WHITE : [palette![i * 3]!, palette![i * 3 + 1]!, palette![i * 3 + 2]!];
    }
    if ((colorType === 6 && out[p + 3] === 0) || (colorType === 4 && out[p + 1] === 0)) return WHITE;
    return colorType === 0 || colorType === 4 ? [out[p]!, out[p]!, out[p]!] : [out[p]!, out[p + 1]!, out[p + 2]!];
  };
  return { width, height, at };
}

/** Checks a PNG is `w` by `h` of `color` enlarged `by`: every corner and the middle of each block. */
function enlarged(picture: Look['pictures'][number], w: number, h: number, by: number, color: (x: number, y: number) => Rgb, what = '') {
  assert.equal(picture.type, 'image/png', what);
  const got = readPng(picture.bytes);
  assert.deepEqual([got.width, got.height], [w * by, h * by], what);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      for (const [dx, dy] of [[0, 0], [by - 1, 0], [0, by - 1], [by - 1, by - 1], [by >> 1, by >> 1]] as const) {
        assert.deepEqual(got.at(x * by + dx, y * by + dy), color(x, y), `${what} pixel ${x},${y}`);
      }
    }
  }
}
/** The color at the middle of each picture sent. */
const middles = (look: Look) => look.pictures.map((p) => { const got = readPng(p.bytes); return got.at(got.width >> 1, got.height >> 1); });

const asItIs = (look: Look, bytes: Uint8Array, type: string, what = '') => {
  assert.deepEqual(look.pictures.map((p) => ({ type: p.type, bytes: Buffer.from(p.bytes).toString('base64') })), [{ type, bytes: Buffer.from(bytes).toString('base64') }], what);
  assert.equal(look.moving, null, what);
  assert.equal(look.decoded, 0, what);
};

/* ------------------------------------------------------------- stills ---- */

/** A 16 by 8 pattern with a transparent pixel at 0,0. */
const spot = (x: number, y: number): Rgb | null => (x === 0 && y === 0 ? null : x < 8 ? (y < 4 ? RED : GREEN) : (x + y) % 2 ? BLUE : YELLOW);
const seen = (x: number, y: number): Rgb => spot(x, y) ?? WHITE;

test('8. a GIF of one small frame is sent as one PNG, enlarged by whole blocks, transparent white', async () => {
  assert.deepEqual(LOOK, { frames: 8, long: 760, stillLong: 300, canvas: 4_000_000, decoded: 50_000_000 });
  const look = await lookAt(gif(16, 8, [{ w: 16, h: 8, pixel: spot }]), 'image/gif');
  assert.equal(look.pictures.length, 1);
  enlarged(look.pictures[0]!, 16, 8, 18, seen);
  assert.equal(look.moving, null);
  assert.equal(look.decoded, 128);
});

test('8. a small PNG is sent the same way, whatever its color type', async () => {
  const colors = [RED, GREEN, BLUE, YELLOW];
  const index = (x: number, y: number) => { const c = spot(x, y); return c === null ? 4 : colors.indexOf(c); };
  const gray = (x: number, y: number) => (x * 16 + y) & 255;
  const grayed = (x: number, y: number): Rgb => [gray(x, y), gray(x, y), gray(x, y)];
  const clear = (x: number, y: number) => (x === 0 && y === 0 ? 0 : 255);
  const cases: [string, Uint8Array, (x: number, y: number) => Rgb][] = [
    ['gray', png(16, 8, 0, (x, y) => [gray(x, y)]), grayed],
    ['rgb', png(16, 8, 2, (x, y) => seen(x, y)), seen],
    ['palette', png(16, 8, 3, (x, y) => [index(x, y)], { palette: [...colors.flat(), 0, 0, 0], transparency: [255, 255, 255, 255, 0] }), seen],
    ['gray and alpha', png(16, 8, 4, (x, y) => [gray(x, y), clear(x, y)]), (x, y) => (clear(x, y) ? grayed(x, y) : WHITE)],
    ['rgba', png(16, 8, 6, (x, y) => [...(spot(x, y) ?? BLUE), clear(x, y)]), seen],
  ];
  for (const [what, bytes, color] of cases) {
    const look = await lookAt(bytes, 'image/png');
    assert.equal(look.pictures.length, 1, what);
    enlarged(look.pictures[0]!, 16, 8, 18, color, what);
    assert.equal(look.moving, null, what);
  }
});

test('8. a pixel partly transparent is blended over white', async () => {
  const half = (x: number) => (x < 8 ? 128 : 255);
  const cases: [string, Uint8Array][] = [
    ['rgba', png(16, 8, 6, (x) => [...RED, half(x)])],
    ['palette', png(16, 8, 3, (x) => [x < 8 ? 0 : 1], { palette: [...RED, ...RED], transparency: [128, 255] })],
  ];
  for (const [what, bytes] of cases) {
    const look = await lookAt(bytes, 'image/png');
    assert.equal(look.pictures.length, 1, what);
    const got = readPng(look.pictures[0]!.bytes);
    const [r, g, b] = got.at(0, 0);
    assert.ok(r === 255 && Math.abs(g - 127) <= 1 && Math.abs(b - 127) <= 1, `${what}: ${r},${g},${b}`);
    assert.deepEqual(got.at(got.width - 1, 0), RED, what);
  }
});

test('8. a gray or RGB PNG\'s tRNS color is transparent, so white', async () => {
  const left = (x: number) => x < 8;
  const cases: [string, Uint8Array, Rgb][] = [
    ['gray', png(16, 8, 0, (x) => [left(x) ? 7 : 90], { transparency: [0, 7] }), [90, 90, 90]],
    ['rgb', png(16, 8, 2, (x) => (left(x) ? [...GREEN] : [...BLUE]), { transparency: [0, 0, 0, 255, 0, 0] }), BLUE],
  ];
  for (const [what, bytes, other] of cases) {
    const look = await lookAt(bytes, 'image/png');
    assert.equal(look.pictures.length, 1, what);
    enlarged(look.pictures[0]!, 16, 8, 18, (x) => (left(x) ? WHITE : other), what);
  }
});

test('8. and 9. a still is enlarged only while its long side is under 150', async () => {
  const under = await lookAt(rgba(3, 149), 'image/png');
  assert.equal(under.pictures.length, 1);
  const got = readPng(under.pictures[0]!.bytes);
  assert.deepEqual([got.width, got.height], [6, 298]);
  for (const bytes of [rgba(3, 150), rgba(150, 3), rgba(900, 4)]) asItIs(await lookAt(bytes, 'image/png'), bytes, 'image/png');
  const wide = gif(150, 4, [{ w: 150, h: 4, pixel: solid(RED) }]);
  asItIs(await lookAt(wide, 'image/gif'), wide, 'image/gif');
});

test('9. a JPEG, a WebP still and a file that cannot be decoded are sent as they are', async () => {
  const cases: [string, Uint8Array, string][] = [
    ['a JPEG', new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, ...ascii('JFIF\0'), 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]), 'image/jpeg'],
    ['a WebP still', riff([vp8l(16, 8, 1)]), 'image/webp'],
    ['an interlaced PNG', png(1, 1, 2, () => [...RED], { interlace: 1 }), 'image/png'],
    ['a 16-bit PNG', png(4, 4, 2, () => [255, 255, 0, 0, 0, 0], { depth: 16 }), 'image/png'],
  ];
  for (const [what, bytes, type] of cases) asItIs(await lookAt(bytes, type), bytes, type, what);
});

/* ------------------------------------------------------------- moving ---- */

const film = (w: number, h: number, delays: number[]) => gif(w, h, delays.map((cs, i) => ({ w, h, cs, pixel: solid(shade(i)) })));

test('10. a GIF of 3 frames is sent as 3 PNGs enlarged toward 760', async () => {
  for (const [w, h, by] of [[16, 8, 47], [200, 100, 3], [10, 380, 2], [800, 4, 1]] as const) {
    const look = await lookAt(film(w, h, [10, 10, 10]), 'image/gif');
    assert.deepEqual(look.moving, { frames: 3, ms: 300 }, `${w} by ${h}`);
    assert.equal(look.pictures.length, 3);
    look.pictures.forEach((p, i) => {
      assert.equal(p.type, 'image/png');
      const got = readPng(p.bytes);
      assert.deepEqual([got.width, got.height], [w * by, h * by]);
      assert.deepEqual(got.at(got.width - 1, got.height - 1), shade(i));
    });
    assert.equal(look.decoded, 3 * w * h);
  }
});

test('11. of more than 8 frames, those shown at eight even times are sent', async () => {
  const even = await lookAt(film(8, 8, Array<number>(16).fill(10)), 'image/gif');
  assert.deepEqual(even.moving, { frames: 8, ms: 1600 });
  assert.deepEqual(middles(even), [0, 2, 4, 6, 8, 10, 12, 14].map(shade));
  /* Frame 0 for 530 ms, nine of 20 ms, then 90 ms: the times are 0, 100 ... 700. */
  const uneven = await lookAt(film(8, 8, [53, ...Array<number>(9).fill(2), 9]), 'image/gif');
  assert.deepEqual(uneven.moving, { frames: 8, ms: 800 });
  assert.deepEqual(middles(uneven), [0, 0, 0, 0, 0, 0, 4, 9].map(shade));
});

/** What an 8 by 8 picture shows: each block's color. */
function shows(picture: Look['pictures'][number], color: (x: number, y: number) => Rgb, what: string) {
  enlarged(picture, 8, 8, 95, color, what);
}
const inside = (x: number, y: number, left: number, top: number) => x >= left && x < left + 2 && y >= top && y < top + 2;

test('12. each frame sent is the whole picture as a browser shows it then', async () => {
  const look = await lookAt(gif(8, 8, [
    { w: 8, h: 8, pixel: (x, y) => (x === 7 && y === 0 ? null : RED) },
    { x: 2, y: 2, w: 2, h: 2, disposal: 'clear', pixel: solid(GREEN) },
    { w: 2, h: 2, disposal: 'restore', pixel: solid(BLUE) },
    { x: 6, y: 6, w: 2, h: 2, pixel: (x, y) => (x === 0 && y === 0 ? null : YELLOW) },
  ]), 'image/gif');
  assert.deepEqual(look.moving, { frames: 4, ms: 400 });
  assert.equal(look.pictures.length, 4);
  assert.equal(look.decoded, 4 * 64, 'each frame counts as the whole canvas');
  const first = (x: number, y: number): Rgb => (x === 7 && y === 0 ? WHITE : RED);
  const cleared = (x: number, y: number): Rgb => (inside(x, y, 2, 2) ? WHITE : first(x, y));
  shows(look.pictures[0]!, first, 'the first frame');
  shows(look.pictures[1]!, (x, y) => (inside(x, y, 2, 2) ? GREEN : first(x, y)), 'a partial frame over the first');
  shows(look.pictures[2]!, (x, y) => (inside(x, y, 0, 0) ? BLUE : cleared(x, y)), 'after a clear');
  shows(look.pictures[3]!, (x, y) => (inside(x, y, 6, 6) && !(x === 6 && y === 6) ? YELLOW : cleared(x, y)), 'after a restore');
});

test('12. an APNG\'s frame is laid over what was there, or takes its place', async () => {
  const dot = (x: number, y: number) => (x === 0 && y === 0 ? [0, 0, 0, 0] : [...GREEN, 255]);
  for (const blend of ['over', 'source'] as const) {
    const look = await lookAt(apng(8, 8, [
      { w: 8, h: 8, blend: 'source', pixel: () => [...RED, 255] },
      { x: 2, y: 2, w: 2, h: 2, blend, pixel: dot },
    ]), 'image/png');
    assert.deepEqual(look.moving, { frames: 2, ms: 200 }, blend);
    assert.equal(look.pictures.length, 2, blend);
    assert.equal(look.decoded, 2 * 64, blend);
    shows(look.pictures[0]!, () => RED, blend);
    shows(look.pictures[1]!, (x, y) => (x === 2 && y === 2 ? (blend === 'over' ? RED : WHITE) : inside(x, y, 2, 2) ? GREEN : RED), blend);
  }
});

test('13. a canvas over 4,000,000 pixels is sent as it is, with nothing decoded', async () => {
  const bytes = gif(2001, 2000, [{ w: 1, h: 1, pixel: solid(RED) }, { w: 1, h: 1, pixel: solid(BLUE) }]);
  const look = await lookAt(bytes, 'image/gif');
  asItIs(look, bytes, 'image/gif');
});

test('14. decoding stops before the frame that would pass 50,000,000 pixels', async () => {
  /* 60 frames of a million pixels: 50 come to the limit exactly. The times over their 5 seconds are 625 ms apart. */
  const look = await lookAt(film(1000, 1000, Array<number>(60).fill(10)), 'image/gif');
  assert.equal(look.decoded, 50_000_000);
  assert.deepEqual(look.moving, { frames: 8, ms: 5000 });
  assert.deepEqual(middles(look), [0, 6, 12, 18, 25, 31, 37, 43].map(shade));
});

/* ------------------------------------------------------ animated WebP ---- */

const chunk = (fourcc: string, data: number[]) => [...ascii(fourcc), ...le32(data.length), ...data, ...(data.length % 2 ? [0] : [])];
function riff(chunks: number[][]): Uint8Array {
  const body = [...ascii('WEBP'), ...chunks.flat()];
  return new Uint8Array([...ascii('RIFF'), ...le32(body.length), ...body]);
}
/** A VP8L chunk that no one decodes, told apart by `mark`. */
function vp8l(w: number, h: number, mark: number) {
  return chunk('VP8L', [0x2f, ...le32((w - 1) | ((h - 1) << 14)), 0xab, 0xcd, mark, 0xef]);
}
interface WebpFrame { x?: number; y?: number; w: number; h: number; ms?: number }
const webp = (frames: WebpFrame[], width = 8, height = 8) => riff([
  chunk('VP8X', [0x02, 0, 0, 0, ...u24(width - 1), ...u24(height - 1)]), chunk('ANIM', [0, 0, 0, 0, 0, 0]),
  ...frames.map((f, i) => chunk('ANMF', [...u24((f.x ?? 0) / 2), ...u24((f.y ?? 0) / 2), ...u24(f.w - 1), ...u24(f.h - 1), ...u24(f.ms ?? 100), 0, ...vp8l(f.w, f.h, i)])),
]);
const FULL = { w: 8, h: 8 };
const PART = { w: 2, h: 2 };
/** Which frame's data each picture sent holds; each must be a whole still WebP. */
const marks = (look: Look, sizes: WebpFrame[]) => look.pictures.map((p) => {
  assert.equal(p.type, 'image/webp');
  const b = Buffer.from(p.bytes);
  assert.equal(b.toString('latin1', 0, 4) + b.toString('latin1', 8, 12), 'RIFFWEBP');
  assert.equal(b.includes('ANMF'), false, 'a still');
  return sizes.findIndex((f, i) => b.includes(Buffer.from(vp8l(f.w, f.h, i))));
});

test('15. a moving WebP sends its frames that fill the canvas, not decoded, with the whole loop\'s length', async () => {
  const some = [FULL, PART, FULL];
  const few = await lookAt(webp(some), 'image/webp');
  assert.deepEqual(marks(few, some), [0, 2]);
  assert.deepEqual(few.moving, { frames: 2, ms: 300 });
  assert.equal(few.decoded, 0);
  const many = Array<WebpFrame>(16).fill(FULL);
  const look = await lookAt(webp(many), 'image/webp');
  assert.deepEqual(marks(look, many), [0, 2, 4, 6, 8, 10, 12, 14]);
  assert.deepEqual(look.moving, { frames: 8, ms: 1600 });
  assert.equal(look.decoded, 0);
});

test('15. the times are chosen over the full frames\' own durations, laid end to end', async () => {
  /* The full frames last 530 ms, nine of 20 ms and 90 ms: 800 in all, so the times are 0, 100 ... 700. The partial frames' 2,000 ms count only in the loop. */
  const long = { ...PART, ms: 1000 };
  const frames = [{ ...FULL, ms: 530 }, long, ...Array<WebpFrame>(9).fill({ ...FULL, ms: 20 }), long, { ...FULL, ms: 90 }];
  const look = await lookAt(webp(frames), 'image/webp');
  assert.deepEqual(marks(look, frames), [0, 0, 0, 0, 0, 0, 5, 10]);
  assert.deepEqual(look.moving, { frames: 8, ms: 2800 });
});

test('15. with fewer than 2 frames that fill it, a moving WebP is sent as it is', async () => {
  for (const frames of [[FULL, PART, PART], [PART, PART]]) {
    const bytes = webp(frames);
    const look = await lookAt(bytes, 'image/webp');
    asItIs(look, bytes, 'image/webp');
  }
});

test('16. bytes cut short or wrong after a good header give an answer, never a throw and never more than 8 pictures', async () => {
  /* 800 by 1, so what comes back is not enlarged and each look is quick. */
  const dots = Array.from({ length: 10 }, (_, i) => ({ w: 800, h: 1, pixel: solid(shade(i)) }));
  const films: [string, Uint8Array][] = [
    ['image/gif', gif(800, 1, dots)],
    ['image/png', apng(800, 1, Array.from({ length: 10 }, () => ({ w: 800, h: 1, blend: 'source' as const, pixel: () => [...RED, 255] })))],
    ['image/png', rgba(4, 4)],
    ['image/webp', webp(Array<WebpFrame>(10).fill(FULL))],
    ['image/jpeg', new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 1, 2, 3])],
  ];
  assert.equal((await lookAt(films[0]![1], 'image/gif')).pictures.length, 8, 'the whole file, for comparison');
  const check = async (bytes: Uint8Array, type: string, what: string) => {
    const look = await lookAt(bytes, type);
    assert.ok(look.pictures.length <= 8, what);
  };
  for (const [type, good] of films) {
    const head = type === 'image/gif' ? 6 : type === 'image/jpeg' ? 3 : type === 'image/webp' ? 12 : 8;
    const step = Math.max(1, Math.floor(good.length / 60));
    for (let n = head; n < good.length; n += step) await check(good.slice(0, n), type, `${type} cut to ${n}`);
    for (let at = head; at < good.length; at += step) {
      for (const value of [0, 0xff]) {
        const wild = good.slice();
        wild.fill(value, at, at + 4);
        await check(wild, type, `${type} byte ${at} = ${value}`);
      }
    }
    await check(new Uint8Array([...good.slice(0, head), ...Array.from({ length: 300 }, (_, i) => (i * 151) & 255)]), type, `${type} noise`);
  }
});
