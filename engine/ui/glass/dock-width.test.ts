/**
 * The docked float's width (dock-width.ts): 32% of the screen, held between 360px and 460px, rounded to a whole pixel.
 * Run under node's own runner: `node --experimental-strip-types --test <this file>`.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DOCK_MAX, DOCK_MIN, dockWidth } from './dock-width.ts';

test('the dock is 360px at the narrowest and 460px at the widest', () => {
  assert.equal(DOCK_MIN, 360);
  assert.equal(DOCK_MAX, 460);
});

test('the dock takes 32% of the screen between its narrowest and its widest, to a whole pixel', () => {
  for (const [viewport, width] of [[834, 360], [1100, 360], [1125, 360], [1300, 416], [1301, 416], [1302, 417], [1437, 460], [1440, 460], [2560, 460]] as const) {
    assert.equal(dockWidth(viewport), width, `at ${viewport}px`);
  }
});
