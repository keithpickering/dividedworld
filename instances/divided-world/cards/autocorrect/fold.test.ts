import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { CURL, KEEP, creaseAt, curlAt, edgesAt, foldEnd, foldMatrix, pickTake } from './fold.ts';
import { rollDiameter } from './tape.ts';
import { endJags, tearJag } from './paper.ts';

const apply = (m: readonly number[], [x, y]: readonly [number, number]): [number, number] => [m[0]! * x + m[2]! * y + m[4]!, m[1]! * x + m[3]! * y + m[5]!];
const near = (a: number, b: number, why: string) => assert.ok(Math.abs(a - b) < 1e-9, `${why}: ${a} vs ${b}`);

describe('the corner fold', () => {
  test('a pick all the way up has an upright crease, and the first moment a diagonal one a third of the height in', () => {
    const up = creaseAt(1, 90, 24, 1.5);
    assert.ok(Math.abs(up.n[1]) < 1e-9, `n = ${up.n}`);
    near(up.n[0], -1, 'upright normal points at the end');
    near(up.A[0], 1.5 + (24 * 1.24) / Math.SQRT2, 'upright crease');
    near(up.A[1], 0, 'on the top edge');
    const first = creaseAt(0, 90, 24, 1.5);
    near(first.n[0], -Math.SQRT1_2, 'a diagonal normal');
    near(first.n[1], -Math.SQRT1_2, 'a diagonal normal');
    near(first.A[0] - 1.5, 24 * 0.34, 'a third of the height from the end');
    assert.ok(Math.abs((first.A[0] - 1.5) / 24 - 1 / 3) < 0.01);
  });

  test('the turn grows from 110 to 150 degrees, in radians', () => {
    near(creaseAt(0, 90, 24, 0).angle, (110 * Math.PI) / 180, 'first');
    near(creaseAt(1, 90, 24, 0).angle, (150 * Math.PI) / 180, 'up');
  });

  test('the crease stays where it is: a point on it maps to itself, a point d inside the corner lands d cos(angle) from it', () => {
    for (const t of [0, 0.3, 0.6, 1]) {
      const c = creaseAt(t, 90, 24, 2);
      const m = foldMatrix(c);
      const tangent: [number, number] = [-c.n[1], c.n[0]];
      for (const s of [-30, 0, 11, 40]) {
        const p: [number, number] = [c.A[0] + tangent[0] * s, c.A[1] + tangent[1] * s];
        const [x, y] = apply(m, p);
        near(x, p[0], `t=${t} crease x`);
        near(y, p[1], `t=${t} crease y`);
      }
      const d = 7;
      const [x, y] = apply(m, [c.A[0] + c.n[0] * d, c.A[1] + c.n[1] * d]);
      const away = (x - c.A[0]) * c.n[0] + (y - c.A[1]) * c.n[1];
      near(away, d * Math.cos(c.angle), `t=${t} lands d cos(angle) from the crease`);
      assert.ok(away < 0, 'past 90 degrees it lies back over the tape');
    }
  });
});

