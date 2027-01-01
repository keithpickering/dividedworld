/**
 * Acceptance for Task 3 of docs/plans/2027-01-01-moving-avatars-plan.md: splitMoving reads a GIF, an APNG or an animated
 * WebP into one-frame files of its own kind (cases 1 to 5).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { splitMoving, type Split } from './split.ts';

const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const u16 = (n: number) => [n & 255, (n >> 8) & 255];
const u24 = (n: number) => [...u16(n), (n >> 16) & 255];
const le32 = (n: number) => [...u24(n), (n >>> 24) & 255];
const be16 = (n: number) => [(n >> 8) & 255, n & 255];
const be32 = (n: number) => [...be16(n >>> 16), ...be16(n)];
const text = (b: Uint8Array, at = 0, n = b.length - at) => String.fromCharCode(...b.subarray(at, at + n));
/** What a player's picture may carry that no frame's file may. */
const SECRET = 'SECRET-51.5N';

/* ---------------------------------------------------------------- GIF ---- */

const GLOBAL = [0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255];
const LOCAL = [9, 9, 9, 8, 8, 8, 7, 7, 7, 6, 6, 6];
/** Real LZW for two-bit pixels: a clear code before each, so every code stays three bits; then the end code. */
const lzw = (pixels: number[]) => {
  const bytes: number[] = [];
  let bits = 0;
  let held = 0;
  for (const code of [...pixels.flatMap((p) => [4, p]), 5]) {
    held |= code << bits;
    bits += 3;
    while (bits >= 8) { bytes.push(held & 255); held >>= 8; bits -= 8; }
  }
  if (bits) bytes.push(held & 255);
  return [2, bytes.length, ...bytes, 0];
};
interface GifFrame { x?: number; y?: number; w: number; h: number; delay?: number; disposal?: number; transparent?: number; local?: boolean; interlace?: boolean }
const gce = ({ delay = 10, disposal = 0, transparent }: GifFrame) => [0x21, 0xf9, 4, (disposal << 2) | (transparent === undefined ? 0 : 1), ...u16(delay), transparent ?? 0, 0];
const descriptor = ({ x = 0, y = 0, w, h, local, interlace }: GifFrame) => [0x2c, ...u16(x), ...u16(y), ...u16(w), ...u16(h), (local ? 0x81 : 0) | (interlace ? 0x40 : 0), ...(local ? LOCAL : [])];
const pixelsOf = ({ w, h }: GifFrame, seed: number) => lzw(Array.from({ length: w * h }, (_, i) => (i + seed) % 4));
const subBlocks = (s: string) => [s.length, ...ascii(s), 0];
const NOISE = [
  0x21, 0xff, 11, ...ascii('NETSCAPE2.0'), 3, 1, 0, 0, 0,
  0x21, 0xfe, ...subBlocks(SECRET),
  0x21, 0xff, 11, ...ascii('XMP DataXMP'), ...subBlocks(SECRET),
  0x21, 0x01, 12, ...Array<number>(12).fill(0), ...subBlocks(SECRET),
];
const gifBytes = (width: number, height: number, frames: GifFrame[]) => [
  ...ascii('GIF89a'), ...u16(width), ...u16(height), 0x81, 0, 0, ...GLOBAL,
  ...NOISE,
  ...frames.flatMap((f, i) => [...gce(f), ...descriptor(f), ...pixelsOf(f, i), ...(i === 0 ? [0x21, 0xfe, ...subBlocks(SECRET)] : [])]),
  0x3b,
];
const gif = (frames: GifFrame[], width = 4, height = 4) => new Uint8Array(gifBytes(width, height, frames));

