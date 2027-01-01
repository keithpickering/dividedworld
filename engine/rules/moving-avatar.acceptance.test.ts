/**
 * Acceptance for Task 1 of docs/plans/2027-01-01-moving-avatars-plan.md: the names that pair a still with the file that
 * moves, and readMoving, which accepts a moving file only when every byte is accounted for (cases 1 and 2).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MOVING, movesName, movingOf, readMoving } from './moving-avatar.ts';

/* ---- animated WebP files, built byte by byte ---- */
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const u16 = (n: number) => [n & 255, (n >> 8) & 255];
const u24 = (n: number) => [...u16(n), (n >> 16) & 255];
const u32 = (n: number) => [...u24(n), (n >>> 24) & 255];
const chunk = (fourcc: string, data: number[]) => [...ascii(fourcc), ...u32(data.length), ...data, ...(data.length % 2 ? [0] : [])];
const riff = (chunks: number[][], kind = 'WEBP') => {
  const body = [...ascii(kind), ...chunks.flat()];
  return new Uint8Array([...ascii('RIFF'), ...u32(body.length), ...body]);
};
const vp8l = (w: number, h: number, extra = 1) => chunk('VP8L', [0x2f, ...u32((w - 1) | ((h - 1) << 14)), ...Array<number>(extra).fill(0)]);
const vp8 = (w: number, h: number, tag = 0x10) => chunk('VP8 ', [tag, 0x02, 0x00, 0x9d, 0x01, 0x2a, ...u16(w), ...u16(h), 0, 0]);
const alph = (data = [0, 1, 2]) => chunk('ALPH', data);
const vp8x = (w: number, h: number, flags = 0x02, reserved = [0, 0, 0]) => chunk('VP8X', [flags, ...reserved, ...u24(w - 1), ...u24(h - 1)]);
const anim = (data = [0, 0, 0, 0, 0, 0]) => chunk('ANIM', data);
interface Anmf { x?: number; y?: number; w?: number; h?: number; ms?: number; flags?: number; parts?: number[][] }
/** An ANMF: x and y halved, width and height less one, the duration, the flags, then the frame's own chunks. */
const anmf = ({ x = 0, y = 0, w = 8, h = 6, ms = 100, flags = 0x02, parts }: Anmf = {}) =>
  chunk('ANMF', [...u24(x / 2), ...u24(y / 2), ...u24(w - 1), ...u24(h - 1), ...u24(ms), flags, ...(parts ?? [vp8l(w, h)]).flat()]);
/** A file of an 8 by 6 canvas: the header, the animation chunk, the frames. */
const moving = (frames: number[][] = [anmf(), anmf({ ms: 50 })], { flags = 0x02, header = vp8x(8, 6, flags), animation = anim() } = {}) =>
  riff([header, animation, ...frames]);
const alpha = (frames: number[][]) => moving(frames, { flags: 0x12 });
/** A good first frame, then the one under test. */
const second = (f: Anmf, flags = 0x02) => moving([anmf(), anmf(f)], { flags });

const good = moving();
const patched = (bytes: Uint8Array, at: number, value: number) => { const out = bytes.slice(); out[at] = value; return out; };
const many = (n: number, ms = 20) => moving(Array.from({ length: n }, () => anmf({ ms })));

test('the names: a still that moves ends .moves.webp, and the file that moves follows from it', () => {
  assert.deepEqual(MOVING, { frames: 120, ms: 60_000, shortest: 20, square: { side: 192, bytes: 200_000 }, portrait: { width: [256, 320], ratio: [1, 2], bytes: 400_000 } });
  assert.equal(movesName('a.webp'), 'a.moves.webp');
  assert.equal(movingOf('a.moves.webp'), 'a.moving.webp');
  assert.equal(movingOf('https://x.test/storage/v1/object/public/avatars/a.moves.webp'), 'https://x.test/storage/v1/object/public/avatars/a.moving.webp');
  for (const other of [null, '', 'a.webp', 'a.moving.webp', 'a.moves.png', 'a.moves.webp.bak', 'https://x.test/a.webp']) assert.equal(movingOf(other), null, String(other));
});

