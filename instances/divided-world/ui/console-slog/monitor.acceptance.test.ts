/**
 * Acceptance (the Console Slog monitor plan, Task 1): the monitor's numbers, the screen's padding and the drive lamp's timing.
 *
 *   node --experimental-strip-types --no-warnings=ExperimentalWarning --test instances/divided-world/ui/console-slog/monitor.acceptance.test.ts
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DRIVE_MS, MONITOR, driveLit, screenPads, type Box } from './monitor.ts';

const EPS = 1e-9;
function near(actual: number, expected: number, what: string): void {
  assert.ok(Math.abs(actual - expected) < EPS, `${what}: expected ${expected}, got ${actual}`);
}
function nearPads(
  got: { top: number; right: number; bottom: number; left: number },
  want: { top: number; right: number; bottom: number; left: number },
  what: string,
): void {
  near(got.top, want.top, `${what} top`);
  near(got.right, want.right, `${what} right`);
  near(got.bottom, want.bottom, `${what} bottom`);
  near(got.left, want.left, `${what} left`);
}
/** An area from the four gaps the terminal sits inside it by, for a host of the given size. */
function areaFromGaps(gap: { top: number; right: number; bottom: number; left: number }, host: { w: number; h: number }): Box {
  return { left: -gap.left, top: -gap.top, w: host.w + gap.left + gap.right, h: host.h + gap.top + gap.bottom };
}
const HOST = { w: 640, h: 480 };

test('MONITOR holds the spec values', () => {
  assert.deepEqual(MONITOR.edge, { top: 16, side: 16, foot: 30 });
  assert.deepEqual(MONITOR.cut, { top: 40, side: 72, foot: 56 });
  assert.deepEqual(MONITOR.inset, { top: 6, side: 10, foot: 8 });
  assert.equal(MONITOR.radius, 9);
  assert.deepEqual(MONITOR.drive, { right: 58, bottom: 13, size: 5 });
});

test('DRIVE_MS holds the spec values', () => {
  assert.deepEqual(DRIVE_MS, { flicker: 90, hold: 400 });
});

test('screenPads: the area equal to the host gives 22, 26, 38, 26 (top, right, bottom, left)', () => {
  const p = screenPads({ left: 0, top: 0, w: HOST.w, h: HOST.h }, HOST);
  nearPads(p, { top: 22, right: 26, bottom: 38, left: 26 }, 'moment');
});

test('screenPads: the same for another host size', () => {
  const p = screenPads({ left: 0, top: 0, w: 123, h: 77 }, { w: 123, h: 77 });
  nearPads(p, { top: 22, right: 26, bottom: 38, left: 26 }, 'small host');
});

test('screenPads: each side is the bezel plus inset less the gap, per row of the table', () => {
  const gap = { top: 3, right: 4, bottom: 5, left: 7 };
  const p = screenPads(areaFromGaps(gap, HOST), HOST);
  nearPads(p, { top: 22 - 3, right: 26 - 4, bottom: 38 - 5, left: 26 - 7 }, 'gaps');
});

test('screenPads: top row is max(0, 16 + 6 - gapTop), with gapTop = -area.top', () => {
  near(screenPads({ left: 0, top: -10, w: HOST.w, h: HOST.h + 10 }, HOST).top, 12, 'top');
});

test('screenPads: left row is max(0, 16 + 10 - gapLeft), with gapLeft = -area.left', () => {
  near(screenPads({ left: -10, top: 0, w: HOST.w + 10, h: HOST.h }, HOST).left, 16, 'left');
});

test('screenPads: right row is max(0, 16 + 10 - gapRight), with gapRight = area.left + area.w - host.w', () => {
  near(screenPads({ left: 0, top: 0, w: HOST.w + 10, h: HOST.h }, HOST).right, 16, 'right');
});

test('screenPads: bottom row is max(0, 30 + 8 - gapBottom), with gapBottom = area.top + area.h - host.h', () => {
  near(screenPads({ left: 0, top: 0, w: HOST.w, h: HOST.h + 10 }, HOST).bottom, 28, 'bottom');
});

test('screenPads: the area offset and sized together, gaps taken from its own edges', () => {
  /* left edge at -5 (gapLeft 5), right edge at 640 + 8 (gapRight 8), top at -2 (gapTop 2), bottom at 480 + 9 (gapBottom 9). */
  const p = screenPads({ left: -5, top: -2, w: 653, h: 491 }, HOST);
  nearPads(p, { top: 20, right: 18, bottom: 29, left: 21 }, 'offset');
});

