/**
 * The Graffiti take's wall (tools/deck/segments/22-graffiti.mjs, `wallOf`): each of its draws is one the card accepts as it is written, no mark hangs off
 * the wall (the card would move or shrink the whole draw, `placementOf`), and the patch the reader scrubs holds the scrawl alone, so nothing else is taken
 * off with it.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CAPS_EM, graffiti, placementOf, SPONGE_EM } from '../../instances/divided-world/cards/graffiti.ts';
import { overOf, wallOf } from './segments/22-graffiti.mjs';

/* The post's content area in the take, in ems. */
const box = { w: 65.87, h: 23.47 };
const draws = wallOf(box).map((d) => d.draw);
const groups = draws.flatMap((d) => d.groups);
const marks = groups.flatMap((g) => g.strokes);
const spanOf = (strokes, n) => { const all = strokes.flatMap((s) => s.points.map((p) => p[n])); return [Math.min(...all), Math.max(...all)]; };

test('the card accepts every draw of the wall, each by another hand than the one before', () => {
  const seats = [...wallOf(box), overOf(box)].map((d) => d.seat);
  for (const [i, seat] of seats.entries()) assert.notEqual(seat, seats[i - 1], `drawing ${i + 1}`);
  for (const d of draws) { const v = graffiti.surface.validateDraw(d); assert.ok(v.ok, v.why); }
});

/* The card keeps a group in by its widest line, whichever of its lines is near the edge: a fat dot in a group moves a thin line beside it. */
test('the card moves and shrinks no mark: each lands where it was drawn', () => {
  for (const d of draws) for (const g of d.groups) assert.deepEqual(placementOf(d.box, g), { k: 1, dx: 0, dy: 0 }, `the ${g.strokes[0].can} mark`);
});

/* The reader scrubs the scrawl's patch with a one-em margin, and the sponge takes paint off half its own width further out. */
test('the scrawl is the red one, over the words at the top left, and no other mark touches its patch', () => {
  const red = marks.filter((s) => s.can === 'red'), [x0, x1] = spanOf(red, 0), [y0, y1] = spanOf(red, 1);
  assert.equal(red.length, 1);
  assert.ok(x0 < -29 && y0 < -box.h / 2 + 1.5, 'it starts over the first word');
  for (const { points, cap } of marks.filter((s) => s.can !== 'red')) {
    const clear = 1 + SPONGE_EM / 2 + CAPS_EM[cap] / 2;
    for (const [x, y] of points) assert.ok(x > x1 + clear || y > y1 + clear || x < x0 - clear || y < y0 - clear, `a mark is within the sponge's reach at ${x}, ${y}`);
  }
});

test('the drawing that goes up again is one the card accepts where it is, in other cans, along the whole line of words', () => {
  const { draw } = overOf(box), v = graffiti.surface.validateDraw(draw);
  assert.ok(v.ok, v.why);
  for (const g of draw.groups) assert.deepEqual(placementOf(draw.box, g), { k: 1, dx: 0, dy: 0 });
  const strokes = draw.groups.flatMap((g) => g.strokes);
  assert.ok(strokes.every((s) => s.can !== 'red'));
  /* The post's one line is the wall's first, about 11 ems wide and one high. */
  const [x0, x1] = spanOf([strokes[0]], 0), [y0, y1] = spanOf([strokes[0]], 1);
  assert.ok(x0 < -30 && x1 > -20 && y0 > -11 && y1 < -9.5, `the brow lies at ${x0} to ${x1}, ${y0} to ${y1}`);
});

/* The mustache and the crown go on the face (#2516): the smiley is the first draw's first group, its strokes the outline, the two eyes and the mouth. */
const [outline, left, right, mouth] = draws[0]!.groups[0]!.strokes.map((s) => s.points);
const insideOutline = ([x, y]: readonly number[]) => outline!.reduce((inside, [ax, ay], i) => {
  const [bx, by] = outline![(i + 1) % outline!.length]!;
  return (ay > y!) !== (by > y!) && x! < ax + ((y! - ay) / (by - ay)) * (bx - ax) ? !inside : inside;
}, false);
/** The mouth's height under or over `x`: none beyond its corners. */
const mouthAt = (x: number) => {
  for (let i = 1; i < mouth!.length; i++) {
    const [ax, ay] = mouth![i - 1]!, [bx, by] = mouth![i]!;
    if (ax !== bx && x >= Math.min(ax, bx) && x <= Math.max(ax, bx)) return ay + ((x - ax) / (bx - ax)) * (by - ay);
  }
  return null;
};

test("the mustache is on the smiley's face, below its eyes and above its mouth", () => {
  const eyes = [left!, right!].map((e) => ({ x: e[0]![0], bottom: Math.max(...e.map(([, y]) => y)) }));
  for (const [x, y] of draws[1]!.groups[0]!.strokes.flatMap((s) => s.points)) {
    assert.ok(insideOutline([x, y]), `the mustache is off the face at ${x}, ${y}`);
    const eye = Math.abs(x - eyes[0]!.x) < Math.abs(x - eyes[1]!.x) ? eyes[0]! : eyes[1]!;
    assert.ok(y > eye.bottom, `the mustache is up in the eyes at ${x}, ${y}`);
    /* Between the eyes: a handlebar's curled tips hang past the corners of a smile. */
    const lip = x! > eyes[0]!.x && x! < eyes[1]!.x ? mouthAt(x!) : null;
    assert.ok(lip === null || y! < lip, `the mustache is down over the mouth at ${x}, ${y} (the mouth is at ${lip})`);
  }
});

test("the crown is on the head: its middle over it, across its top", () => {
  const crown = draws[2]!.groups[0]!.strokes;
  const [x0, x1] = spanOf(crown, 0), [y0, y1] = spanOf(crown, 1);
  const [hx0, hx1] = spanOf([draws[0]!.groups[0]!.strokes[0]!], 0), [top] = spanOf([draws[0]!.groups[0]!.strokes[0]!], 1);
  const middle = (x0! + x1!) / 2;
  assert.ok(middle > hx0! && middle < hx1!, `the crown's middle is at ${middle}, the head spans ${hx0} to ${hx1}`);
  assert.ok(y0! < top! && y1! > top!, `the crown spans ${y0} to ${y1}, the head's top is at ${top}`);
});
