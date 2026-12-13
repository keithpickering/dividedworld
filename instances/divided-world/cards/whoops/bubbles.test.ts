/**
 * The bubble tile, the builder's own tests: how it holds across densities and seams, past what the acceptance pack pins.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TILE_PX, bubbleTile } from './bubbles.ts';

test('a bubble is about as many CSS px across at density 2 as at density 1: the count of bubbles matches', () => {
  const count = (density: number) => {
    const t = bubbleTile(density);
    const seen = new Set<number>();
    for (let i = 0; i < t.size * t.size; i++) if (t.wall[i]! < 0.02) seen.add(t.own[i]!);
    return seen.size;
  };
  const one = count(1), two = count(2);
  assert.ok(two >= 300 && two <= 560, `${two} bubbles at density 2`);
  assert.ok(Math.abs(two - one) <= 60, `density 1 ${one}, density 2 ${two}`);
});

test('the wall is about a CSS px wide whatever the density', () => {
  const share = (density: number) => {
    const t = bubbleTile(density);
    let over = 0;
    for (let i = 0; i < t.size * t.size; i++) if (t.wall[i]! > 0.5) over++;
    return over / (t.size * t.size);
  };
  assert.ok(Math.abs(share(1) - share(2)) < 0.08, `density 1 ${share(1)}, density 2 ${share(2)}`);
});

test('a non-integer density rounds the size and fills every array', () => {
  const t = bubbleTile(1.25);
  assert.equal(t.size, Math.round(TILE_PX * 1.25));
  assert.equal(t.own.length, t.size * t.size);
});

test('the tile reaches both a clear wall and a clear inside', () => {
  const t = bubbleTile(1);
  let hi = 0, lo = 1;
  for (const w of t.wall) { hi = Math.max(hi, w); lo = Math.min(lo, w); }
  assert.ok(hi > 0.95, `highest wall ${hi}`);
  assert.equal(lo, 0);
});

test('the seam is as busy as the rest: a bubble crosses the edge instead of being cut by it', () => {
  const t = bubbleTile(1), n = t.size;
  // Every pair of inside texels facing each other across a seam belongs to one bubble, and the seam is not all wall.
  const seam = (a: number, b: number) => {
    if (t.wall[a]! >= 0.02 || t.wall[b]! >= 0.02) return [0, 0] as const;
    return [1, t.own[a] === t.own[b] ? 1 : 0] as const;
  };
  let inside = 0, same = 0;
  for (let j = 0; j < n; j++) { const [x, y] = seam(j * n + (n - 1), j * n); inside += x; same += y; }
  assert.ok(inside >= 40, `only ${inside} inside texels face each other across the left and right edges`);
  assert.equal(same, inside, 'a bubble is cut by the left and right edges');
  inside = 0; same = 0;
  for (let i = 0; i < n; i++) { const [x, y] = seam((n - 1) * n + i, i); inside += x; same += y; }
  assert.ok(inside >= 40, `only ${inside} inside texels face each other across the top and bottom edges`);
  assert.equal(same, inside, 'a bubble is cut by the top and bottom edges');
});

test('the same module loaded afresh makes the same tile (no clock, no chance)', async () => {
  const spec = './bubbles.ts?fresh';
  const fresh = (await import(spec)) as typeof import('./bubbles.ts');
  const a = bubbleTile(1), b = fresh.bubbleTile(1);
  assert.notEqual(a, b);
  assert.deepEqual(Array.from(b.own), Array.from(a.own));
  assert.deepEqual(Array.from(b.wall), Array.from(a.wall));
  assert.deepEqual(Array.from(b.nx), Array.from(a.nx));
});

test('the lean is nearly 0 at a bubble\'s middle', () => {
  const t = bubbleTile(2);
  let min = 1;
  for (let i = 0; i < t.size * t.size; i++) min = Math.min(min, Math.hypot(t.nx[i]!, t.ny[i]!));
  assert.ok(min < 0.15, `shortest lean ${min}`);
});
