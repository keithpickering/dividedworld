/**
 * Console Slog's monitor, as numbers (docs/plans/2026-12-13-console-slog-monitor-design.md): the padding that keeps the words clear of the case, and
 * the drive lamp's timing. Pure, no DOM. Each test names the defect it is for.
 *
 *   node --experimental-strip-types --no-warnings=ExperimentalWarning --test instances/divided-world/ui/console-slog/monitor.test.ts
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DRIVE_MS, MONITOR, driveLit, screenPads } from './monitor.ts';

const HOST = { w: 300, h: 200 };

test('a moment (area equal to the host) pads each side by the bezel plus its inset, so no word lies under the case', () => {
  const p = screenPads({ left: 0, top: 0, w: HOST.w, h: HOST.h }, HOST);
  assert.deepEqual(p, {
    top: MONITOR.edge.top + MONITOR.inset.top,
    right: MONITOR.edge.side + MONITOR.inset.side,
    bottom: MONITOR.edge.foot + MONITOR.inset.foot,
    left: MONITOR.edge.side + MONITOR.inset.side,
  });
});

test('the area\'s own padding counts toward the pad, so a thread post is not padded twice', () => {
  /* The thread's content area pads the body by 12 on every side. */
  const p = screenPads({ left: -12, top: -12, w: HOST.w + 24, h: HOST.h + 24 }, HOST);
  assert.deepEqual(p, { top: 10, right: 14, bottom: 26, left: 14 });
});

test('a pad never goes negative where the area is far wider than the case', () => {
  const p = screenPads({ left: -100, top: -100, w: HOST.w + 200, h: HOST.h + 200 }, HOST);
  assert.deepEqual(p, { top: 0, right: 0, bottom: 0, left: 0 });
});

test('a terminal reaching past the area gets more padding, not less', () => {
  const p = screenPads({ left: 4, top: 3, w: HOST.w - 4, h: HOST.h - 3 }, HOST);
  assert.deepEqual(p, { top: 25, right: 26, bottom: 38, left: 30 });
});

test('pads are rounded to two places, so a fractional density does not write long decimals into a style', () => {
  const p = screenPads({ left: -0.3333, top: 0, w: HOST.w + 0.3333, h: HOST.h }, HOST);
  assert.equal(p.left, 25.67);
});

test('the drive lamp is dark before any press', () => {
  assert.equal(driveLit(null, 0, false), false);
  assert.equal(driveLit(null, 0, true), false);
});

test('the drive lamp flickers: lit for DRIVE_MS.flicker after a press, then dark', () => {
  assert.equal(driveLit(1000, 1000, false), true);
  assert.equal(driveLit(1000, 1000 + DRIVE_MS.flicker - 1, false), true);
  assert.equal(driveLit(1000, 1000 + DRIVE_MS.flicker, false), false);
});

test('under reduced motion the lamp holds for DRIVE_MS.hold instead of flickering', () => {
  assert.equal(driveLit(1000, 1000 + DRIVE_MS.flicker, true), true);
  assert.equal(driveLit(1000, 1000 + DRIVE_MS.hold - 1, true), true);
  assert.equal(driveLit(1000, 1000 + DRIVE_MS.hold, true), false);
});

test('a press in the future (a clock that went back) lights nothing', () => {
  assert.equal(driveLit(1000, 999, false), false);
  assert.equal(driveLit(1000, 999, true), false);
});
