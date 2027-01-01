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

const srgb = (light: number) => Math.round(255 * (light <= 0.0031308 ? 12.92 * light : 1.055 * light ** (1 / 2.4) - 0.055));
/** A color of these linear channels. */
const light = (r: number, g = r, b = g): Rgb => [srgb(r), srgb(g), srgb(b)];
/** Each color in turn, 50 ms each. */
const fast = (...colors: Rgb[]) => run(colors, colors.map(() => 50));
const strobe = (a: Rgb, b: Rgb) => flashes(fast(a, b));

test('a strobe that starts between its two levels flashes', () => {
  const swing = Array.from({ length: 20 }, (_, i) => light(i % 2 ? 0.39 : 0.21));
  assert.equal(flashes(fast(light(0.3), ...swing)), true);
});

test('a move of 0.11 turns and one of 0.09 does not; 0.7 is dark enough', () => {
  assert.equal(strobe(light(0.4), light(0.51)), true);
  assert.equal(strobe(light(0.4), light(0.49)), false);
  assert.equal(strobe(light(0.7), light(1)), true);
});

test('each channel weighs as it should', () => {
  assert.equal(strobe(light(0.2), light(0.2, 0.354, 0.2)), true, 'green by 0.11');
  assert.equal(strobe(light(0.2), light(0.62, 0.2, 0.2)), false, 'red by 0.089');
  assert.equal(strobe(light(0.2), light(0.2, 0.2, 1)), false, 'blue by 0.058');
});

test('a red counts from four fifths of the light', () => {
  assert.equal(strobe(light(0.14), light(0.5, 0.058)), true);
  assert.equal(strobe(light(0.14), light(0.5, 0.067)), false);
});

test('quarters that brighten one after another are all one way', () => {
  const lit = (n: number) => ({ ms: 100, cells: picture(...Array.from({ length: 32 }, (_, i) => (i < n * 8 ? W : K))) });
  const steps = (n: number) => ({ ms: 100, cells: picture(...Array.from({ length: 32 }, (_, i) => (i < n * 4 ? W : K))) });
  /* The last holds long, so the one fall at the seam stands alone. */
  assert.equal(flashes([lit(0), lit(1), lit(2), lit(3), { ...lit(4), ms: 5000 }]), false);
  /* Eight rises in under a second, but an eighth of the cells is not a quarter, and neither is a fifth. */
  assert.equal(flashes([0, 1, 2, 3, 4, 5, 6, 7, 8].map(steps)), false);
  /* A quarter lit again and again, put out a cell at a time: only rises ever reach a quarter, so no two are opposite. */
  const two = [[W, W], [K, W], [K, K]].map(([a, b]) => ({ ms: 40, cells: picture(a!, b!, K, K, K, K, K, K) }));
  assert.equal(flashes(two), false);
});

test('a fifth of the cells is not enough, and a dim red is', () => {
  const one = (c: Rgb) => ({ ms: 50, cells: picture(c, K, K, K, K) });
  assert.equal(flashes([one(K), one(W)]), false);
  assert.equal(strobe(light(0.02), light(0.09, 0)), true);
});

test('a dip is measured from the top of a stepped rise', () => {
  const dips = Array.from({ length: 5 }, () => [light(0.4), light(0.28)]).flat();
  assert.equal(flashes(fast(light(0.1), light(0.2), ...dips)), true);
});

test('a loop a little over a second is judged across its seam', () => {
  assert.equal(flashes(run([K, W, K, W, K, W, K, W], [50, 100, 100, 700, 50, 50, 50, 20])), true);
});
