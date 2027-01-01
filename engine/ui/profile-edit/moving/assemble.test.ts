/** What the acceptance tests leave open in putting a moving file together: the bytes of each frame and the alpha flag. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assembleMoving, changedBox } from './assemble.ts';
import { readMoving } from '../../../rules/moving-avatar.ts';

const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const u32 = (n: number) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];
const chunk = (k: string, data: number[]) => [...ascii(k), ...u32(data.length), ...data, ...(data.length % 2 ? [0] : [])];
const riff = (...chunks: number[][]) => new Uint8Array([...ascii('RIFF'), ...u32(chunks.flat().length + 4), ...ascii('WEBP'), ...chunks.flat()]);
const vp8l = (alpha: boolean) => chunk('VP8L', [0x2f, ...u32(3 | (3 << 14) | (alpha ? 1 << 28 : 0))]);
const two = (a: Uint8Array, b = a) => assembleMoving({ width: 4, height: 4, frames: [{ x: 0, y: 0, width: 4, height: 4, ms: 70_000 % 60_000, file: a }, { x: 2, y: 2, width: 4, height: 4, ms: 20, file: b }] });

test('the header says alpha only where a picture has it', () => {
  assert.equal(two(riff(vp8l(false)))[20], 0x02);
  assert.equal(two(riff(vp8l(false)), riff(vp8l(true)))[20], 0x12);
  /* The bits beside the alpha bit are the height's. */
  assert.equal(two(riff(chunk('VP8L', [0x2f, ...u32(3 | (1999 << 14))])))[20], 0x02);
});

test('each frame lies where it was put, odd parts are padded, and an alpha part beside a lossless picture is dropped', () => {
  const out = assembleMoving({ width: 8, height: 8, frames: [
    { x: 0, y: 0, width: 4, height: 4, ms: 300, file: riff(chunk('ALPH', [1]), vp8l(false)) },
    { x: 4, y: 2, width: 4, height: 4, ms: 20, file: riff(vp8l(false)) },
  ] });
  const second = String.fromCharCode(...out).lastIndexOf('ANMF');
  assert.deepEqual([...out.subarray(second + 8, second + 24)], [2, 0, 0, 1, 0, 0, 3, 0, 0, 3, 0, 0, 20, 0, 0, 2]);
  assert.equal(String.fromCharCode(...out).includes('ALPH'), false);
  assert.equal(out.length % 2, 0);
  assert.equal(out[20], 0x02);
});

test('a changed box on odd edges stays inside the picture', () => {
  const before = new Uint8ClampedArray(3 * 3 * 4);
  const after = before.slice();
  after[(2 * 3 + 2) * 4 + 2] = 1;
  assert.deepEqual(changedBox(before, after, 3, 3), { x: 2, y: 2, width: 1, height: 1 });
  after[3] = 1;
  assert.deepEqual(changedBox(before, after, 3, 3), { x: 0, y: 0, width: 3, height: 3 });
});

test('two frames read back as two', () => {
  assert.equal(readMoving(assembleMoving({ width: 4, height: 4, frames: [
    { x: 0, y: 0, width: 4, height: 4, ms: 100, file: riff(vp8l(false)) }, { x: 0, y: 0, width: 4, height: 4, ms: 100, file: riff(vp8l(false)) },
  ] })).ok, true);
});

test('an alpha part goes in with its lossy picture', () => {
  const lossy = riff(chunk('ALPH', [7, 8, 9]), chunk('VP8 ', [0x10, 0x02, 0x00, 0x9d, 0x01, 0x2a, 4, 0, 4, 0]));
  const out = assembleMoving({ width: 4, height: 4, frames: [0, 1].map(() => ({ x: 0, y: 0, width: 4, height: 4, ms: 100, file: lossy })) });
  assert.ok(String.fromCharCode(...out).includes(String.fromCharCode(...chunk('ALPH', [7, 8, 9]))));
  assert.equal(readMoving(out).ok, true);
});

test('a change in any one channel is a change', () => {
  for (const channel of [0, 1, 2, 3]) {
    const after = new Uint8ClampedArray(2 * 2 * 4);
    after[channel] = 1;
    assert.deepEqual(changedBox(new Uint8ClampedArray(16), after, 2, 2), { x: 0, y: 0, width: 1, height: 1 }, `channel ${channel}`);
  }
});