/** A one-frame GIF read back: its screen, the palette its image is drawn with, and each block. */
function readGif(b: Uint8Array) {
  assert.match(text(b, 0, 6), /^GIF8[79]a$/);
  const word = (at: number) => b[at]! | (b[at + 1]! << 8);
  const table = (packed: number) => (packed & 0x80 ? 3 * 2 ** ((packed & 7) + 1) : 0);
  const skip = (at: number) => { while (b[at]) at += b[at]! + 1; return at + 1; };
  const global = [...b.subarray(13, 13 + table(b[10]!))];
  let at = 13 + global.length;
  const blocks: string[] = [];
  let control: number[] = [];
  let image: { x: number; y: number; w: number; h: number; interlace: boolean; palette: number[]; data: number[] } | undefined;
  while (b[at] !== 0x3b) {
    if (b[at] === 0x21) {
      blocks.push(`extension ${b[at + 1]}`);
      if (b[at + 1] === 0xf9) control = [...b.subarray(at + 3, at + 7)];
      at = skip(at + 2);
    } else {
      assert.equal(b[at], 0x2c, 'an image, an extension or the trailer');
      blocks.push('image');
      const [x, y, w, h, packed] = [word(at + 1), word(at + 3), word(at + 5), word(at + 7), b[at + 9]!];
      const local = [...b.subarray(at + 10, at + 10 + table(packed))];
      const start = at + 10 + local.length;
      at = skip(start + 1);
      image = { x, y, w, h, interlace: (packed & 0x40) !== 0, palette: local.length ? local : global, data: [...b.subarray(start, at)] };
    }
  }
  assert.equal(at, b.length - 1, 'nothing after the trailer');
  return { width: word(6), height: word(8), global, blocks, control: { packed: control[0]!, delay: control[1]! | (control[2]! << 8), transparent: control[3]! }, image: image! };
}

/* --------------------------------------------------------------- APNG ---- */

const pngChunk = (type: string, data: number[]) => {
  const body = [...ascii(type), ...data];
  return [...be32(data.length), ...body, ...be32(zlib.crc32(new Uint8Array(body)))];
};
const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const PALETTE = GLOBAL;
const TRANSPARENCY = [0, 128, 255, 255];
const ihdr = (w: number, h: number) => pngChunk('IHDR', [...be32(w), ...be32(h), 8, 3, 0, 0, 0]);
/** Eight-bit palette scanlines, each with its filter byte. */
const pngData = (w: number, h: number, seed: number) => [...zlib.deflateSync(new Uint8Array(Array.from({ length: h }, (_, y) => [0, ...Array.from({ length: w }, (_, x) => (x + y + seed) % 4)]).flat()))];
interface PngFrame { x?: number; y?: number; w: number; h: number; num?: number; den?: number; dispose?: number; blend?: number }
const fctl = (seq: number, { x = 0, y = 0, w, h, num = 10, den = 100, dispose = 0, blend = 0 }: PngFrame) =>
  pngChunk('fcTL', [...be32(seq), ...be32(w), ...be32(h), ...be32(x), ...be32(y), ...be16(num), ...be16(den), dispose, blend]);
/** An APNG. With `plain`, the IDAT comes before the first fcTL and is a picture of its own, no frame. */
const apng = (frames: PngFrame[], { width = 4, height = 4, plain = false } = {}) => {
  let seq = 0;
  const parts = frames.flatMap((f, i) => {
    const control = fctl(seq++, f);
    const data = pngData(f.w, f.h, i);
    return [...control, ...(i === 0 && !plain ? pngChunk('IDAT', data) : pngChunk('fdAT', [...be32(seq++), ...data]))];
  });
  return new Uint8Array([
    ...SIGNATURE, ...ihdr(width, height), ...pngChunk('acTL', [...be32(frames.length), ...be32(0)]),
    ...pngChunk('PLTE', PALETTE), ...pngChunk('tRNS', TRANSPARENCY),
    ...pngChunk('tEXt', ascii(`Comment\0${SECRET}`)), ...pngChunk('eXIf', ascii(SECRET)),
    ...(plain ? pngChunk('IDAT', pngData(width, height, 3)) : []),
    ...parts, ...pngChunk('iTXt', ascii(`Comment\0\0\0\0\0${SECRET}`)), ...pngChunk('IEND', []),
  ]);
};
/** A PNG read back: its chunks in order, every CRC checked. */
function readPng(b: Uint8Array) {
  assert.deepEqual([...b.subarray(0, 8)], SIGNATURE);
  const chunks: { type: string; data: number[] }[] = [];
  for (let at = 8; at < b.length;) {
    const length = new DataView(b.buffer, b.byteOffset + at).getUint32(0);
    const body = b.subarray(at + 4, at + 8 + length);
    assert.equal(new DataView(b.buffer, b.byteOffset + at + 8 + length).getUint32(0), zlib.crc32(body), `the CRC of ${text(body, 0, 4)}`);
    chunks.push({ type: text(body, 0, 4), data: [...body.subarray(4)] });
    at += 12 + length;
  }
  return chunks;
}

