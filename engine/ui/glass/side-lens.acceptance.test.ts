/**
 * Acceptance: where the Lens stands beside the side HUD (docs/plans/2026-12-30-landscape-phone-plan.md, Task 4). Held: the
 * arithmetic of `sideLens`. It is read off the module, so a module without it fails on an assertion.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as side from './side.ts';

interface Room { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number }
interface Lens { readonly at: string; readonly left: number; readonly top: number; readonly width: number; readonly height: number }

function lens(room: Room, textSize: number, low: boolean): Lens {
  const of = (side as unknown as Record<string, unknown>)['sideLens'];
  assert.equal(typeof of, 'function', 'side.ts gives sideLens');
  return (of as (r: Room, t: number, l: boolean) => Lens)(room, textSize, low);
}

const room = (left: number, top: number, right: number, bottom: number): Room => ({ left, top, right, bottom });

function held(r: Room, textSize: number, low: boolean, at: string, left: number, top: number, width: number, height: number): void {
  const got = lens(r, textSize, low);
  assert.equal(got.at, at);
  for (const [key, want] of Object.entries({ left, top, width, height })) {
    const have = got[key as 'left' | 'top' | 'width' | 'height'];
    assert.ok(Math.abs(have - want) <= 1, `${key} is ${have}, not ${want}`);
  }
}

test('844 by 390 at 100%: beside, 47% of the room, 8 from its right, top and foot', () => {
  held(room(120, 0, 844, 390), 100, false, 'beside', 496, 8, 340, 374);
});

test('667 by 375 at 100%: beside, never narrower than 280', () => {
  held(room(120, 0, 667, 375), 100, false, 'beside', 379, 8, 280, 359);
});

test('a wide room: beside even when held low, never wider than 360', () => {
  held(room(120, 0, 1280, 450), 100, true, 'beside', 912, 8, 360, 434);
});

test('200% text: over the room, 16 inside its left and 8 inside the rest', () => {
  held(room(168, 0, 844, 390), 200, false, 'over', 184, 8, 652, 374);
});

test('200% text, held low: across the room, its foot 8 inside, 28% of its height', () => {
  held(room(168, 0, 844, 390), 200, true, 'low', 184, 273, 652, 109);
});

test('a short room: beside, as tall as the room less 16', () => {
  held(room(120, 0, 844, 190), 100, false, 'beside', 496, 8, 340, 174);
});

test('beside starts at a room 520 wide at 100% text, and grows with the text', () => {
  assert.equal(lens(room(0, 0, 520, 390), 100, false).at, 'beside');
  assert.equal(lens(room(0, 0, 519, 390), 100, false).at, 'over');
  assert.equal(lens(room(0, 0, 1040, 390), 200, false).at, 'beside');
  assert.equal(lens(room(0, 0, 1039, 390), 200, false).at, 'over');
});

test('held low it is never under 88 tall', () => {
  held(room(0, 0, 400, 200), 100, true, 'low', 16, 104, 376, 88);
});

test('no height is ever negative', () => {
  for (const [textSize, low, width] of [[100, false, 700], [200, false, 700], [200, true, 700], [100, true, 300]] as const) {
    const got = lens(room(0, 0, width, 10), textSize, low);
    assert.ok(got.height >= 0, `height ${got.height} at text ${textSize}, low ${low}, width ${width}`);
  }
});
