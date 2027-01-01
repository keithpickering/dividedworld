/** The corners of flash judging the acceptance tests leave open: the seam, the window's edge, red and swapping halves. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flashes, planMotion } from './motion.ts';

type Rgb = readonly [number, number, number];
const K: Rgb = [0, 0, 0];
const W: Rgb = [255, 255, 255];
const picture = (...colors: Rgb[]) => new Uint8ClampedArray(colors.flatMap((c) => [...c, 255]));
const solid = (c: Rgb) => picture(c, c, c, c);
const run = (colors: Rgb[], ms: number[]) => colors.map((c, i) => ({ ms: ms[i]!, cells: solid(c) }));

test('seven turns spanning exactly a second flash, and a millisecond more does not', () => {
  const colors = [K, W, K, W, K, W, K, W];
  const ms = (last: number) => [5000, 170, 170, 170, 170, 170, last, 5000];
  assert.equal(flashes(run(colors, ms(150))), true);
  assert.equal(flashes(run(colors, ms(151))), false);
});

test('turns either side of the loop seam are counted together', () => {
  /* Three turns at the end, the seam, three at the start: no second inside one pass holds seven. */
  const colors = [K, W, K, W, K, W, K, W];
  assert.equal(flashes(run(colors, [100, 100, 100, 5000, 100, 100, 100, 100])), true);
});

test('black and a red too dim to count do not flash', () => {
  assert.equal(flashes(run([K, [40, 0, 0]], [50, 50])), false);
  assert.equal(flashes(run([K, [150, 0, 0]], [50, 50])), true);
});

test('two halves that swap are one turn a frame', () => {
  const swap = (ms: number) => [{ ms, cells: picture(K, K, W, W) }, { ms, cells: picture(W, W, K, K) }];
  assert.equal(flashes(swap(300)), false);
  assert.equal(flashes(swap(50)), true);
});

test('no frames, one frame and frames of no time end', () => {
  assert.equal(flashes([]), false);
  assert.equal(flashes(run([W], [100])), false);
  assert.equal(flashes(run([W, W], [0, 0])), false);
});

test('a broken picture over the limits is held for its frames, not its size', () => {
  const held = planMotion(30_000_000, { kind: 'broken' });
  assert.ok(held.kind === 'held' && held.why.includes('could not be read'));
});