/* ------------------------------------------------------ animated WebP ---- */

const chunk = (fourcc: string, data: number[]) => [...ascii(fourcc), ...le32(data.length), ...data, ...(data.length % 2 ? [0] : [])];
const riff = (chunks: number[][]) => {
  const body = [...ascii('WEBP'), ...chunks.flat()];
  return new Uint8Array([...ascii('RIFF'), ...le32(body.length), ...body]);
};
const vp8l = (w: number, h: number) => chunk('VP8L', [0x2f, ...le32((w - 1) | ((h - 1) << 14)), w, h]);
const vp8 = (w: number, h: number) => chunk('VP8 ', [0x10, 0x02, 0x00, 0x9d, 0x01, 0x2a, ...u16(w), ...u16(h), w, h]);
const alph = chunk('ALPH', [0, 1, 2]);
const vp8x = (w: number, h: number, flags: number) => chunk('VP8X', [flags, 0, 0, 0, ...u24(w - 1), ...u24(h - 1)]);
interface WebpFrame { x?: number; y?: number; w: number; h: number; ms?: number; noBlend?: boolean; dispose?: boolean; parts: number[][] }
const anmf = ({ x = 0, y = 0, w, h, ms = 100, noBlend, dispose, parts }: WebpFrame) =>
  chunk('ANMF', [...u24(x / 2), ...u24(y / 2), ...u24(w - 1), ...u24(h - 1), ...u24(ms), (noBlend ? 2 : 0) | (dispose ? 1 : 0), ...parts.flat()]);
const webpAnimation = (frames: WebpFrame[], width = 4, height = 4) => riff([
  vp8x(width, height, 0x3e), chunk('ICCP', ascii(SECRET)), chunk('ANIM', [255, 0, 0, 255, 3, 0]),
  ...frames.map(anmf), chunk('EXIF', ascii(SECRET)), chunk('XMP ', ascii(SECRET)), chunk('NOTE', ascii(SECRET)),
]);
/** The picture chunks of a WebP, by name. */
const chunksOf = (b: Uint8Array) => {
  const out: Record<string, number[]> = {};
  for (let at = 12; at < b.length;) {
    const size = new DataView(b.buffer, b.byteOffset + at + 4).getUint32(0, true);
    out[text(b, at, 4)] = [...chunk(text(b, at, 4), [...b.subarray(at + 8, at + 8 + size)])];
    at += 8 + size + (size % 2);
  }
  return out;
};

const nameOf = (part: number[]) => String.fromCharCode(...part.slice(0, 4));

/* -------------------------------------------------------------- cases ---- */

function moves(bytes: Uint8Array) {
  const split = splitMoving(bytes);
  assert.equal(split.kind, 'moves');
  return split as Extract<Split, { kind: 'moves' }>;
}
const facts = (split: ReturnType<typeof moves>) => split.frames.map(({ file: _file, ...rest }) => rest);
const noSecret = (split: ReturnType<typeof moves>) => { for (const f of split.frames) assert.ok(!text(f.file).includes(SECRET), '4. no comment, text, EXIF or other chunk'); };

