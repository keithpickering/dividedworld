/**
 * The tint's arithmetic (docs/plans/2026-12-05-present-renders-design.md, section 2; docs/research/2026-12-05-present-renders/present.py `composite`).
 * Every expected number is worked out by hand in the comment beside it, in linear light (lin(128/255) = 0.215861, lin(64/255) = 0.051269), then
 * rounded to sRGB 8 bits; none is read from the code. A pixel is [r, g, b, a] in 0..255.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tintPixels } from './tint.ts';

type Px = [number, number, number, number];
const layer = (...p: Px[]) => new Uint8ClampedArray(p.flat());
const CLEAR: Px = [0, 0, 0, 0];
const BLACK: Px = [0, 0, 0, 255];
const near = (got: ArrayLike<number>, want: number[], tol = 1) => {
  assert.equal(got.length, want.length);
  for (let i = 0; i < want.length; i++) assert.ok(Math.abs(got[i]! - want[i]!) <= tol, `channel ${i}: got ${got[i]}, want ${want[i]} (all: ${Array.from(got)})`);
};

test('paper alone: color x exposure x paper, in linear light, then clamped, opaque', () => {
  // red: min(1, 1 x 2 x 0.215861) = 0.431721 -> sRGB 175.56 -> 176; green and blue: lin(0) = 0 -> 0
  const out = tintPixels(layer([128, 128, 128, 255]), layer(CLEAR), layer(BLACK), null, { paper: '#ff0000', ribbon: '#ffffff' }, 2);
  near(out, [176, 0, 0, 255]);
});

test('an opaque ribbon over opaque paper takes the ribbon tint alone', () => {
  // ribbon #ff0000 at gray 128: 1 x 2 x 0.215861 -> 176 in red, 0 elsewhere; the paper (#00ff00 at 255) must not show
  const out = tintPixels(layer([255, 255, 255, 255]), layer([128, 128, 128, 255]), layer(BLACK), null, { paper: '#00ff00', ribbon: '#ff0000' }, 2);
  near(out, [176, 0, 0, 255]);
});

test('half ribbon alpha is the premultiplied mix, written out as straight alpha', () => {
  // over opaque paper (#0000ff at gray 128): red = ribbon 2 x 0.051269 x 0.501961 = 0.051472 -> 64.13 -> 64;
  // blue = (1 - 0.501961) x 2 x 0.215861 = 0.215023 -> 127.77 -> 128; the alpha stays 255
  near(tintPixels(layer([128, 128, 128, 255]), layer([64, 64, 64, 128]), layer(BLACK), null, { paper: '#0000ff', ribbon: '#ff0000' }, 2), [64, 0, 128, 255]);
  // over clear paper the same ribbon is alone: p = 0.051472, a = 0.501961, straight = 0.102539 -> sRGB 90.13 -> 90, alpha 128
  near(tintPixels(layer(CLEAR), layer([64, 64, 64, 128]), layer(BLACK), null, { paper: '#0000ff', ribbon: '#ff0000' }, 2), [90, 0, 0, 128]);
});

test('a shine pixel adds its linear value to every channel', () => {
  // red: 0.431721 + 0.215861 = 0.647582 -> sRGB 210.45 -> 210; green and blue: 0 + 0.215861 -> 128
  near(tintPixels(layer([128, 128, 128, 255]), layer(CLEAR), layer([128, 128, 128, 255]), null, { paper: '#ff0000', ribbon: '#ffffff' }, 2), [210, 128, 128, 255]);
});

test('a pixel clear in every layer stays clear', () => {
  const out = tintPixels(layer(CLEAR), layer(CLEAR), layer(CLEAR), layer(CLEAR), { paper: '#ff0000', ribbon: '#ffffff' }, 2);
  assert.equal(out[3], 0);
});

test('an inside-layer pixel at alpha 1 passes through untinted, with the exposure applied', () => {
  // paper #ff0000 would give green 0; the inside at gray 128 covers it: 2 x 0.215861 = 0.431721 -> 176 in every channel
  near(tintPixels(layer([255, 255, 255, 255]), layer(CLEAR), layer(BLACK), layer([128, 128, 128, 255]), { paper: '#ff0000', ribbon: '#ffffff' }, 2), [176, 176, 176, 255]);
});

test('an inside pixel at half alpha is the premultiplied mix with the tinted paper under it', () => {
  // paper #ff0000 at 255: (2, 0, 0); inside 0.431721 x 0.501961 = 0.216706 over it at (1 - 0.501961) x paper:
  // red 2 x 0.498039 + 0.216706 = 1.21 -> 1 -> 255; green and blue 0 + 0.216706 -> sRGB 128.23 -> 128
  near(tintPixels(layer([255, 255, 255, 255]), layer(CLEAR), layer(BLACK), layer([128, 128, 128, 128]), { paper: '#ff0000', ribbon: '#ffffff' }, 2), [255, 128, 128, 255]);
});

test('a ribbon over the inside covers it, and the inside layer may be absent', () => {
  // opaque ribbon #ff0000 at 128 over an opaque inside: the ribbon alone, 176
  near(tintPixels(layer([255, 255, 255, 255]), layer([128, 128, 128, 255]), layer(BLACK), layer([255, 255, 255, 255]), { paper: '#00ff00', ribbon: '#ff0000' }, 2), [176, 0, 0, 255]);
});

test('it handles many pixels and returns a new array of the same size, leaving its inputs alone', () => {
  const paper = layer([128, 128, 128, 255], [128, 128, 128, 255], CLEAR);
  const before = Array.from(paper);
  const out = tintPixels(paper, layer(CLEAR, CLEAR, CLEAR), layer(BLACK, BLACK, BLACK), null, { paper: '#ff0000', ribbon: '#ffffff' }, 2);
  assert.equal(out.length, 12);
  assert.deepEqual(Array.from(paper), before);
  near(out.slice(4, 8), [176, 0, 0, 255]);
  assert.equal(out[11], 0);
});

test('layers of different sizes are refused', () => {
  assert.throws(() => tintPixels(layer(CLEAR), layer(CLEAR, CLEAR), layer(CLEAR), null, { paper: '#ff0000', ribbon: '#ffffff' }, 2), /size/);
});
