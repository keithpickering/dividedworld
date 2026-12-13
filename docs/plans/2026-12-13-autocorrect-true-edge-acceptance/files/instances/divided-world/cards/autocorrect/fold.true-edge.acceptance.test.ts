/**
 * Acceptance, Task 1 of docs/plans/2026-12-13-autocorrect-true-edge-plan.md: the take, the capped crease and the curl. Written from the
 * plan's Spec alone, through fold.ts's public surface.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { CURL, KEEP, creaseAt, curlAt, pickTake } from './fold.ts';

const near = (actual: number, expected: number, tol: number, what: string) =>
  assert.ok(Math.abs(actual - expected) <= tol, `${what}: ${actual} is not within ${tol} of ${expected}`);
const smoothstep = (v: number) => v * v * (3 - 2 * v);
/** Main's crease, restated from the spec's description of what `creaseAt` returned before `most`. */
const mainCrease = (t: number, h: number, endTop: number): { n: [number, number]; A: [number, number]; angle: number } => {
  const beta = (Math.PI / 4) * (1 - smoothstep(t));
  return {
    n: [-Math.cos(beta), -Math.sin(beta)],
    A: [endTop + (h * (0.34 + 0.9 * t) * (Math.cos(beta) + Math.sin(beta))) / Math.SQRT2, 0],
    angle: ((110 + 40 * t) * Math.PI) / 180,
  };
};
const rollDiameter = (r: number) => Math.sqrt(9 + 0.55 * Math.max(0, r));

describe('the constants', () => {
  test('KEEP is 4 px', () => assert.equal(KEEP, 4));
  test('CURL is 16 px', () => assert.equal(CURL, 16));
});

describe('creaseAt gains `most`', () => {
  const CASES: [number, number, number][] = [[0, 20, 0], [0.3, 20, 2.5], [0.5, 24, 1], [0.9, 18, 3.2], [1, 20, 0], [1, 20, 2.5]];
  test('[holds] with no `most` it returns what it returned on main', () => {
    for (const [t, h, endTop] of CASES) {
      const got = creaseAt(t, 0, h, endTop);
      const want = mainCrease(t, h, endTop);
      near(got.n[0], want.n[0], 1e-12, `n[0] at t=${t}`);
      near(got.n[1], want.n[1], 1e-12, `n[1] at t=${t}`);
      near(got.A[0], want.A[0], 1e-12, `A[0] at t=${t}`);
      assert.equal(got.A[1], 0);
      near(got.angle, want.angle, 1e-12, `angle at t=${t}`);
    }
  });
  test('[holds] with `most` above main\'s A[0] it returns what it returned on main', () => {
    for (const [t, h, endTop] of CASES) {
      const want = mainCrease(t, h, endTop);
      for (const most of [want.A[0] + 5, want.A[0] + 0.001, Infinity]) {
        const got = creaseAt(t, 0, h, endTop, most);
        near(got.A[0], want.A[0], 1e-12, `A[0] at t=${t}, most=${most}`);
        near(got.n[0], want.n[0], 1e-12, `n[0] at t=${t}, most=${most}`);
        near(got.n[1], want.n[1], 1e-12, `n[1] at t=${t}, most=${most}`);
        near(got.angle, want.angle, 1e-12, `angle at t=${t}, most=${most}`);
      }
    }
  });
  test('[holds] with `most` exactly main\'s A[0] it returns what it returned on main', () => {
    for (const [t, h, endTop] of CASES) {
      const want = mainCrease(t, h, endTop);
      const got = creaseAt(t, 0, h, endTop, want.A[0]);
      near(got.A[0], want.A[0], 1e-12, `A[0] at t=${t}`);
      near(got.angle, want.angle, 1e-12, `angle at t=${t}`);
    }
  });
  test('[holds] creaseAt(1, ...).A[0] is endTop + h * 1.24 / sqrt(2)', () => {
    near(creaseAt(1, 0, 20, 0).A[0], 17.5362, 1e-4, 'endTop 0');
    near(creaseAt(1, 0, 20, 2.5).A[0], 2.5 + (20 * 1.24) / Math.SQRT2, 1e-12, 'endTop 2.5');
  });
  test('with a smaller `most`, A[0] is `most`', () => {
    for (const [t, h, endTop] of CASES) {
      const want = mainCrease(t, h, endTop);
      for (const most of [want.A[0] - 0.5, want.A[0] / 2, 3]) {
        if (!(most < want.A[0])) continue;
        near(creaseAt(t, 0, h, endTop, most).A[0], most, 1e-12, `A[0] at t=${t}, most=${most}`);
      }
    }
  });
  test('with a smaller `most`, A[1], n and angle are as on main', () => {
    for (const [t, h, endTop] of CASES) {
      const want = mainCrease(t, h, endTop);
      const most = Math.min(3, want.A[0] - 0.5);
      const got = creaseAt(t, 0, h, endTop, most);
      // The cap must have bitten, or this case would not be about the cap.
      near(got.A[0], most, 1e-12, `A[0] at t=${t}`);
      assert.equal(got.A[1], 0, `A[1] at t=${t}`);
      near(got.n[0], want.n[0], 1e-12, `n[0] at t=${t}`);
      near(got.n[1], want.n[1], 1e-12, `n[1] at t=${t}`);
      near(got.angle, want.angle, 1e-12, `angle at t=${t}`);
    }
  });
});