describe('the end the fold comes from', () => {
  const W = 90, H = 24, seed = 'play:1:0';
  const mean = (j: ReadonlyArray<readonly [number, number]>) => j.reduce((a, [u]) => a + u, 0) / j.length;

  test('the right end folds with its own jag, mirrored into the frame, not the left one', () => {
    const left = foldEnd('a', 0, 0, W, H, seed), right = foldEnd('b', W, 0, W, H, seed);
    assert.notDeepEqual(left.map(([u]) => u), right.map(([u]) => u));
    const own = endJags(seed, W, H).right;
    assert.deepEqual(right.map(([u]) => u), own.map(([x]) => W - x));
    assert.deepEqual(right.map(([, y]) => y), own.map(([, y]) => y));
    assert.ok(right.every(([u]) => u >= 0 && u <= 4.1), 'it runs into the tape from the end');
  });

  test('a tear inside the piece folds with the torn outline the body is cut by, and a peel line with a straight cut', () => {
    const torn = foldEnd('a', 40, 2 * 3 + 0, W, H, seed);
    assert.deepEqual(torn, tearJag(seed, 40, H).map(([x, y]) => [x - 40, y]), 'the body\'s own cut, from its edge');
    assert.ok(torn.length > 4 && new Set(torn.map(([u]) => u)).size > 3, 'ragged');
    assert.notDeepEqual(torn.map(([u]) => u), foldEnd('a', 0, 0, W, H, seed).map(([u]) => u));
    const mirrored = foldEnd('b', 60, 0 * 3 + 2, W, H, seed);
    assert.deepEqual(mirrored, tearJag(seed, 60, H).map(([x, y]) => [-(x - 60), y]), 'the right end\'s tear, mirrored into the frame');
    assert.notDeepEqual(mirrored.map(([u]) => u), foldEnd('a', 60, 2 * 3 + 0, W, H, seed).map(([u]) => u), 'not the left tear at the same place');
    assert.deepEqual(foldEnd('a', 40, 1 * 3 + 0, W, H, seed), [[0, 0], [0, H]]);
    assert.ok(Math.abs(mean(torn)) < 1.6);
  });

  test('the picked edge is read from the stretch that has it', () => {
    const stuck = [[0, 30, 1], [50, 90, 2 * 3 + 0]];
    assert.equal(edgesAt(stuck, 'a', 50), 6);
    assert.equal(edgesAt(stuck, 'b', 30), 1);
    assert.equal(edgesAt(stuck, 'a', 0), 1);
  });
});

describe('the take, the capped crease and the curl', () => {
  const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-4, `${a} vs ${b}`);
  const straight = [[0, 0], [0, 20]] as const;

  test('the constants', () => {
    assert.equal(KEEP, 4);
    assert.equal(CURL, 16);
  });

  test('creaseAt caps A[0] at most and leaves the rest alone', () => {
    const free = creaseAt(1, 0, 20, 0);
    near(free.A[0], 17.5362);
    assert.deepEqual(creaseAt(1, 0, 20, 0, 100), free);
    const capped = creaseAt(1, 0, 20, 0, 5);
    assert.equal(capped.A[0], 5);
    assert.deepEqual(capped.n, free.n);
    assert.equal(capped.angle, free.angle);
  });

  test('pickTake: the upright crease, never leaving less than KEEP', () => {
    near(pickTake(straight, 20, 200), 17.5362);
    near(pickTake([[2.5, 0], [1, 20]], 20, 200), 20.0362);
    near(pickTake(straight, 20, 20), 16);
    assert.equal(pickTake(straight, 20, 4), 0);
    assert.equal(pickTake(straight, 20, 3), 0);
    near(pickTake(straight, 20, Infinity), 17.5362);
    near(pickTake([], 20, 200), 17.5362);
  });

  test('curlAt: the tail, the turn, the fold and the roll', () => {
    const rows: [number, number, number, number, number, number][] = [
      [0, 20, 0, 150, 0, 0], [-5, 20, 0, 150, 0, 0], [10, 20, 10, 150, 0.5, 0], [20, 20, 20, 150, 1, 0],
      [28, 20, 10, 130, 0.5, 3.1755], [36, 20, 0, 110, 0, 5.3666], [100, 20, 0, 110, 0, 8],
      [8, 0, 0, 130, 0.5, 3.6606], [16, 0, 0, 110, 0, 4.219],
    ];
    for (const [r, take, tail, angle, fold, diameter] of rows) {
      const c = curlAt(r, take);
      near(c.tail, tail); near(c.angle, angle); near(c.fold, fold); near(c.diameter, diameter);
    }
  });

  test('curlAt is continuous, never longer than the tape, and today\'s roll past the curl', () => {
    for (let r = 0.01; r < 80; r += 0.01) {
      const a = curlAt(r, 20), b = curlAt(r + 0.01, 20);
      assert.ok(Math.abs(a.tail - b.tail) <= 0.05 && Math.abs(a.diameter - b.diameter) <= 0.05, `step at ${r}`);
      assert.ok(a.tail <= r + 1e-9);
    }
    near(curlAt(60, 20).diameter, rollDiameter(60));
  });
});
