/**
 * The Graffiti take's wall (tools/deck/segments/22-graffiti.mjs, `wallOf`): each of its draws is one the card accepts as it is written, no mark hangs off
 * the wall (the card would move or shrink the whole draw, `placementOf`), and the patch the reader scrubs holds the scrawl alone, so nothing else is taken
 * off with it.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CAPS_EM, graffiti } from '../../instances/divided-world/cards/graffiti.ts';
import { wallOf } from './segments/22-graffiti.mjs';

/* The post's content area in the take, in ems. */
const box = { w: 65.87, h: 23.47 };
const draws = wallOf(box).map((d) => d.draw);
const groups = draws.flatMap((d) => d.groups);
const marks = groups.flatMap((g) => g.strokes);
const spanOf = (strokes, n) => { const all = strokes.flatMap((s) => s.points.map((p) => p[n])); return [Math.min(...all), Math.max(...all)]; };

test('the card accepts every draw of the wall, by a different hand each', () => {
  assert.equal(new Set(wallOf(box).map((d) => d.seat)).size, 3);
  for (const d of draws) { const v = graffiti.surface.validateDraw(d); assert.ok(v.ok, v.why); }
});

/* The card keeps a group in by its widest line, whichever of its lines is near the edge: a fat dot in a group moves a thin line beside it. */
test('no mark is moved in from the wall\'s edge', () => {
  for (const { strokes } of groups) {
    const half = Math.max(...strokes.map((s) => CAPS_EM[s.cap])) / 2;
    for (const { points } of strokes) for (const [x, y] of points) assert.ok(Math.abs(x) + half <= box.w / 2 && Math.abs(y) + half <= box.h / 2, `a point at ${x}, ${y} is within ${half} of the wall's edge`);
  }
});

test('the scrawl is the red one, over the words at the top left, and no other mark touches its patch', () => {
  const red = marks.filter((s) => s.can === 'red'), [x0, x1] = spanOf(red, 0), [y0, y1] = spanOf(red, 1);
  assert.equal(red.length, 1);
  assert.ok(x0 < -29 && y0 < -box.h / 2 + 1.5, 'it starts over the first word');
  for (const { points } of marks.filter((s) => s.can !== 'red')) for (const [x, y] of points) assert.ok(x > x1 + 1 || y > y1 + 1 || x < x0 - 1 || y < y0 - 1, `a mark is in the patch at ${x}, ${y}`);
});