describe('pickTake', () => {
  const ROWS: [string, [number, number][], number, number, number][] = [
    ['flat end, a long stretch', [[0, 0], [0, 20]], 20, 200, 17.5362],
    ['ragged end whose first point is 2.5', [[2.5, 0], [1, 20]], 20, 200, 20.0362],
    ['room 20 leaves KEEP: capped at 16', [[0, 0], [0, 20]], 20, 20, 16],
    ['room 4 (KEEP) leaves nothing', [[0, 0], [0, 20]], 20, 4, 0],
    ['room 3 (under KEEP) takes nothing, never negative', [[0, 0], [0, 20]], 20, 3, 0],
    ['an endless room is no cap', [[0, 0], [0, 20]], 20, Infinity, 17.5362],
  ];
  for (const [what, end, h, room, want] of ROWS) {
    test(`row: ${what}`, () => near(pickTake(end, h, room), want, 1e-4, `pickTake(${JSON.stringify(end)}, ${h}, ${room})`));
  }
  test('an empty end counts its first point as 0', () => {
    near(pickTake([], 20, 200), 17.5362, 1e-4, 'empty end, long room');
    near(pickTake([], 20, 10), 6, 1e-4, 'empty end, room 10');
  });
  test('is max(0, min(creaseAt(1, ...).A[0], room - KEEP))', () => {
    const ends: [number, number][][] = [[[0, 0], [0, 20]], [[3.1, 0], [0.2, 10], [1, 20]], [[-1.4, 0], [1, 20]], [[0, 0]]];
    for (const end of ends) {
      for (const h of [14, 20, 28]) {
        for (const room of [1, 4, 9, 20, 30, 80, 400, Infinity]) {
          const want = Math.max(0, Math.min(creaseAt(1, 0, h, end[0]![0]).A[0], room - KEEP));
          near(pickTake(end, h, room), want, 1e-9, `pickTake(${JSON.stringify(end)}, ${h}, ${room})`);
        }
      }
    }
  });
  test('a stretch of KEEP or less is never taken from, and what is taken never leaves less than KEEP', () => {
    for (const room of [0, 1, 3, 4]) assert.equal(pickTake([[0, 0], [0, 20]], 20, room), 0, `room ${room}`);
    for (const room of [4.5, 6, 12, 17, 20, 21.5, 30]) {
      const take = pickTake([[0, 0], [0, 20]], 20, room);
      assert.ok(take > 0, `room ${room} takes something (${take})`);
      assert.ok(room - take >= KEEP - 1e-9, `room ${room}: ${take} taken leaves ${room - take}`);
    }
  });
});

