/**
 * The board window plan, Task 1: `windowPlace`. The builder's own tests, written first: the spec's table rows, the
 * maximized and windowed rules, the dock of 0, a fractional viewport, every RangeError and the invariants.
 * Run under node's own runner: `node --experimental-strip-types --test <this file>`.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { DOCK_GAP, WINDOW_MAX, windowPlace } from './window-place.ts';

describe('constants', () => {
  test('WINDOW_MAX is 1280', () => assert.equal(WINDOW_MAX, 1280));
  test('DOCK_GAP is 16', () => assert.equal(DOCK_GAP, 16));
});

describe('the spec table', () => {
  const rows: ReadonlyArray<readonly [number, number | null, boolean, number, number, number | null, number]> = [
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
  for (const [viewport, dock, windowed, left, width, dockLeft, room] of rows) {
    test(`viewport ${viewport}, dock ${dock}`, () => {
      assert.deepEqual(windowPlace(viewport, dock), { windowed, left, width, dockLeft, room });
    });
  }
});

describe('maximized (viewport <= WINDOW_MAX)', () => {
  test('exactly WINDOW_MAX is maximized, one over is windowed', () => {
    assert.equal(windowPlace(1280, null).windowed, false);
    assert.equal(windowPlace(1281, null).windowed, true);
  });
  test('no dock: the window fills the viewport and takes no room', () => {
    for (const v of [1, 100, 390, 1279, 1280]) {
      assert.deepEqual(windowPlace(v, null), { windowed: false, left: 0, width: v, dockLeft: null, room: 0 });
    }
  });
  test('a dock of d: dockLeft is viewport - DOCK_GAP - d and room is d + 2 * DOCK_GAP', () => {
    for (const [v, d] of [[1200, 384], [1280, 100], [900, 300], [1000, 460]] as const) {
      assert.deepEqual(windowPlace(v, d), {
        windowed: false,
        left: 0,
        width: v,
        dockLeft: v - DOCK_GAP - d,
        room: d + 2 * DOCK_GAP,
      });
    }
  });
  test('a dock wider than the browser window gives a negative dockLeft, not a clamp', () => {
    const p = windowPlace(300, 460);
    assert.equal(p.dockLeft, 300 - 16 - 460);
    assert.equal(p.width, 300);
  });
});

describe('windowed (viewport > WINDOW_MAX)', () => {
  test('no dock: width is WINDOW_MAX, left is the floored half of the rest, room is the remainder', () => {
    for (const v of [1281, 1500, 1921, 2000, 3001]) {
      const left = Math.floor((v - WINDOW_MAX) / 2);
      assert.deepEqual(windowPlace(v, null), {
        windowed: true,
        left,
        width: WINDOW_MAX,
        dockLeft: null,
        room: v - left - WINDOW_MAX,
      });
    }
  });
  test('a dock of 0 is a dock: dockLeft is a number, not null', () => {
    assert.deepEqual(windowPlace(2000, 0), { windowed: true, left: 360, width: 1280, dockLeft: 1656, room: 360 });
  });
  test('a dock too wide for the screen squeezes the window to zero width at the left edge', () => {
    assert.deepEqual(windowPlace(1300, 2000), { windowed: true, left: 0, width: 0, dockLeft: 16, room: 1300 });
  });
  test('a fractional windowed viewport floors only left; width and room keep the fraction', () => {
    const p = windowPlace(1500.5, null);
    assert.equal(p.windowed, true);
    assert.equal(p.left, 110);
    assert.equal(p.width, 1280);
    assert.equal(p.room, 110.5);
  });
});

describe('errors', () => {
  for (const v of [0, -1, NaN, Infinity, -Infinity]) {
    test(`viewport ${v} throws a RangeError, docked or not`, () => {
      assert.throws(() => windowPlace(v, null), RangeError);
      assert.throws(() => windowPlace(v, 100), RangeError);
    });
  }
  for (const d of [-1, -0.5, NaN, Infinity, -Infinity]) {
    test(`dock ${d} throws a RangeError`, () => {
      assert.throws(() => windowPlace(1000, d), RangeError);
      assert.throws(() => windowPlace(2000, d), RangeError);
    });
  }
  test('a viewport of 0.5 is valid', () => {
    assert.deepEqual(windowPlace(0.5, null), { windowed: false, left: 0, width: 0.5, dockLeft: null, room: 0 });
  });
  test('a dock of 0 does not throw', () => {
    assert.deepEqual(windowPlace(1000, 0), { windowed: false, left: 0, width: 1000, dockLeft: 984, room: 32 });
  });
});

describe('purity', () => {
  test('equal arguments give equal results', () => {
    assert.deepEqual(windowPlace(1920, 460), windowPlace(1920, 460));
    assert.deepEqual(windowPlace(1920, 460), { windowed: true, left: 148, width: 1280, dockLeft: 1444, room: 492 });
  });
});

describe('invariants, every integer viewport 1 to 4000', () => {
  const docks: ReadonlyArray<number | null> = [null, 360, 460];

  test('left >= 0, width >= 0, left + width <= viewport', () => {
    for (let v = 1; v <= 4000; v++) {
      for (const d of docks) {
        const p = windowPlace(v, d);
        assert.ok(p.left >= 0, `left at ${v}/${d}`);
        assert.ok(p.width >= 0, `width at ${v}/${d}`);
        assert.ok(p.left + p.width <= v, `right edge at ${v}/${d}`);
      }
    }
  });

  test('windowed: room is viewport - left - width', () => {
    for (let v = 1281; v <= 4000; v++) {
      for (const d of docks) {
        const p = windowPlace(v, d);
        assert.equal(p.room, v - p.left - p.width, `room at ${v}/${d}`);
      }
    }
  });

  test('maximized: no room is taken unless a dock is set, and the window is the whole viewport', () => {
    for (let v = 1; v <= 1280; v++) {
      const none = windowPlace(v, null);
      assert.deepEqual(none, { windowed: false, left: 0, width: v, dockLeft: null, room: 0 }, `none at ${v}`);
      const docked = windowPlace(v, 360);
      assert.equal(docked.dockLeft, v - DOCK_GAP - 360, `dockLeft at ${v}`);
      assert.equal(docked.room, 360 + 2 * DOCK_GAP, `room at ${v}`);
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
      for (const d of [360, 460]) {
        assert.ok(windowPlace(v, d).left <= none.left, `at ${v}/${d}`);
      }
    }
  });
});