for (const [side, need] of [['top', 22], ['right', 26], ['bottom', 38], ['left', 26]] as const) {
  const gaps = { top: 0, right: 0, bottom: 0, left: 0 };
  test(`screenPads ${side}: a gap smaller than the bezel plus inset leaves the difference`, () => {
    const p = screenPads(areaFromGaps({ ...gaps, [side]: need - 1 }, HOST), HOST);
    near(p[side], 1, side);
  });
  test(`screenPads ${side}: a gap equal to the bezel plus inset leaves 0`, () => {
    const p = screenPads(areaFromGaps({ ...gaps, [side]: need }, HOST), HOST);
    near(p[side], 0, side);
  });
  test(`screenPads ${side}: a gap larger than the bezel plus inset leaves 0, never less`, () => {
    for (const extra of [1, 10, 1000]) {
      const p = screenPads(areaFromGaps({ ...gaps, [side]: need + extra }, HOST), HOST);
      near(p[side], 0, `${side} +${extra}`);
    }
  });
  test(`screenPads ${side}: a negative gap (the terminal reaching past the area) adds to the pad`, () => {
    const p = screenPads(areaFromGaps({ ...gaps, [side]: -7 }, HOST), HOST);
    near(p[side], need + 7, side);
  });
  test(`screenPads ${side}: the other three sides do not move with this side's gap`, () => {
    const base = screenPads({ left: 0, top: 0, w: HOST.w, h: HOST.h }, HOST);
    for (const g of [-5, 4, need, need + 9]) {
      const p = screenPads(areaFromGaps({ ...gaps, [side]: g }, HOST), HOST);
      for (const other of ['top', 'right', 'bottom', 'left'] as const) {
        if (other !== side) near(p[other], base[other], `${side} gap ${g} moved ${other}`);
      }
    }
  });
}

test('screenPads: each side is independent: one side at 0 beside the others still needing their pads', () => {
  const p = screenPads(areaFromGaps({ top: 50, right: 0, bottom: 50, left: 0 }, HOST), HOST);
  nearPads(p, { top: 0, right: 26, bottom: 0, left: 26 }, 'mixed');
});

test('screenPads: a wide gap on every side gives four zeros', () => {
  const p = screenPads(areaFromGaps({ top: 40, right: 40, bottom: 40, left: 40 }, HOST), HOST);
  nearPads(p, { top: 0, right: 0, bottom: 0, left: 0 }, 'wide');
});

test('screenPads: fractional numbers are rounded to two places', () => {
  /* gaps 0.123, 0.456, 0.789, 0.321: pads 21.877, 25.544, 37.211, 25.679, which round to 21.88, 25.54, 37.21, 25.68. */
  const p = screenPads(areaFromGaps({ top: 0.123, right: 0.456, bottom: 0.789, left: 0.321 }, HOST), HOST);
  nearPads(p, { top: 21.88, right: 25.54, bottom: 37.21, left: 25.68 }, 'fractions');
});

test('screenPads: a fractional gap rounds down and up to two places', () => {
  /* top pad 22 - 0.004 = 21.996 rounds to 22; left pad 26 - 0.0151 = 25.9849 rounds to 25.98; right pad 26 + 0.012 = 26.012 rounds to 26.01. */
  const p = screenPads(areaFromGaps({ top: 0.004, right: -0.012, bottom: 0, left: 0.0151 }, HOST), HOST);
  nearPads(p, { top: 22, right: 26.01, bottom: 38, left: 25.98 }, 'rounding');
});

test('screenPads: fractional host and area boxes are rounded to two places', () => {
  const host = { w: 100.5, h: 80.25 };
  const p = screenPads({ left: -0.333, top: -0.666, w: 101.4, h: 81.5 }, host);
  /* gapLeft 0.333, gapTop 0.666, gapRight -0.333 + 101.4 - 100.5 = 0.567, gapBottom -0.666 + 81.5 - 80.25 = 0.584. */
  nearPads(p, { top: 21.33, right: 25.43, bottom: 37.42, left: 25.67 }, 'fractional boxes');
});

const lit = (pressAt: number | null, now: number, reduced: boolean): boolean => driveLit(pressAt, now, reduced);

test('driveLit: false when there has been no press, either way of reduced, at any time', () => {
  for (const now of [-5, 0, 1, 89, 90, 399, 400, 1e9]) {
    assert.equal(lit(null, now, false), false, `null at ${now}`);
    assert.equal(lit(null, now, true), false, `null reduced at ${now}`);
  }
});

const ages: readonly [number, boolean, boolean][] = [
  /* age, lit normally, lit under reduced */
  [-1, false, false],
  [0, true, true],
  [1, true, true],
  [89, true, true],
  [89.999, true, true],
  [90, false, true],
  [91, false, true],
  [399, false, true],
  [399.999, false, true],
  [400, false, false],
  [401, false, false],
  [1e6, false, false],
  [-1e6, false, false],
];

for (const [age, normal, reduced] of ages) {
  test(`driveLit: age ${age} is ${normal} normally and ${reduced} under reduced motion`, () => {
    assert.equal(lit(1000, 1000 + age, false), normal);
    assert.equal(lit(1000, 1000 + age, true), reduced);
  });
}

test('driveLit: only the age matters, on a clock that is far from zero', () => {
  for (const pressAt of [0, 123456.5, 1.7e12, 1.7e12 + 0.25]) {
    for (const [age, normal, reduced] of [[-1, false, false], [0, true, true], [89, true, true], [90, false, true], [399, false, true], [400, false, false]] as const) {
      assert.equal(lit(pressAt, pressAt + age, false), normal, `pressAt ${pressAt} age ${age}`);
      assert.equal(lit(pressAt, pressAt + age, true), reduced, `pressAt ${pressAt} age ${age} reduced`);
    }
  }
});

test('driveLit: a negative clock counts as a clock like any other', () => {
  assert.equal(lit(-500, -500 + 50, false), true);
  assert.equal(lit(-500, -500 + 90, false), false);
  assert.equal(lit(-500, -500 + 399, true), true);
  assert.equal(lit(-500, -500 + 400, true), false);
});