test('1. a file of a header, an animation chunk and 2 to 120 frames is taken, and read for its size, frames and time', () => {
  const read = (frames: number, ms: number) => ({ ok: true, value: { width: 8, height: 6, frames, ms } });
  assert.deepEqual(readMoving(good), read(2, 150));
  assert.deepEqual(readMoving(many(120)), read(120, 2400));
  assert.deepEqual(readMoving(moving([anmf({ ms: 30_000 }), anmf({ ms: 30_000 })])), read(2, 60_000), 'just 60 seconds');
  assert.deepEqual(readMoving(second({ ms: 20 })), read(2, 120), 'just 20 ms');
  assert.deepEqual(readMoving(second({ x: 2, y: 4, w: 6, h: 2 })), read(2, 200), 'a smaller frame at an offset');
  assert.deepEqual(readMoving(second({ parts: [vp8(8, 6)] })), read(2, 200), 'a lossy frame');
  assert.deepEqual(readMoving(alpha([anmf({ parts: [alph(), vp8(8, 6)] }), anmf({ parts: [vp8(8, 6)] }), anmf()])), read(3, 300), 'alpha where the header says so, odd-sized and padded');
});

/** A VP8L of even size carries a pad byte of its own when its data is odd: 5 bytes of header and 2 of body. */
const oddPicture = anmf({ parts: [vp8l(8, 6, 2)] });
const padFilled = (() => { const file = moving([anmf(), oddPicture]); return patched(file, file.length - 1, 7); })();

const REFUSED: readonly (readonly [string, Uint8Array])[] = [
  ['not a RIFF', patched(good, 3, 'X'.charCodeAt(0))],
  ['a RIFF of another kind', riff([vp8x(8, 6), anim(), anmf(), anmf()], 'WAVE')],
  ['a PNG', new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...Array<number>(60).fill(0)])],
  ['a byte after the file', new Uint8Array([...good, 0])],
  ['a RIFF length short of the file', patched(good, 4, good[4]! - 2)],
  ['a pad byte that is not zero', padFilled],
  ['no VP8X', riff([anim(), anmf(), anmf()])],
  ['VP8X not first', riff([anim(), vp8x(8, 6), anmf(), anmf()])],
  ['a second VP8X', moving([vp8x(8, 6), anmf(), anmf()])],
  ['a VP8X of another size', moving(undefined, { header: chunk('VP8X', [0x02, 0, 0, 0, ...u24(7), ...u24(5), 0, 0]) })],
  ...[0x00, 0x01, 0x03, 0x06, 0x0a, 0x10, 0x22, 0x42, 0x82].map((f) => [`header flags ${f}`, moving(undefined, { flags: f })] as const),
  ...[0, 1, 2].map((i) => [`header reserved byte ${i}`, moving(undefined, { header: vp8x(8, 6, 0x02, [0, 1, 2].map((j) => Number(i === j))) })] as const),
  ['no ANIM', riff([vp8x(8, 6), anmf(), anmf()])],
  ['a second ANIM', moving([anim(), anmf(), anmf()])],
  ['an ANIM with a background color', moving(undefined, { animation: anim([255, 0, 0, 0, 0, 0]) })],
  ['an ANIM that does not loop for ever', moving(undefined, { animation: anim([0, 0, 0, 0, 1, 0]) })],
  ['an ANIM of another size', moving(undefined, { animation: anim([0, 0, 0, 0, 0, 0, 0, 0]) })],
  ...['EXIF', 'XMP ', 'ICCP', 'NOTE'].flatMap((name) => [
    [`${name} at the top`, moving([anmf(), anmf(), chunk(name, ascii('GPS 51.5N '))])] as const,
    [`${name} between frames`, moving([anmf(), chunk(name, ascii('GPS 51.5N ')), anmf()])] as const,
    [`${name} inside a frame`, second({ parts: [vp8l(8, 6), chunk(name, ascii('GPS 51.5N '))] })] as const,
  ]),
  ['a still picture at the top', moving([vp8l(8, 6), anmf(), anmf()])],
  ['a still picture after the frames', moving([anmf(), anmf(), vp8l(8, 6)])],
  ['a frame past the right edge', second({ x: 2 })],
  ['a frame past the bottom edge', second({ y: 2 })],
  ['a first frame short of the canvas', moving([anmf({ w: 6 }), anmf()])],
  ['a first frame off the corner', moving([anmf({ x: 2, w: 6 }), anmf()])],
  ['a frame of 19 ms', second({ ms: 19 })],
  ['a frame of no time', second({ ms: 0 })],
  ...[0x00, 0x01, 0x03, 0x06, 0x82].map((flags) => [`frame flags ${flags}`, second({ flags })] as const),
  ['a picture narrower than its frame', second({ parts: [vp8l(6, 6)] })],
  ['a lossy picture shorter than its frame', second({ parts: [vp8(8, 4)] })],
  ['two pictures in a frame', second({ parts: [vp8l(8, 6), vp8l(8, 6)] })],
  ['no picture in a frame', second({ parts: [] })],
  ['alpha the header does not say', second({ parts: [alph(), vp8(8, 6)] })],
  ['two alphas', second({ parts: [alph(), alph(), vp8(8, 6)] }, 0x12)],
  ['an empty alpha', second({ parts: [alph([]), vp8(8, 6)] }, 0x12)],
  ['alpha after its picture', second({ parts: [vp8(8, 6), alph()] }, 0x12)],
  ['alpha beside a lossless picture', second({ parts: [alph(), vp8l(8, 6)] }, 0x12)],
  ['alpha with no picture', second({ parts: [alph()] }, 0x12)],
  ['a lossy picture that is not a key frame', second({ parts: [vp8(8, 6, 0x11)] })],
  ['one frame', many(1)],
  ['no frame', many(0)],
  ['121 frames', many(121)],
  ['more than 60,000 ms', moving([anmf({ ms: 30_000 }), anmf({ ms: 30_001 })])],
];

