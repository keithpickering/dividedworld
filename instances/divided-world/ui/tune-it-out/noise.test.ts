/**
 * Tune It Out's snow (design section 4.1): a few frames of gray noise made once and cycled, never one for each frame of motion. Pure, no DOM.
 *
 *   node --experimental-strip-types --no-warnings=ExperimentalWarning --test instances/divided-world/ui/tune-it-out/noise.test.ts
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NOISE, noiseFrames } from './noise.ts';

test('there are a few opaque gray frames of the stated size, and no two are the same', () => {
  const frames = noiseFrames();
  assert.equal(frames.length, NOISE.count);
  for (const f of frames) {
    assert.equal(f.length, NOISE.w * NOISE.h * 4);
    for (let i = 0; i < f.length; i += 4 * 97) assert.deepEqual([f[i], f[i]], [f[i + 1], f[i + 2]], 'gray');
    for (let i = 3; i < f.length; i += 4 * 97) assert.equal(f[i], 255);
  }
  assert.equal(new Set(frames.map((f) => f.slice(0, 64).join(','))).size, frames.length);
});

test('the frames are made once: asking again answers the same ones', () => {
  assert.equal(noiseFrames(), noiseFrames());
  assert.equal(noiseFrames()[0], noiseFrames()[0]);
});

test('the snow is mostly mid-range, with dark and bright specks both, so it reads as snow and not a flat gray', () => {
  const f = noiseFrames()[0]!;
  let dark = 0; let bright = 0;
  for (let i = 0; i < f.length; i += 4) { if (f[i]! < 40) dark += 1; if (f[i]! > 215) bright += 1; }
  assert.ok(dark > 100 && bright > 100, `${dark} dark, ${bright} bright`);
});
