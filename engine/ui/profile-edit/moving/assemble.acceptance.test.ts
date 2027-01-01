/**
 * Acceptance for Task 3 of docs/plans/2027-01-01-moving-avatars-plan.md: the box that changed between two frames, and an
 * animated WebP put together from still ones, which the server's reading takes (cases 10 and 11).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assembleMoving, changedBox } from './assemble.ts';
import { readMoving } from '../../../rules/moving-avatar.ts';

const WIDTH = 10;
const HEIGHT = 8;
const blank = () => new Uint8ClampedArray(WIDTH * HEIGHT * 4).fill(100);
/** A copy with one channel of each of these pixels changed. */
const changed = (pixels: readonly (readonly [number, number])[], channel = 0) => {
  const out = blank();
  for (const [x, y] of pixels) out[(y * WIDTH + x) * 4 + channel]! += 1;
  return out;
};

test('10. the box is the smallest holding every changed pixel, from even x and y, and null where nothing changed', () => {
  const box = (pixels: readonly (readonly [number, number])[], channel?: number) => changedBox(blank(), changed(pixels, channel), WIDTH, HEIGHT);
  assert.deepEqual(box([[3, 5]]), { x: 2, y: 4, width: 2, height: 2 });
  assert.deepEqual(box([[2, 4]]), { x: 2, y: 4, width: 1, height: 1 });
  assert.deepEqual(box([[7, 1], [1, 6]]), { x: 0, y: 0, width: 8, height: 7 });
  assert.deepEqual(box([[9, 7]]), { x: 8, y: 6, width: 2, height: 2 });
  assert.deepEqual(box([[4, 2], [6, 2]], 3), { x: 4, y: 2, width: 3, height: 1 }, 'a change of alpha alone is a change');
  assert.equal(changedBox(blank(), blank(), WIDTH, HEIGHT), null);
});

/* ---- still WebPs, built byte by byte ---- */
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const u16 = (n: number) => [n & 255, (n >> 8) & 255];
const u24 = (n: number) => [...u16(n), (n >> 16) & 255];
const u32 = (n: number) => [...u24(n), (n >>> 24) & 255];
const chunk = (fourcc: string, data: number[]) => [...ascii(fourcc), ...u32(data.length), ...data, ...(data.length % 2 ? [0] : [])];
const riff = (chunks: number[][]) => {
  const body = [...ascii('WEBP'), ...chunks.flat()];
  return new Uint8Array([...ascii('RIFF'), ...u32(body.length), ...body]);
};
const vp8l = (w: number, h: number) => chunk('VP8L', [0x2f, ...u32((w - 1) | ((h - 1) << 14)), 0, 0]);
const vp8 = (w: number, h: number) => chunk('VP8 ', [0x10, 0x02, 0x00, 0x9d, 0x01, 0x2a, ...u16(w), ...u16(h), 0, 0]);
const vp8x = (w: number, h: number, flags: number) => chunk('VP8X', [flags, 0, 0, 0, ...u24(w - 1), ...u24(h - 1)]);
const iccp = chunk('ICCP', ascii('a color profile'));
const alph = chunk('ALPH', [0, 1, 2]);

const frame = (x: number, y: number, width: number, height: number, ms: number, file: Uint8Array) => ({ x, y, width, height, ms, file });

test('11. what is put together from still WebPs passes the server\'s reading, with the size, frames and time it was given', () => {
  const plain = assembleMoving({ width: 16, height: 12, frames: [frame(0, 0, 16, 12, 40, riff([vp8l(16, 12)])), frame(2, 4, 5, 3, 2000, riff([vp8(5, 3)]))] });
  assert.deepEqual(readMoving(plain), { ok: true, value: { width: 16, height: 12, frames: 2, ms: 2040 } });

  const withProfile = assembleMoving({
    width: 16, height: 12,
    frames: [
      frame(0, 0, 16, 12, 100, riff([vp8x(16, 12, 0x20), iccp, vp8l(16, 12)])),
      frame(0, 0, 7, 5, 30, riff([vp8x(7, 5, 0x30), iccp, alph, vp8(7, 5)])),
      frame(8, 6, 8, 6, 100, riff([vp8(8, 6)])),
    ],
  });
  assert.deepEqual(readMoving(withProfile), { ok: true, value: { width: 16, height: 12, frames: 3, ms: 230 } });
  assert.equal(withProfile[20], 0x12, 'the header says alpha');
});