const GIF_FRAMES: GifFrame[] = [
  { w: 4, h: 4, delay: 5 },
  { x: 1, y: 2, w: 3, h: 2, delay: 0, disposal: 2, transparent: 3 },
  { x: 2, w: 2, h: 3, delay: 1, disposal: 3, local: true },
  { w: 4, h: 4, delay: 2, disposal: 1, interlace: true },
  { w: 1, h: 1, delay: 300, disposal: 4 },
];

test('1. and 4. a GIF is split into whole one-image GIFs, each with its place, delay and disposal', () => {
  const split = moves(gif(GIF_FRAMES));
  assert.deepEqual([split.width, split.height], [4, 4]);
  const common = { over: true, type: 'image/gif' };
  assert.deepEqual(facts(split), [
    { x: 0, y: 0, width: 4, height: 4, ms: 50, after: 'keep', ...common },
    { x: 1, y: 2, width: 3, height: 2, ms: 100, after: 'clear', ...common },
    { x: 2, y: 0, width: 2, height: 3, ms: 100, after: 'restore', ...common },
    { x: 0, y: 0, width: 4, height: 4, ms: 20, after: 'keep', ...common },
    { x: 0, y: 0, width: 1, height: 1, ms: 3000, after: 'keep', ...common },
  ]);
  split.frames.forEach((frame, i) => {
    const was = GIF_FRAMES[i]!;
    const got = readGif(frame.file);
    assert.deepEqual([got.width, got.height], [was.w, was.h], `frame ${i}: its own size`);
    if (!was.local) assert.deepEqual(got.global, GLOBAL, `frame ${i}: the global colors`);
    assert.deepEqual(got.blocks, ['extension 249', 'image'], `frame ${i}: its graphic control and its image, no more`);
    assert.deepEqual(got.control, { packed: ((was.disposal ?? 0) << 2) | (was.transparent === undefined ? 0 : 1), delay: was.delay ?? 10, transparent: was.transparent ?? 0 }, `frame ${i}`);
    assert.deepEqual(got.image, { x: 0, y: 0, w: was.w, h: was.h, interlace: was.interlace ?? false, palette: was.local ? LOCAL : GLOBAL, data: pixelsOf(was, i) }, `frame ${i}`);
  });
  noSecret(split);
});

const PNG_FRAMES: PngFrame[] = [
  { w: 4, h: 4, num: 5, den: 100 },
  { x: 1, y: 2, w: 3, h: 2, num: 5, den: 0, dispose: 1, blend: 1 },
  { x: 2, w: 2, h: 3, num: 1, den: 10, dispose: 2, blend: 0 },
  { w: 4, h: 4, num: 50, den: 1000, dispose: 0, blend: 1 },
];

test('2. and 4. an APNG is split into whole PNGs, each with its place, delay, disposal and blend', () => {
  for (const plain of [false, true]) {
    const split = moves(apng(PNG_FRAMES, { plain }));
    assert.deepEqual([split.width, split.height], [4, 4]);
    const type = 'image/png';
    assert.deepEqual(facts(split), [
      { x: 0, y: 0, width: 4, height: 4, ms: 50, after: 'keep', over: false, type },
      { x: 1, y: 2, width: 3, height: 2, ms: 50, after: 'clear', over: true, type },
      { x: 2, y: 0, width: 2, height: 3, ms: 100, after: 'restore', over: false, type },
      { x: 0, y: 0, width: 4, height: 4, ms: 50, after: 'keep', over: true, type },
    ], plain ? 'an IDAT before the first fcTL is no frame' : 'the IDAT is the first frame');
    split.frames.forEach((frame, i) => {
      const was = PNG_FRAMES[i]!;
      const chunks = readPng(frame.file);
      assert.match(chunks.map((c) => c.type).join(' '), /^IHDR PLTE tRNS( IDAT)+ IEND$/, `frame ${i}`);
      assert.deepEqual(chunks[0]!.data, [...be32(was.w), ...be32(was.h), 8, 3, 0, 0, 0], `frame ${i}: its own size`);
      assert.deepEqual([chunks[1]!.data, chunks[2]!.data], [PALETTE, TRANSPARENCY]);
      assert.deepEqual(chunks.filter((c) => c.type === 'IDAT').flatMap((c) => c.data), pngData(was.w, was.h, i), `frame ${i}: its own data`);
    });
    noSecret(split);
  }
});

