/**
 * Hostile files for readMoving (docs/plans/2027-01-01-moving-avatars-plan.md, Task 1): lengths that lie about where a
 * chunk ends, a frame's own parts that reach into the next frame, and stated numbers far larger than the file.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readMoving } from './moving-avatar.ts';

const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const u24 = (n: number) => [n & 255, (n >> 8) & 255, (n >> 16) & 255];
const u32 = (n: number) => [...u24(n), (n >>> 24) & 255];
const chunk = (fourcc: string, data: number[]) => [...ascii(fourcc), ...u32(data.length), ...data, ...(data.length % 2 ? [0] : [])];
const riff = (chunks: number[][]) => {
  const body = [...ascii('WEBP'), ...chunks.flat()];
  return new Uint8Array([...ascii('RIFF'), ...u32(body.length), ...body]);
};
const vp8l = (w: number, h: number, extra = 1) => chunk('VP8L', [0x2f, ...u32((w - 1) | ((h - 1) << 14)), ...Array<number>(extra).fill(0)]);
const vp8x = (w: number, h: number, flags = 0x02) => chunk('VP8X', [flags, 0, 0, 0, ...u24(w - 1), ...u24(h - 1)]);
const anim = chunk('ANIM', [0, 0, 0, 0, 0, 0]);
const frameHead = (w: number, h: number, ms: number) => [...u24(0), ...u24(0), ...u24(w - 1), ...u24(h - 1), ...u24(ms), 0x02];
const anmf = (parts: number[] = vp8l(8, 6), { w = 8, h = 6, ms = 100 } = {}) => chunk('ANMF', [...frameHead(w, h, ms), ...parts]);
const file = (frames: number[][], header = vp8x(8, 6)) => riff([header, anim, ...frames]);
const why = (bytes: Uint8Array) => {
  const read = readMoving(bytes);
  assert.equal(read.ok, false);
  return read.ok ? '' : read.why;
};
/** A VP8L that states `size` bytes whatever it holds. */
const claiming = (size: number) => [...ascii('VP8L'), ...u32(size), ...vp8l(8, 6).slice(8)];

test('a part inside a frame ends by the frame\'s end, however much of the file lies past it', () => {
  const good = vp8l(8, 6).length - 8;
  // Into the next frame, but not past the file.
  assert.equal(why(file([anmf(claiming(good + 8)), anmf(), anmf()])), 'is cut short');
  // A length that wraps to something small in 32-bit arithmetic.
  for (const size of [0xffffffff, 0xfffffff8, 0x80000000]) assert.equal(why(file([anmf(claiming(size)), anmf()])), 'is cut short', `size ${size}`);
});

test('bytes in a frame too few to be a part are refused, and so is a pad byte carrying something', () => {
  assert.equal(why(file([anmf([...vp8l(8, 6), 1, 2, 3, 4]), anmf()])), 'has bytes outside its frames');
  const odd = vp8l(8, 6, 2);
  odd[odd.length - 1] = 7;
  assert.equal(why(file([anmf(odd), anmf()])), 'has a pad byte that is not zero');
  // The pad byte left out: the frame ends where the part's odd data does.
  assert.equal(why(file([anmf(vp8l(8, 6, 2).slice(0, -1)), anmf()])), 'is cut short');
});

test('stated numbers far larger than the file are read and refused', () => {
  const huge = 2 ** 24;
  assert.equal(why(file([anmf(), anmf()], vp8x(huge, huge))), 'has a first frame that does not fill it');
  assert.equal(why(file([anmf(vp8l(8, 6), { w: huge, h: huge }), anmf()], vp8x(huge, huge))), 'has a frame holding a picture of another size');
  assert.equal(why(file([anmf(vp8l(8, 6), { ms: huge - 1 }), anmf()])), 'runs for more than 60 seconds');
  assert.equal(why(file([anmf(), [...ascii('ANMF'), ...u32(0xffffffff), ...frameHead(8, 6, 100)]])), 'is cut short');
});

test('a header that lies about its length is said to be cut short', () => {
  assert.equal(why(riff([[...ascii('VP8X'), ...u32(0xffffffff), ...vp8x(8, 6).slice(8)]])), 'is cut short');
});

test('the 121st frame ends the reading, whatever follows it', () => {
  const frames = Array.from({ length: 121 }, () => anmf(vp8l(8, 6), { ms: 20 }));
  assert.equal(why(file([...frames, chunk('EXIF', [1, 2])])), 'has more than 120 frames');
});

test('what a file carries is said by name', () => {
  assert.equal(why(file([anmf(), anmf(), chunk('EXIF', [1, 2])])), 'carries metadata (EXIF), which an avatar is sent without');
  assert.equal(why(file([anmf([...vp8l(8, 6), ...chunk('NOTE', [1, 2])]), anmf()])), 'carries a part an avatar does not need (NOTE)');
  // A color profile's usual place, between the header and the animation chunk, and a chunk before the header.
  assert.equal(why(riff([vp8x(8, 6), chunk('ICCP', [1, 2]), anim, anmf(), anmf()])), 'carries a part an avatar does not need (ICCP)');
  assert.equal(why(riff([chunk('EXIF', [1, 2]), vp8x(8, 6), anim, anmf(), anmf()])), 'carries metadata (EXIF), which an avatar is sent without');
  assert.equal(why(riff([vp8x(8, 6), anmf(), anmf()])), 'does not loop forever on a clear background');
});

test('a header that says too little is refused in words as true of it as of one that says too much', () => {
  for (const flags of [0x00, 0x10, 0x0a]) assert.equal(why(file([anmf(), anmf()], vp8x(8, 6, flags))), 'has a header that does not say just that it moves', `flags ${flags}`);
});
