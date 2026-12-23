/** A wall with a drawing still going on (docs/plans/2026-12-23-graffiti-spray-on-plan.md, Task 1): `Wall.of`'s fifth argument and `nibOf`. */
import assert from 'node:assert/strict';
import { describe, test } from 'vitest';
import { Wall, type WallAct } from './spray.ts';

type Pt = readonly [number, number];
type Of = (acts: readonly WallAct[], layout: Parameters<typeof Wall.of>[1], chunks: [], prev: Wall | null, shown?: ReadonlyMap<string, number>) => Wall;
const of = Wall.of as unknown as Of;
const nibOf = (w: Wall, id: string) => (w as unknown as { nibOf(id: string): { x: number; y: number; can: string } | null }).nibOf(id);

const BOX = { w: 600, h: 400 };
const layout = { box: BOX, emPx: 15 };
/** A group on a box anchor: its strokes in ems round its origin, which is at a share of the box. */
const group = (y: number, can = 'red', points: Pt[] = [[-10, 0], [10, 0]]) => ({ at: [0.5, y], anchor: { kind: 'box' }, unit: 'em', strokes: [{ can, cap: 'fat', points }] });
const draw = (id: string, ...groups: ReturnType<typeof group>[]): WallAct => ({ kind: 'draw', id, payload: { box: { w: 40, h: 26.7 }, groups } });
/** Three draws well apart: at a quarter, a half and three quarters down. */
const ACTS = [draw('a', group(0.2)), draw('b', group(0.5)), draw('c', group(0.8))];

const build = (acts: readonly WallAct[], shown?: Readonly<Record<string, number>>, prev: Wall | null = null) => of(acts, layout, [], prev, shown && new Map(Object.entries(shown)));
/** The points of a grid over the box where the wall has ink, within a band of rows. */
function inkOf(w: Wall, top = 0, bottom = BOX.h): Set<string> {
  const out = new Set<string>();
  for (let y = top + 1; y < bottom; y += 2) for (let x = 1; x < BOX.w; x += 2) if (w.hitAt(x, y)) out.add(`${x},${y}`);
  return out;
}
const A: [number, number] = [40, 120], B: [number, number] = [160, 240], C: [number, number] = [280, 360];
const fieldsOf = (w: Wall, id: string) => w.groups.filter((f) => f.draw === id);
const placeOf = (f: Wall['groups'][number]) => [f.ox, f.oy, f.sx, f.sy, f.scale];
const picture = (w: Wall) => w.groups.map((f) => ({ draw: f.draw, group: f.group, act: f.act, place: placeOf(f), core: [...f.core], drips: f.drips }));
const part = (got: Set<string>, whole: Set<string>) => {
  assert.ok(got.size > 0, 'no ink at all');
  assert.ok(got.size < whole.size, 'all of the ink');
  for (const p of got) assert.ok(whole.has(p), `ink at ${p}, where the whole drawing has none`);
};

