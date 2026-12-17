/**
 * Acceptance (the board window plan, Task 1): `windowPlace`, where the board's window sits in the browser window. It
 * holds the constants, every row of the spec's table, the maximized and windowed rules, every error and the invariants
 * for every integer viewport from 1 to 4000.
 * Run under node's own runner: `node --experimental-strip-types --test <this file>`.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { DOCK_GAP, WINDOW_MAX, windowPlace } from './window-place.ts';

const ROWS: ReadonlyArray<readonly [number, number | null, boolean, number, number, number | null, number]> = [
  [1280, null, false, 0, 1280, null, 0],
  [390, null, false, 0, 390, null, 0],
  [1200, 384, false, 0, 1200, 800, 416],
  [1281, null, true, 0, 1280, null, 1],
  [1920, null, true, 320, 1280, null, 320],
  [1921, null, true, 320, 1280, null, 321],
  [2560, null, true, 640, 1280, null, 640],
  [2560, 460, true, 640, 1280, 1936, 640],
  [1920, 460, true, 148, 1280, 1444, 492],
  [1772, 460, true, 0, 1280, 1296, 492],
  [1600, 460, true, 0, 1108, 1124, 492],
  [1281, 410, true, 0, 839, 855, 442],
  [1300, 2000, true, 0, 0, 16, 1300],
];
const DOCKS: ReadonlyArray<number | null> = [null, 360, 460];

describe('constants', () => {
  test('WINDOW_MAX is 1280', () => assert.equal(WINDOW_MAX, 1280));
  test('DOCK_GAP is 16', () => assert.equal(DOCK_GAP, 16));
});

describe('the table', () => {
  for (const [viewport, dock, windowed, left, width, dockLeft, room] of ROWS) {
    test(`viewport ${viewport}, dock ${dock}`, () => {
      assert.deepEqual(windowPlace(viewport, dock), { windowed, left, width, dockLeft, room });
    });
  }
});

describe('maximized', () => {
  test('a viewport of exactly WINDOW_MAX is not windowed', () => assert.deepEqual(windowPlace(1280, null), { windowed: false, left: 0, width: 1280, dockLeft: null, room: 0 }));
  test('a viewport one over WINDOW_MAX is windowed', () => assert.equal(windowPlace(1281, null).windowed, true));
  test('with no dock the window fills the viewport and takes no room', () => {
    for (const v of [1, 100, 1279, 1280]) assert.deepEqual(windowPlace(v, null), { windowed: false, left: 0, width: v, dockLeft: null, room: 0 });
  });
  test('with a dock of d: dockLeft is viewport - 16 - d and room is d + 32', () => {
    for (const [v, d] of [[1200, 384], [1280, 100], [1000, 0], [900, 300]] as const) {
      const p = windowPlace(v, d);
      assert.deepEqual(p, { windowed: false, left: 0, width: v, dockLeft: v - 16 - d, room: d + 32 });
    }
  });
});

describe('windowed', () => {
  test('no dock: width is WINDOW_MAX, left is the floored half of the rest, room is the remainder', () => {
    for (const v of [1281, 1500, 1921, 2000, 3001]) {
      const left = Math.floor((v - 1280) / 2);
      assert.deepEqual(windowPlace(v, null), { windowed: true, left, width: 1280, dockLeft: null, room: v - left - 1280 });
    }
  });
  test('a dock of 0 is a dock: dockLeft is not null', () => {
    const p = windowPlace(2000, 0);
    assert.equal(p.dockLeft, 360 + 1280 + 16);
    assert.equal(p.width, 1280);
    assert.equal(p.left, 360);
  });
});

describe('errors', () => {
  const bad = [0, -1, NaN, Infinity, -Infinity];
  for (const v of bad) {
    test(`viewport ${v} throws a RangeError`, () => {
      assert.throws(() => windowPlace(v, null), RangeError);
      assert.throws(() => windowPlace(v, 100), RangeError);
    });
  }
  for (const d of [-1, NaN, Infinity, -Infinity]) {
    test(`dock ${d} throws a RangeError`, () => {
      assert.throws(() => windowPlace(1000, d), RangeError);
      assert.throws(() => windowPlace(2000, d), RangeError);
    });
  }
  test('a dock of 0 does not throw', () => assert.deepEqual(windowPlace(1000, 0), { windowed: false, left: 0, width: 1000, dockLeft: 984, room: 32 }));
  test('a viewport of 0.5 does not throw', () => assert.deepEqual(windowPlace(0.5, null), { windowed: false, left: 0, width: 0.5, dockLeft: null, room: 0 }));
});

describe('purity', () => {
  test('equal arguments give equal results', () => {
    assert.deepEqual(windowPlace(1920, 460), windowPlace(1920, 460));
    assert.deepEqual(windowPlace(1920, 460), { windowed: true, left: 148, width: 1280, dockLeft: 1444, room: 492 });
  });
});

describe('invariants, viewport 1 to 4000', () => {
  test('left >= 0, width >= 0, left + width <= viewport', () => {
    for (let v = 1; v <= 4000; v++) {
      for (const d of DOCKS) {
        const p = windowPlace(v, d);
        assert.ok(p.left >= 0, `left at ${v}/${d}`);
        assert.ok(p.width >= 0, `width at ${v}/${d}`);
        assert.ok(p.left + p.width <= v, `right edge at ${v}/${d}`);
      }
    }
  });
  test('no dock while windowed: left is floor((viewport - WINDOW_MAX) / 2)', () => {
    for (let v = 1281; v <= 4000; v++) {
      const p = windowPlace(v, null);
      assert.equal(p.windowed, true);
      assert.equal(p.left, Math.floor((v - WINDOW_MAX) / 2), `at ${v}`);
    }
  });
  test('a dock while windowed and roomy: the float fits and sits DOCK_GAP past the window', () => {
    let checked = 0;
    for (let v = 1281; v <= 4000; v++) {
      for (const d of [360, 460]) {
        if (v < d + 2 * DOCK_GAP) continue;
        const p = windowPlace(v, d);
        assert.equal(p.windowed, true);
        assert.notEqual(p.dockLeft, null);
        const dockLeft = p.dockLeft as number;
        assert.ok(dockLeft + d + DOCK_GAP <= v, `fits at ${v}/${d}`);
        assert.equal(dockLeft - (p.left + p.width), DOCK_GAP, `gap at ${v}/${d}`);
        checked++;
      }
    }
    assert.ok(checked > 0);
  });
  test('a dock while windowed never moves the window right of where it sits with none', () => {
    for (let v = 1281; v <= 4000; v++) {
      const none = windowPlace(v, null);
      assert.equal(none.left, Math.floor((v - WINDOW_MAX) / 2), `no dock at ${v}`);
      for (const d of [360, 460]) assert.ok(windowPlace(v, d).left <= none.left, `at ${v}/${d}`);
    }
  });
});