test('2. and 3. a delay is a whole number of milliseconds, and one under 20 is 100', () => {
  const png = moves(apng([[1, 3], [0, 100], [19, 1000], [1, 50]].map(([num, den]) => ({ w: 4, h: 4, num: num!, den: den! }))));
  assert.deepEqual(png.frames.map((f) => f.ms), [333, 100, 100, 20]);
  const webp = moves(webpAnimation([0, 19, 20].map((ms) => ({ w: 4, h: 4, ms, parts: [vp8l(4, 4)] }))));
  assert.deepEqual(webp.frames.map((f) => f.ms), [100, 100, 20]);
});

const WEBP_FRAMES: WebpFrame[] = [
  { w: 4, h: 4, ms: 40, noBlend: true, parts: [vp8l(4, 4)] },
  { x: 2, y: 0, w: 2, h: 3, ms: 100, dispose: true, parts: [alph, vp8(2, 3)] },
  { x: 0, y: 2, w: 3, h: 2, ms: 250, parts: [vp8(3, 2), chunk('NOTE', ascii(SECRET))] },
];

test('3. and 4. an animated WebP is split into whole still WebPs, each with its place, delay, disposal and blend', () => {
  const split = moves(webpAnimation(WEBP_FRAMES));
  assert.deepEqual([split.width, split.height], [4, 4]);
  const type = 'image/webp';
  assert.deepEqual(facts(split), [
    { x: 0, y: 0, width: 4, height: 4, ms: 40, after: 'keep', over: false, type },
    { x: 2, y: 0, width: 2, height: 3, ms: 100, after: 'clear', over: true, type },
    { x: 0, y: 2, width: 3, height: 2, ms: 250, after: 'keep', over: true, type },
  ]);
  split.frames.forEach((frame, i) => {
    const was = WEBP_FRAMES[i]!;
    assert.equal(text(frame.file, 0, 4) + text(frame.file, 8, 4), 'RIFFWEBP', `frame ${i}: a whole WebP`);
    assert.equal(new DataView(frame.file.buffer, frame.file.byteOffset + 4).getUint32(0, true), frame.file.length - 8, `frame ${i}: its RIFF length`);
    const got = chunksOf(frame.file);
    const names = Object.keys(got).join();
    /* A still picture: one picture chunk, with an extended header before it only where it is wanted, and the alpha it says. */
    const picture = was.parts.map(nameOf).find((n) => n === 'VP8 ' || n === 'VP8L');
    const wanted = was.parts.includes(alph) ? [`VP8X,ALPH,${picture}`] : [picture, `VP8X,${picture}`];
    assert.ok(wanted.includes(names), `frame ${i}: a still picture of ${wanted[0]}, not ${names}`);
    if (got['VP8X']) {
      assert.deepEqual(got['VP8X'], vp8x(was.w, was.h, was.parts.includes(alph) ? 0x10 : got['VP8X'][8]!), `frame ${i}: its own size`);
      assert.equal(got['VP8X'][8]! & ~0x10, 0, `frame ${i}: no flag but alpha`);
    }
    for (const part of was.parts) {
      const name = nameOf(part);
      if (name !== 'NOTE') assert.deepEqual(got[name], part, `frame ${i}: its own ${name}`);
    }
  });
  noSecret(split);
});

