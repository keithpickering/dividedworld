/**
 * Acceptance: the bubble tile (suds-mass plan, Task 1). Through bubbles.ts only; the spec's bounds, nothing more.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BUBBLE_PX, TILE_PX, bubbleTile, type BubbleTile } from './bubbles.ts';

/** The tile as plain numbers, copied, so a later call cannot change what was read. */
const snapshot = (t: BubbleTile) => ({ size: t.size, wall: Array.from(t.wall), own: Array.from(t.own), nx: Array.from(t.nx), ny: Array.from(t.ny) });

test('the tile is Math.round(TILE_PX * density) texels a side, and each array holds size * size values', () => {
  assert.equal(TILE_PX, 160);
  assert.equal(BUBBLE_PX, 7);
  for (const density of [1, 1.5, 2]) {
    const t = bubbleTile(density);
    const size = Math.round(TILE_PX * density);
    assert.equal(t.size, size, `size at density ${density}`);
    for (const a of [t.wall, t.own, t.nx, t.ny]) {
      assert.ok(a instanceof Float32Array);
      assert.equal(a.length, size * size, `length at density ${density}`);
    }
  }
});

test('every wall is from 0 to 1, every own from 0 to 1, and no lean is longer than 1', () => {
  for (const density of [1, 2]) {
    const t = bubbleTile(density);
    for (let i = 0; i < t.size * t.size; i++) {
      const w = t.wall[i]!, o = t.own[i]!, nx = t.nx[i]!, ny = t.ny[i]!;
      assert.ok(w >= 0 && w <= 1, `wall ${w} at ${i}, density ${density}`);
      assert.ok(o >= 0 && o <= 1, `own ${o} at ${i}, density ${density}`);
      assert.ok(nx * nx + ny * ny <= 1.0001, `lean ${nx}, ${ny} at ${i}, density ${density}`);
    }
  }
});

test('the same density gives the same object again, and another density leaves the first tile as it was', () => {
  const a = bubbleTile(1);
  const before = snapshot(a);
  assert.equal(bubbleTile(1), a);
  const b = bubbleTile(2);
  assert.notEqual(b, a);
  assert.deepEqual(snapshot(a), before);
  assert.equal(bubbleTile(1), a);
  assert.equal(bubbleTile(2), b);
  assert.deepEqual(snapshot(a), before);
});

test('texels side by side or one above the other, the edges wrapping, that are both under 0.02 wall are one bubble', () => {
  for (const density of [1, 2]) {
    const t = bubbleTile(density), n = t.size;
    let pairs = 0;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const k = j * n + i;
        if (t.wall[k]! >= 0.02) continue;
        const right = j * n + ((i + 1) % n), below = ((j + 1) % n) * n + i;
        if (t.wall[right]! < 0.02) { pairs++; assert.equal(t.own[right], t.own[k], `beside, texel (${i}, ${j}), density ${density}`); }
        if (t.wall[below]! < 0.02) { pairs++; assert.equal(t.own[below], t.own[k], `above, texel (${i}, ${j}), density ${density}`); }
      }
    }
    assert.ok(pairs > n, `the inside of bubbles is most of the tile (pairs ${pairs}, density ${density})`);
  }
});

test('at density 1 the texels well inside a bubble hold between 300 and 560 different bubble numbers', () => {
  const t = bubbleTile(1);
  const seen = new Set<number>();
  for (let i = 0; i < t.size * t.size; i++) if (t.wall[i]! < 0.02) seen.add(t.own[i]!);
  assert.ok(seen.size >= 300 && seen.size <= 560, `${seen.size} different own values`);
});

test('at density 1 between 10% and 60% of the texels are over 0.5 wall', () => {
  const t = bubbleTile(1);
  let over = 0;
  for (let i = 0; i < t.size * t.size; i++) if (t.wall[i]! > 0.5) over++;
  const share = over / (t.size * t.size);
  assert.ok(share >= 0.1 && share <= 0.6, `share ${share}`);
});

test('at density 1 the domes lean further on the wall than well inside a bubble', () => {
  const t = bubbleTile(1);
  let onSum = 0, onN = 0, inSum = 0, inN = 0;
  for (let i = 0; i < t.size * t.size; i++) {
    const len = Math.sqrt(t.nx[i]! * t.nx[i]! + t.ny[i]! * t.ny[i]!);
    if (t.wall[i]! > 0.9) { onSum += len; onN++; } else if (t.wall[i]! < 0.02) { inSum += len; inN++; }
  }
  assert.ok(onN > 0 && inN > 0, `texels on the wall ${onN}, well inside ${inN}`);
  assert.ok(onSum / onN > inSum / inN, `on the wall ${onSum / onN}, inside ${inSum / inN}`);
});

test('the tile never reads Math.random', () => {
  const real = Math.random;
  let read = 0;
  Math.random = () => { read++; return 0.5; };
  try {
    const t = bubbleTile(1.37);
    assert.equal(t.size, Math.round(TILE_PX * 1.37));
    assert.equal(read, 0, 'Math.random was read');
  } finally { Math.random = real; }
});
