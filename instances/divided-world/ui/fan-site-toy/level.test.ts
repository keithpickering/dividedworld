/**
 * The banner toy's level (docs/plans/2026-12-07-fan-site-banner-plan.md, Task 2): every layout the generator can draw keeps the rules
 * that make it playable and keep the banner's look, over many seeds and the widths a banner is drawn at.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { seededRng } from '../../../../engine/ui/shine/seeded.ts';
import { TAIL, TAIL_COLS } from './art.ts';
import { FLOAT_ROW, TILE } from './numbers.ts';
import { makeLevel, solid, type Level } from './level.ts';

const WIDTHS = [360, 390, 768, 1200, 1440];
const SEEDS = Array.from({ length: 500 }, (_, i) => `seed-${i}`);
function* levels(): Generator<[Level, string, number]> {
  for (const w of WIDTHS) for (const s of SEEDS) yield [makeLevel(w, seededRng(s)), s, w];
}
/** The pits' widths, left to right. */
function pits(l: Level): number[] {
  const out: number[] = [];
  let run = 0;
  for (let c = 0; c < l.cols; c++) {
    if (l.tiles[0]![c] === 'empty') run++;
    else if (run) { out.push(run); run = 0; }
  }
  if (run) out.push(run);
  return out;
}

test('the grid is the banner\'s width in whole tiles, laid from the right edge, with any part tile at the left', () => {
  for (const w of WIDTHS) {
    const l = makeLevel(w, seededRng('a'));
    assert.equal(l.cols, Math.floor(w / TILE));
    assert.equal(l.offset, w - l.cols * TILE);
    assert.equal(l.tiles.length, 4);
    for (const row of l.tiles) assert.equal(row.length, l.cols);
  }
});

test('the mushroom starts standing on ground, at least three tiles from any pit', () => {
  for (const [l, s, w] of levels()) {
    const left = Math.floor(l.start.x), right = Math.ceil(l.start.x + 1.5) - 1;
    for (let c = left; c <= right; c++) assert.equal(l.tiles[0]![c], 'ground', `${s} at ${w}: the start stands on ground`);
    for (let c = Math.max(0, left - 3); c <= Math.min(l.cols - 1, right + 3); c++) assert.notEqual(l.tiles[0]![c], 'empty', `${s} at ${w}: a pit within three tiles of the start`);
  }
});

test('no pit is wider than three tiles, so a running jump clears every one', () => {
  for (const [l, s, w] of levels()) for (const p of pits(l)) assert.ok(p <= 3, `${s} at ${w}: a pit ${p} tiles wide`);
});

test('no column of blocks stands more than two tiles above the ground', () => {
  for (const [l, s, w] of levels()) {
    for (let c = 0; c < l.cols; c++) {
      let h = 0;
      while (h + 1 <= FLOAT_ROW && solid(l, c, h + 1)) h++;
      assert.ok(h <= 2, `${s} at ${w}: column ${c} is ${h} high`);
      if (h > 0) assert.equal(l.tiles[0]![c], 'ground', `${s} at ${w}: column ${c} stands over a pit`);
    }
  }
});

test('floating blocks are in the top row only, with the two rows under them empty and ground below', () => {
  for (const [l, s, w] of levels()) {
    for (let c = 0; c < l.cols; c++) {
      if (!solid(l, c, FLOAT_ROW)) continue;
      assert.ok(!solid(l, c, 1) && !solid(l, c, 2), `${s} at ${w}: something under the floating block at ${c}`);
      assert.equal(l.tiles[0]![c], 'ground', `${s} at ${w}: a floating block over a pit at ${c}`);
    }
  }
});

test('the first and last columns are ground, and the rightmost twelve are the still scene\'s', () => {
  for (const [l, s, w] of levels()) {
    assert.equal(l.tiles[0]![0], 'ground', `${s} at ${w}`);
    for (let k = 0; k < TAIL_COLS; k++) {
      const c = l.cols - 1 - k;
      assert.equal(l.tiles[0]![c], 'ground', `${s} at ${w}: the tail's ground`);
      for (let r = 1; r < 4; r++) {
        const b = TAIL.find((t) => t.col === k && t.row === r);
        assert.equal(l.tiles[r]![c], b ? (b.kind === 'gold' ? 'question' : 'block') : 'empty', `${s} at ${w}: the tail at ${k} from the right, row ${r}`);
      }
    }
  }
});

test('every banner of a tablet\'s width or wider has at least one pit', () => {
  for (const [l, s, w] of levels()) if (w >= 768) assert.ok(pits(l).length > 0, `${s} at ${w}: no pit`);
});

test('the same seed and width give the same level, and different seeds mostly differ', () => {
  assert.deepEqual(makeLevel(1200, seededRng('x')), makeLevel(1200, seededRng('x')));
  let same = 0;
  for (let i = 0; i < 100; i++) if (JSON.stringify(makeLevel(1200, seededRng(`p${i}`)).tiles) === JSON.stringify(makeLevel(1200, seededRng(`q${i}`)).tiles)) same++;
  assert.ok(same <= 10, `${same} of 100 pairs drew the same level`);
});

test('a banner wide enough has pits, steps and floating blocks among its levels', () => {
  const ls = SEEDS.slice(0, 50).map((s) => makeLevel(1200, seededRng(s)));
  assert.ok(ls.some((l) => pits(l).length > 0), 'a pit');
  assert.ok(ls.some((l) => l.tiles[1]!.slice(0, l.cols - TAIL_COLS).includes('block')), 'a step or column');
  assert.ok(ls.some((l) => l.tiles[FLOAT_ROW]!.slice(0, l.cols - TAIL_COLS).includes('question')), 'a ? block');
});