/** A file cut to `n` bytes. */
const head = (b: Uint8Array, n: number) => b.slice(0, n);
const two = [{ w: 4, h: 4 }, { w: 4, h: 4 }];
const twoWebp = two.map((f) => ({ ...f, parts: [vp8l(4, 4)] }));
const GIF = gif(two);
const APNG = apng(two);
const WEBP = webpAnimation(twoWebp);
/** Where the second frame's data starts, and a few bytes more. */
const intoSecond = { gif: GIF.length - 6, apng: text(APNG).indexOf('fdAT') + 12, webp: text(WEBP).indexOf('ANMF', text(WEBP).indexOf('ANMF') + 4) + 30 };

test('5. one frame, a still picture or a file of no known kind is still', () => {
  assert.equal(moves(GIF).frames.length, 2, 'two frames move, for comparison');
  const STILL: readonly (readonly [string, Uint8Array])[] = [
    ['a one-frame GIF', gif([{ w: 4, h: 4 }])],
    ['a one-frame APNG', apng([{ w: 4, h: 4 }])],
    ['a one-frame animated WebP', webpAnimation(twoWebp.slice(0, 1))],
    ['a still PNG', new Uint8Array([...SIGNATURE, ...ihdr(4, 4), ...pngChunk('PLTE', PALETTE), ...pngChunk('IDAT', pngData(4, 4, 0)), ...pngChunk('IEND', [])])],
    ['a still WebP', riff([vp8l(4, 4)])],
    ['a JPEG', new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, ...ascii('JFIF\0'), 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9])],
    ['bytes of no known kind', new Uint8Array(ascii('hello, this is not a picture at all'))],
    ['no bytes', new Uint8Array(0)],
  ];
  for (const [what, bytes] of STILL) assert.deepEqual(splitMoving(bytes), { kind: 'still' }, what);
});

test('5. two or more frames begun and the file cut short, or a canvas or a frame with a side of 0, is broken, and nothing throws', () => {
  for (const good of [GIF, APNG, WEBP]) assert.equal(moves(good).frames.length, 2, 'the whole file moves, for comparison');
  const BROKEN: readonly (readonly [string, Uint8Array])[] = [
    ['a GIF cut in its second frame', head(GIF, intoSecond.gif)],
    ['an APNG cut in its second frame', head(APNG, intoSecond.apng)],
    ['a WebP cut in its second frame', head(WEBP, intoSecond.webp)],
    ['a GIF of no width', gif(two, 0, 4)],
    ['an APNG of no height', apng(two, { height: 0 })],
    ['a GIF with a frame of no width', gif([{ w: 4, h: 4 }, { w: 0, h: 4 }])],
    ['an APNG with a frame of no height', apng([{ w: 4, h: 4 }, { w: 4, h: 0 }])],
  ];
  for (const [what, bytes] of BROKEN) assert.deepEqual(splitMoving(bytes), { kind: 'broken' }, what);
  assert.equal(moves(head(GIF, GIF.length - 1)).frames.length, 2, 'a GIF missing only its closing byte still moves');
  for (const good of [GIF, APNG, WEBP]) {
    for (let n = 0; n < good.length; n++) assert.doesNotThrow(() => splitMoving(head(good, n)), `cut to ${n}`);
    for (let at = 0; at < good.length; at++) {
      for (const value of [0, 1, 0x80, 0xff]) {
        const wild = good.slice();
        wild[at] = value;
        assert.doesNotThrow(() => splitMoving(wild), `byte ${at} = ${value}`);
      }
      /* A length that runs past the file, as a 32-bit number. */
      if (at + 4 <= good.length) {
        const wild = good.slice();
        wild.set([0xff, 0xff, 0xff, 0xff], at);
        assert.doesNotThrow(() => splitMoving(wild), `a wild length at ${at}`);
      }
    }
  }
});
