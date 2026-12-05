/**
 * The haze's numbers and its source (the glass look plan, Task 1). jsdom has no WebGL, so what is held here is what can be: the
 * numbers the shader is given for a layer, and the source text of its last statement, which is the cap the contrast guard trusts
 * (tools/check-glass-contrast.mjs composites each layer's alpha as its recipe opacity times `max`). What the pixels look like is
 * e2e/air.spec.ts's.
 */
import assert from 'node:assert/strict';
import { describe, test as it } from 'node:test';
import type { FieldLayer } from '../types.ts';
import { HAZE_FRAGMENT, HAZE_VERTEX, hazeUniforms } from './haze.ts';

const layer: FieldLayer = {
  kind: 'sharp', lit: 'floor', scale: [2, 3], seed: 1, cut: [0.3, 0.8], reach: 0.5, base: 0.1, max: 0.6, drift: { seconds: 30, travel: 100 },
};

describe('hazeUniforms', () => {
  const u = hazeUniforms(layer, { width: 1440, height: 900 }, { width: 2000, height: 1250 });

  it('gives the raster\'s pixels and the noise\'s frequency across the size drawn, in cycles for each 1000px', () => {
    assert.deepEqual(u.res, [2000, 1250]);
    assert.ok(Math.abs(u.freq[0]! - 2.88) < 1e-6);
    assert.ok(Math.abs(u.freq[1]! - 2.7) < 1e-6);
  });

  it('gives the cut, the reach, the base and the cap as the layer has them', () => {
    assert.deepEqual([u.cut, u.reach, u.base, u.max], [[0.3, 0.8], 0.5, 0.1, 0.6]);
  });

  it('says which kind and which light as numbers, and leans a floor layer\'s relief down and a top layer\'s up', () => {
    assert.deepEqual([u.sharp, u.floor, u.lean], [1, 1, -1]);
    const top = hazeUniforms({ ...layer, kind: 'soft', lit: 'top' }, { width: 1440, height: 900 }, { width: 2000, height: 1250 });
    assert.deepEqual([top.sharp, top.floor, top.lean], [0, 0, 1]);
  });

  it('turns the seed into one offset for the noise, the same each time and not the same for another seed', () => {
    const again = hazeUniforms(layer, { width: 1440, height: 900 }, { width: 2000, height: 1250 });
    assert.deepEqual(again.seed, u.seed);
    assert.notDeepEqual(hazeUniforms({ ...layer, seed: 2 }, { width: 1440, height: 900 }, { width: 2000, height: 1250 }).seed, u.seed);
    assert.ok(Math.abs(u.seed[0]! - 48.3122) < 1e-3);
  });
});

describe('the haze\'s source', () => {
  const body = (HAZE_FRAGMENT.slice(HAZE_FRAGMENT.indexOf('void main')).match(/\{([\s\S]*)\}\s*$/)?.[1] ?? '').trim();
  const statements = body.split(';').map((s) => s.trim()).filter(Boolean);

  it('is GLSL ES 1.00, with a vertex shader of its own', () => {
    assert.match(HAZE_FRAGMENT, /precision highp float/);
    assert.match(HAZE_FRAGMENT, /void main/);
    assert.match(HAZE_VERTEX, /gl_Position/);
  });

  it('ends by clamping the alpha to the max uniform: the cap is what the guard trusts', () => {
    const last = statements[statements.length - 1] ?? '';
    assert.match(last, /^gl_FragColor\s*=/);
    assert.match(last, /min\(\s*u_max\s*,/);
    assert.match(HAZE_FRAGMENT, /uniform float u_max/);
  });

  it('scales the dither by the light, so the air past `reach` is exactly 0', () => {
    /* The dither sits inside the parentheses `light` multiplies; added outside them it would put alpha on clear air. */
    assert.match(body, /float a = light \* \([^;]*hash\([^;]*\);/);
  });

  it('writes no color of its own: white, premultiplied by the alpha, so the layer\'s color is its recipe\'s', () => {
    assert.doesNotMatch(HAZE_FRAGMENT, /vec3\(\s*\.\d|vec3\(\s*0\.\d/);
  });

  it('has no time uniform and no pointer: it draws once, from its seed', () => {
    assert.doesNotMatch(HAZE_FRAGMENT, /u_time|u_pointer|uniform float T\b/);
  });
});
