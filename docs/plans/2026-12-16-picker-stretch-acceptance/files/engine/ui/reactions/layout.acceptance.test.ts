/**
 * Acceptance: the picker's layout as a pure module (docs/plans/2026-12-16-picker-stretch-plan.md, Task 1). Written from the
 * plan's Spec before the code; laid in unchanged by the build.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { MIN_TILE, TILE_GAP, boxes, layQuadrant, quadrantWidth, step, type Box, type QuadrantLayout } from './layout.ts';

const L = (mode: 'columns' | 'rows', house: number[], cards: number[]): QuadrantLayout => ({ mode, house, cards });
const B = (x: number, y: number, w: number, h: number): Box => ({ x, y, w, h });

function near(got: readonly Box[], want: readonly Box[]) {
  assert.equal(got.length, want.length);
  want.forEach((w, i) => {
    const g = got[i]!;
    for (const k of ['x', 'y', 'w', 'h'] as const) assert.ok(Math.abs(g[k] - w[k]) < 1e-9, `box ${i} ${k}: ${g[k]} is not ${w[k]}`);
  });
}

describe('the constants', () => {
  test('MIN_TILE is 44 and TILE_GAP is 4 [holds]', () => {
    assert.equal(MIN_TILE, 44);
    assert.equal(TILE_GAP, 4);
  });
});

describe('layQuadrant', () => {
  const table: readonly [number, number, number, QuadrantLayout][] = [
    [4, 0, 222, L('columns', [2, 2], [])],
    [4, 1, 222, L('columns', [2, 2], [1])],
    [4, 3, 222, L('columns', [2, 2], [2, 1])],
    [4, 4, 222, L('columns', [2, 2], [2, 2])],
    [4, 5, 222, L('rows', [2, 2], [4, 1])],
    [4, 1, 151, L('columns', [2, 2], [1])],
    [4, 2, 151, L('columns', [2, 2], [2])],
    [4, 3, 151, L('rows', [2, 2], [3])],
    [4, 4, 151, L('rows', [2, 2], [3, 1])],
    [4, 1, 136, L('rows', [2, 2], [1])],
    [4, 3, 136, L('rows', [2, 2], [2, 1])],
    [4, 2, 163, L('columns', [2, 2], [2])],
    [3, 0, 222, L('columns', [2, 1], [])],
    [2, 1, 222, L('columns', [2], [1])],
    [1, 2, 222, L('columns', [1], [1, 1])],
    [0, 0, 222, L('columns', [], [])],
    [0, 3, 222, L('columns', [2, 1], [])],
    [4, 1, 0, L('rows', [2, 2], [1])],
  ];
  for (const [house, cards, width, want] of table) {
    test(`layQuadrant(${house}, ${cards}, ${width}) is ${want.mode} ${JSON.stringify(want.house)} ${JSON.stringify(want.cards)}`, () => {
      assert.deepEqual(layQuadrant(house, cards, width), want);
    });
  }

  test('the house block is two across and then down: [], [1], [2], [2, 1], [2, 2], [2, 2, 1] for 0 to 5', () => {
    assert.deepEqual([0, 1, 2, 3, 4, 5].map((n) => layQuadrant(n, 0, 222).house), [[], [1], [2], [2, 1], [2, 2], [2, 2, 1]]);
  });

  test('with no house kinds the card kinds are laid as the house, at any width', () => {
    for (const c of [0, 1, 2, 4, 6]) for (const w of [0, 100, 151, 222]) assert.deepEqual(layQuadrant(0, c, w), layQuadrant(c, 0, w));
  });

  test('with no card kinds the mode is columns and cards is empty, at any width', () => {
    for (const h of [0, 1, 2, 3, 4]) for (const w of [0, 100, 222]) {
      const got = layQuadrant(h, 0, w);
      assert.equal(got.mode, 'columns');
      assert.deepEqual(got.cards, []);
    }
  });

  test('a stack holds as many card kinds as the house block has rows: with three house kinds, stacks of two', () => {
    assert.deepEqual(layQuadrant(3, 3, 400), L('columns', [2, 1], [2, 1]));
  });

  test('columns hold exactly when each tile is at least MIN_TILE: three columns hold at 140 and not at 139', () => {
    assert.equal(layQuadrant(4, 1, 140).mode, 'columns');
    assert.equal(layQuadrant(4, 1, 139).mode, 'rows');
  });

  test('a row holds floor((width + gap) / (MIN_TILE + gap)) kinds: 5 at 240, 1 at 0', () => {
    assert.deepEqual(layQuadrant(4, 7, 240), L('rows', [2, 2], [5, 2]));
    assert.deepEqual(layQuadrant(4, 3, 0), L('rows', [2, 2], [1, 1, 1]));
  });
});

describe('boxes', () => {
  const cols = L('columns', [2, 2], []);

  test('Heat with a full house block and no cards is four quarters', () => {
    near(boxes([cols, cols, cols, cols])[0]!, [B(0, 0, .5, .5), B(.5, 0, .5, .5), B(0, .5, .5, .5), B(.5, .5, .5, .5)]);
  });

  test('Hype, one stack of one: the house block in the right two thirds, the card kind on its inner side', () => {
    const got = boxes([cols, L('columns', [2, 2], [1]), cols, cols])[1]!;
    near(got, [B(1 + 1 / 3, 0, 1 / 3, .5), B(1 + 2 / 3, 0, 1 / 3, .5), B(1 + 1 / 3, .5, 1 / 3, .5), B(1 + 2 / 3, .5, 1 / 3, .5), B(1, 0, 1 / 3, 1)]);
  });

  test('Hype, stacks of [2, 1]: the house block in the right half, then a stack of two, then a stack of one', () => {
    const got = boxes([cols, L('columns', [2, 2], [2, 1]), cols, cols])[1]!;
    near(got, [B(1.5, 0, .25, .5), B(1.75, 0, .25, .5), B(1.5, .5, .25, .5), B(1.75, .5, .25, .5), B(1.25, 0, .25, .5), B(1.25, .5, .25, .5), B(1, 0, .25, 1)]);
  });

  test('Groan in rows: the card row over the house block, house boxes returned first', () => {
    const got = boxes([cols, cols, L('rows', [2, 2], [1]), cols])[2]!;
    near(got, [B(0, 1 + 1 / 3, .5, 1 / 3), B(.5, 1 + 1 / 3, .5, 1 / 3), B(0, 1 + 2 / 3, .5, 1 / 3), B(.5, 1 + 2 / 3, .5, 1 / 3), B(0, 1, 1, 1 / 3)]);
  });

  test('Heat with house rows of [2, 1] and no cards: the lone kind takes its whole row', () => {
    near(boxes([L('columns', [2, 1], []), cols, cols, cols])[0]!, [B(0, 0, .5, .5), B(.5, 0, .5, .5), B(0, .5, 1, .5)]);
  });

  test('Calm with no cards has its house block over the whole square (the right side is the outer side)', () => {
    near(boxes([cols, cols, cols, cols])[3]!, [B(1, 1, .5, .5), B(1.5, 1, .5, .5), B(1, 1.5, .5, .5), B(1.5, 1.5, .5, .5)]);
  });

  test('Heat in rows: the card rows under the house block, the row beside it first, each band sharing the width', () => {
    const got = boxes([L('rows', [2, 2], [4, 1]), cols, cols, cols])[0]!;
    near(got, [B(0, 0, .5, .25), B(.5, 0, .5, .25), B(0, .25, .5, .25), B(.5, .25, .5, .25), B(0, .5, .25, .25), B(.25, .5, .25, .25), B(.5, .5, .25, .25), B(.75, .5, .25, .25), B(0, .75, 1, .25)]);
  });

  test('Calm in rows: the card rows over the house block, the row beside it first (so the nearest to it is lowest)', () => {
    const got = boxes([cols, cols, cols, L('rows', [2, 2], [4, 1])])[3]!;
    near(got, [B(1, 1.5, .5, .25), B(1.5, 1.5, .5, .25), B(1, 1.75, .5, .25), B(1.5, 1.75, .5, .25), B(1, 1.25, .25, .25), B(1.25, 1.25, .25, .25), B(1.5, 1.25, .25, .25), B(1.75, 1.25, .25, .25), B(1, 1, 1, .25)]);
  });

  test('a quadrant with no tiles has no boxes', () => {
    const none = L('columns', [], []);
    const got = boxes([none, cols, none, cols]);
    assert.equal(got.length, 4);
    assert.deepEqual(got[0], []);
    assert.deepEqual(got[2], []);
    assert.equal(got[1]!.length, 4);
  });

  test('a quadrant\'s boxes do not overlap and their areas sum to 1, over every layout the table makes', () => {
    const made: QuadrantLayout[] = [];
    for (const h of [1, 2, 3, 4]) for (const c of [0, 1, 2, 3, 5, 6]) for (const w of [0, 100, 151, 222]) made.push(layQuadrant(h, c, w));
    for (let at = 0; at < 4; at++) {
      for (const m of made) {
        const four: [QuadrantLayout, QuadrantLayout, QuadrantLayout, QuadrantLayout] = [cols, cols, cols, cols];
        four[at] = m;
        const got = boxes(four)[at]!;
        assert.ok(Math.abs(got.reduce((s, b) => s + b.w * b.h, 0) - 1) < 1e-9);
        for (let i = 0; i < got.length; i++) for (let j = i + 1; j < got.length; j++) {
          const a = got[i]!;
          const b = got[j]!;
          const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
          const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
          assert.ok(!(ox > 1e-9 && oy > 1e-9), `${JSON.stringify(m)} ${i} ${j}`);
        }
        assert.equal(got.length, m.house.reduce((s, n) => s + n, 0) + m.cards.reduce((s, n) => s + n, 0));
      }
    }
  });
});

describe('step', () => {
  const flat = (ls: Parameters<typeof boxes>[0]) => boxes(ls).flat();
  const cols = L('columns', [2, 2], []);
  const plain = () => flat([cols, cols, cols, cols]);
  const withCard = () => flat([cols, L('columns', [2, 2], [1]), cols, cols]);

  const plainTable: readonly [number, 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown', number | null][] = [
    [1, 'ArrowRight', 4], [3, 'ArrowDown', 9], [0, 'ArrowLeft', null], [0, 'ArrowUp', null], [10, 'ArrowUp', 8], [12, 'ArrowLeft', 9],
  ];
  for (const [from, key, to] of plainTable) {
    test(`sixteen plain tiles: from ${from}, ${key} goes to ${to}`, () => {
      assert.equal(step(plain(), from, key), to);
    });
  }

  const cardTable: readonly [number, 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown', number | null][] = [
    [1, 'ArrowRight', 8], [3, 'ArrowRight', 8], [8, 'ArrowRight', 4], [8, 'ArrowLeft', 1], [8, 'ArrowDown', 13], [13, 'ArrowUp', 8], [14, 'ArrowUp', 7], [4, 'ArrowDown', 6],
  ];
  for (const [from, key, to] of cardTable) {
    test(`Hype with a card kind: from ${from}, ${key} goes to ${to}`, () => {
      assert.equal(step(withCard(), from, key), to);
    });
  }

  test('a tile with nothing beyond it in a direction goes nowhere: the last tile of the sixteen, Right and Down', () => {
    assert.equal(step(plain(), 15, 'ArrowRight'), null);
    assert.equal(step(plain(), 15, 'ArrowDown'), null);
  });

  test('among equal gaps and equal centers the lower index wins', () => {
    const all = [B(0, 0, 1, 1), B(1, 0, 1, 1), B(1, 0, 1, 1)];
    assert.equal(step(all, 0, 'ArrowRight'), 1);
  });

  test('edges that meet within 1e-9 count as touching', () => {
    const all = [B(0, 0, 1, 1), B(1 - 1e-10, 0, 1, 1)];
    assert.equal(step(all, 0, 'ArrowRight'), 1);
  });
});

describe('quadrantWidth', () => {
  test('the popover is 222 whatever the window', () => {
    assert.equal(quadrantWidth('popover', 1024), 222);
    assert.equal(quadrantWidth('popover', 0), 222);
  });
  test('the sheet is floor((window - 32 - 8) / 2) - 24: 151 at 390 and 163 at 414', () => {
    assert.equal(quadrantWidth('sheet', 390), 151);
    assert.equal(quadrantWidth('sheet', 414), 163);
  });
});