test('2. it refuses, each with a why, everything else', () => {
  assert.equal(readMoving(good).ok, true, 'the good file, for comparison');
  for (const [what, bytes] of REFUSED) {
    const read = readMoving(bytes);
    assert.equal(read.ok, false, what);
    assert.ok(!read.ok && typeof read.why === 'string' && read.why.length > 0, `${what}: says why`);
  }
});

/** The file cut to `n` bytes, with the RIFF length rewritten to agree. */
const cut = (bytes: Uint8Array, n: number) => {
  const out = bytes.slice(0, n);
  if (n >= 8) out.set(u32(n - 8), 4);
  return out;
};

test('2. a file cut short anywhere is refused, and no bytes make it throw', () => {
  assert.equal(readMoving(good).ok, true, 'the good file, for comparison');
  /* Every chunk of `good` is even-sized, so no cut leaves a whole file that only lacks a pad byte. */
  for (let n = 0; n < good.length; n++) {
    assert.equal(readMoving(good.slice(0, n)).ok, false, `cut to ${n}`);
    assert.equal(readMoving(cut(good, n)).ok, false, `cut to ${n}, the RIFF length agreeing`);
  }
  /* A size that runs past the file, the largest included: no throw, no walk backward. */
  for (let at = 12; at + 4 <= good.length; at++) {
    for (const size of [0xffffffff, 0xfffffff8, 0x80000000, 0x7fffffff]) {
      const wild = good.slice();
      wild.set(u32(size), at);
      assert.doesNotThrow(() => readMoving(wild), `size ${size} written at ${at}`);
    }
  }
  for (let at = 0; at < good.length; at++) for (const value of [0, 1, 0x80, 0xff]) assert.doesNotThrow(() => readMoving(patched(good, at, value)), `byte ${at} = ${value}`);
});
