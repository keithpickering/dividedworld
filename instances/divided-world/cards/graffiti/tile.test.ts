/** Where the Draw tile stands (tile.ts, issue #2461): the rule on plain boxes; e2e/graffiti-tile.spec.ts holds it in a browser. */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { tileSpot, type Body, type Edges } from './tile.ts';

const at = (left: number, top: number, w: number, h: number): Edges => ({ left, top, right: left + w, bottom: top + h });
/** A body 600 wide from (100, 50), its row's one line 36 tall at 400, with 9px over it and 8px under. */
const AREA = at(100, 50, 600, 400);
const WORDS = at(106, 60, 588, 331);
const SIGNATURE = at(106, 444, 588, 2);
const REACT = at(106, 400, 80, 36);
const TILE = { w: 100, h: 44 };
const LEVEL = { right: 692, top: 396 };
const none = (body: Body) => assert.equal(tileSpot(TILE, body), null);

describe('tileSpot, level with the row', () => {
  test("stands at the body's right, 8px in, its middle level with the row's last tile", () => {
    assert.deepEqual(tileSpot(TILE, { area: AREA, row: [REACT], rest: [WORDS, SIGNATURE] }), LEVEL);
  });

  test('is level with the last line of a row that wraps, where that line has room though the first has none', () => {
    assert.deepEqual(tileSpot(TILE, { area: AREA, row: [at(106, 352, 588, 36), REACT], rest: [] }), LEVEL);
  });

  test('keeps 12px from a reaction: at that it has the place, a px nearer it goes over the row', () => {
    /* The tile's left edge is 692 - 100 = 592. */
    assert.deepEqual(tileSpot(TILE, { area: AREA, row: [at(106, 400, 474, 36)], rest: [] }), LEVEL);
    assert.deepEqual(tileSpot(TILE, { area: AREA, row: [at(106, 400, 475, 36)], rest: [] }), { right: 692, top: 348 });
  });

  test('is not beside a first line that reaches down to it, and is beside one that ends as it begins', () => {
    assert.notDeepEqual(tileSpot(TILE, { area: AREA, row: [at(500, 370, 190, 28), REACT], rest: [] }), LEVEL);
    assert.deepEqual(tileSpot(TILE, { area: AREA, row: [at(500, 370, 190, 26), REACT], rest: [] }), LEVEL);
  });

  test('covers nothing over the row or under it, and touching is not covering', () => {
    none({ area: AREA, row: [REACT], rest: [at(106, 60, 588, 342)] });
    none({ area: AREA, row: [REACT], rest: [at(106, 438, 588, 10), WORDS] });
    assert.deepEqual(tileSpot(TILE, { area: AREA, row: [REACT], rest: [at(106, 60, 588, 336)] }), LEVEL);
  });
});

describe('tileSpot, at the foot and over the row', () => {
  test("stands in the body's corner where there is no row, or one that draws nothing", () => {
    const corner = { right: 692, top: 398 };
    assert.deepEqual(tileSpot(TILE, { area: AREA, row: [], rest: [WORDS] }), corner);
    assert.deepEqual(tileSpot(TILE, { area: AREA, row: [at(106, 400, 0, 0)], rest: [WORDS] }), corner);
  });

  test('stands beside a short last line there, and not on a long one', () => {
    assert.notEqual(tileSpot(TILE, { area: AREA, row: [], rest: [at(106, 420, 200, 18)] }), null);
    none({ area: AREA, row: [], rest: [at(106, 420, 500, 18)] });
  });

  test('stands 8px over a full row that has room over it, and has no place where the words come down to the row', () => {
    const full = at(106, 400, 588, 36);
    assert.deepEqual(tileSpot(TILE, { area: AREA, row: [full], rest: [at(106, 60, 588, 288)] }), { right: 692, top: 348 });
    none({ area: AREA, row: [full], rest: [WORDS] });
  });

  test('never leaves the body', () => {
    none({ area: at(100, 50, 600, 50), row: [], rest: [] });
    none({ area: at(100, 50, 100, 400), row: [], rest: [] });
  });
});