describe('curlAt', () => {
  const ROWS: [number, number, number, number, number, number][] = [
    [0, 20, 0, 150, 0, 0],
    [-5, 20, 0, 150, 0, 0],
    [10, 20, 10, 150, 0.5, 0],
    [20, 20, 20, 150, 1, 0],
    [28, 20, 10, 130, 0.5, 3.1755],
    [36, 20, 0, 110, 0, 5.3666],
    [100, 20, 0, 110, 0, 8],
    [8, 0, 0, 130, 0.5, 3.6606],
    [16, 0, 0, 110, 0, 4.219],
  ];
  for (const [rolled, take, tail, angle, fold, diameter] of ROWS) {
    test(`row: curlAt(${rolled}, ${take}) is tail ${tail}, angle ${angle}, fold ${fold}, diameter ${diameter}`, () => {
      const c = curlAt(rolled, take);
      near(c.tail, tail, 1e-4, 'tail');
      near(c.angle, angle, 1e-4, 'angle');
      near(c.fold, fold, 1e-4, 'fold');
      near(c.diameter, diameter, 1e-4, 'diameter');
    });
  }
  test('rolled <= 0: no tail, lying back, no roll, whatever the take', () => {
    for (const take of [0, 4, 20]) for (const rolled of [0, -0.5, -100]) {
      const c = curlAt(rolled, take);
      near(c.tail, 0, 1e-9, `tail (${rolled}, ${take})`);
      near(c.angle, 150, 1e-9, `angle (${rolled}, ${take})`);
      near(c.fold, 0, 1e-9, `fold (${rolled}, ${take})`);
      near(c.diameter, 0, 1e-9, `diameter (${rolled}, ${take})`);
    }
  });
  test('0 < rolled <= take: all of it is tail, at the finished fold, with no roll yet', () => {
    for (const take of [4, 16, 17.5362, 21.5]) {
      for (const share of [0.01, 0.25, 0.5, 1]) {
        const rolled = take * share;
        const c = curlAt(rolled, take);
        near(c.tail, rolled, 1e-9, `tail (${rolled}, ${take})`);
        near(c.angle, 150, 1e-9, `angle (${rolled}, ${take})`);
        near(c.fold, rolled / take, 1e-9, `fold (${rolled}, ${take})`);
        near(c.diameter, 0, 1e-9, `diameter (${rolled}, ${take})`);
      }
    }
  });
  test('rolled > take: tail, angle, fold and diameter follow u = smoothstep((rolled - take) / CURL)', () => {
    for (const take of [4, 16, 20, 21.5]) {
      for (const over of [0.5, 2, 5, 8, 11, 15, 15.9, 16, 30]) {
        const rolled = take + over;
        const u = Math.min(1, Math.max(0, smoothstep(Math.min(1, Math.max(0, over / 16)))));
        const tail = take * (1 - u);
        const c = curlAt(rolled, take);
        near(c.tail, tail, 1e-9, `tail (${rolled}, ${take})`);
        near(c.angle, 150 - 40 * u, 1e-9, `angle (${rolled}, ${take})`);
        near(c.fold, 1 - u, 1e-9, `fold (${rolled}, ${take})`);
        near(c.diameter, rollDiameter(rolled) * (1 - tail / rolled), 1e-9, `diameter (${rolled}, ${take})`);
      }
    }
  });
  test('tail and diameter are continuous in rolled: no step of 0.01 changes either by more than 0.05', () => {
    for (const take of [4, 16, 17.5362, 20, 21.5]) {
      let last = curlAt(0, take);
      for (let rolled = 0.01; rolled <= 80; rolled += 0.01) {
        const c = curlAt(rolled, take);
        assert.ok(Math.abs(c.tail - last.tail) <= 0.05, `tail steps ${c.tail - last.tail} at rolled ${rolled}, take ${take}`);
        assert.ok(Math.abs(c.diameter - last.diameter) <= 0.05, `diameter steps ${c.diameter - last.diameter} at rolled ${rolled}, take ${take}`);
        last = c;
      }
    }
  });
  test('the tail is never longer than the tape taken up', () => {
    for (const take of [0, 4, 20, 21.5]) {
      for (let rolled = 0; rolled <= 80; rolled += 0.37) {
        const c = curlAt(rolled, take);
        assert.ok(c.tail <= rolled + 1e-9, `tail ${c.tail} > rolled ${rolled}, take ${take}`);
      }
    }
  });
  test('past take + CURL the diameter is exactly today\'s roll, rollDiameter(rolled)', () => {
    for (const take of [0, 4, 20, 21.5]) {
      for (const over of [16.0001, 17, 30, 100]) {
        const rolled = take + over;
        near(curlAt(rolled, take).diameter, rollDiameter(rolled), 1e-12, `diameter (${rolled}, ${take})`);
      }
    }
  });
});