describe('Wall.of with drawings still going on', () => {
  test('[holds] with nothing shown in part, the wall is the wall of today', () => {
    const today = picture(Wall.of(ACTS, layout));
    assert.deepEqual(picture(build(ACTS)), today);
    assert.deepEqual(picture(build(ACTS, {})), today);
    assert.deepEqual(picture(build(ACTS, { a: 1, b: 1, c: 1 })), today);
    assert.deepEqual(picture(build(ACTS, { b: 1 })), today);
  });

  test('at a share of 0 a drawing has no ink and the others keep theirs', () => {
    const whole = build(ACTS);
    for (const [id, band] of [['a', A], ['b', B], ['c', C]] as const) {
      const got = build(ACTS, { [id]: 0 });
      assert.equal(inkOf(got, ...band).size, 0, `${id} still has ink`);
      for (const other of [A, B, C].filter((o) => o !== band)) assert.deepEqual(inkOf(got, ...other), inkOf(whole, ...other));
    }
  });

  test('at a share between, a drawing has some of its ink and not all, where the whole one stands, with no drips', () => {
    const whole = build(ACTS);
    const standing = fieldsOf(whole, 'b')[0]!;
    assert.ok(standing.drips.length > 0, 'the whole drawing drips');
    for (const share of [0.25, 0.5, 0.75]) {
      const got = build(ACTS, { b: share });
      part(inkOf(got, ...B), inkOf(whole, ...B));
      const there = fieldsOf(got, 'b');
      assert.equal(there.length, 1);
      assert.deepEqual(placeOf(there[0]!), placeOf(standing), `moved at ${share}`);
      assert.equal(there[0]!.drips.length, 0, `drips at ${share}`);
      assert.deepEqual(inkOf(got, ...A), inkOf(whole, ...A));
      assert.deepEqual(inkOf(got, ...C), inkOf(whole, ...C));
    }
  });

  test('a drawing of two groups goes on one group at a time, neither dripping', () => {
    const acts = [draw('two', group(0.2), group(0.8, 'blue'))];
    const whole = build(acts);
    const early = build(acts, { two: 0.25 });
    part(inkOf(early, ...A), inkOf(whole, ...A));
    assert.equal(inkOf(early, ...C).size, 0);
    const late = build(acts, { two: 0.75 });
    assert.deepEqual(inkOf(late, ...A), inkOf(whole, ...A));
    part(inkOf(late, ...C), inkOf(whole, ...C));
    /* A group not yet started may be in the wall with no ink, or not in it. */
    for (const got of [early, late]) for (const f of fieldsOf(got, 'two').filter((g) => g.inkedAny())) {
      assert.deepEqual(placeOf(f), placeOf(whole.groups[f.group]!));
      assert.equal(f.drips.length, 0);
    }
  });

  test('a later drawing keeps the number it has in the whole wall', () => {
    const whole = build(ACTS);
    for (const share of [0, 0.5]) {
      const got = build(ACTS, { a: share });
      assert.ok(inkOf(got, ...A).size < inkOf(whole, ...A).size, 'the first drawing is still whole');
      for (const id of ['b', 'c']) assert.equal(fieldsOf(got, id)[0]!.act, fieldsOf(whole, id)[0]!.act);
    }
  });

  test('a wall built over the last keeps every other drawing\'s field', () => {
    const before = build(ACTS, { b: 0.25 });
    const earlier = inkOf(before, ...B);
    const after = build(ACTS, { b: 0.75 }, before);
    assert.ok(inkOf(after, ...B).size > earlier.size, 'the drawing going on did not grow');
    for (const id of ['a', 'c']) assert.equal(fieldsOf(after, id)[0], fieldsOf(before, id)[0]);
  });
});

describe('nibOf', () => {
  /* At 15 px an em, a line of 10 ems each way round the middle of the box runs from 150 to 450 px: a share `s` of its 20 ems is at 150 + 300 s. */
  const at = (got: { x: number; y: number; can: string } | null, x: number, y: number, can: string) => {
    assert.ok(got, 'no nozzle');
    assert.ok(Math.abs(got.x - x) <= 1 && Math.abs(got.y - y) <= 1, `the nozzle is at ${got.x},${got.y}, not ${x},${y}`);
    assert.equal(got.can, can);
  };
  test('the nozzle of a drawing going on is where its share of the path ends, in px of the box, with its can', () => {
    for (const share of [0.1, 0.3, 0.5, 0.9]) at(nibOf(build(ACTS, { b: share }), 'b'), 150 + 300 * share, 0.5 * BOX.h, 'red');
  });
  test('the nozzle is on the group being sprayed, at its place along both groups\' path', () => {
    const acts = [draw('two', group(0.2), group(0.8, 'blue'))];
    /* 40 ems of path, 20 a group: the point and its height for each share. */
    for (const [share, x, y, can] of [[0.1, 210, 80, 'red'], [0.25, 300, 80, 'red'], [0.75, 300, 320, 'blue'], [0.9, 390, 320, 'blue']] as const) {
      at(nibOf(build(acts, { two: share }), 'two'), x, y, can);
    }
  });
  test('there is no nozzle for a drawing that is whole, not started or not there', () => {
    assert.equal(nibOf(build(ACTS), 'b'), null);
    assert.equal(nibOf(build(ACTS, { b: 1 }), 'b'), null);
    assert.equal(nibOf(build(ACTS, { b: 0 }), 'b'), null);
    assert.equal(nibOf(build(ACTS, { b: 0.5 }), 'a'), null);
    assert.equal(nibOf(build(ACTS, { b: 0.5 }), 'nothing'), null);
  });
});
