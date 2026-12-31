/** The picker's layout module: the builder's own cases beside the acceptance pack (invariants, boundaries, tie-breaks). */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { boxes, layQuadrant, quadrantWidth, step, type Box, type QuadrantLayout } from './layout.ts';

const L = (mode: 'columns' | 'rows', house: number[], cards: number[]): QuadrantLayout => ({ mode, house, cards });
const B = (x: number, y: number, w: number, h: number): Box => ({ x, y, w, h });
const four = (l: QuadrantLayout): [QuadrantLayout, QuadrantLayout, QuadrantLayout, QuadrantLayout] => [l, l, l, l];

function overlap(a: Box, b: Box): boolean {
  return Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 1e-9 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 1e-9;
}

function near(got: readonly Box[], want: readonly Box[]) {
  assert.equal(got.length, want.length);
  want.forEach((w, i) => {
    for (const k of ['x', 'y', 'w', 'h'] as const) assert.ok(Math.abs(got[i]![k] - w[k]) < 1e-9, `box ${i} ${k}: ${got[i]![k]} is not ${w[k]}`);
  });
}

describe('layQuadrant boundaries', () => {
  test('the 44px rule is inclusive: 2 stacks at exactly 3 columns hold', () => {
    // house [2,2] + 1 stack = 3 columns: (w - 8) / 3 >= 44 at w = 140, not at 139
    assert.equal(layQuadrant(4, 1, 140).mode, 'columns');
    assert.equal(layQuadrant(4, 1, 139.99).mode, 'rows');
  });
  test('one house kind is one column wide', () => {
    // 1 house + 1 stack = 2 columns: (w - 4) / 2 >= 44 at w = 92
    assert.equal(layQuadrant(1, 1, 92).mode, 'columns');
    assert.equal(layQuadrant(1, 1, 91.99).mode, 'rows');
    // 2 house kinds are two columns wide even with one row
    assert.equal(layQuadrant(2, 1, 140).mode, 'columns');
    assert.equal(layQuadrant(2, 1, 139.99).mode, 'rows');
  });
  test('rows hold floor((width + gap) / 48) kinds, at least one', () => {
    assert.deepEqual(layQuadrant(4, 9, 47).cards, [1, 1, 1, 1, 1, 1, 1, 1, 1]);
    assert.deepEqual(layQuadrant(4, 9, 92).cards, [2, 2, 2, 2, 1]); // (92+4)/48 = 2 exactly
    assert.deepEqual(layQuadrant(4, 9, 91.99).cards, [1, 1, 1, 1, 1, 1, 1, 1, 1]);
    assert.deepEqual(layQuadrant(4, 9, 0).cards, [1, 1, 1, 1, 1, 1, 1, 1, 1]);
  });
  test('rows k edge: width 44 holds one, 140 holds three', () => {
    assert.deepEqual(layQuadrant(4, 5, 44).cards, [1, 1, 1, 1, 1]);
    assert.deepEqual(layQuadrant(4, 7, 140).cards, [3, 3, 1]); // 4 stacks would be 6 columns: rows, (140+4)/48 = 3
    assert.deepEqual(layQuadrant(4, 7, 139).cards, [2, 2, 2, 1]);
  });
  test('a width that is not a number falls to one kind a row', () => {
    assert.deepEqual(layQuadrant(4, 2, NaN), L('rows', [2, 2], [1, 1]));
    assert.deepEqual(layQuadrant(4, 2, -Infinity), L('rows', [2, 2], [1, 1]));
  });
  test('house block counts', () => {
    for (const [n, want] of [[0, []], [1, [1]], [2, [2]], [3, [2, 1]], [4, [2, 2]], [5, [2, 2, 1]]] as const) {
      assert.deepEqual(layQuadrant(n, 0, 222).house, want);
    }
  });
  test('no house kinds lays the cards as the house', () => {
    for (let c = 0; c <= 6; c++) for (const w of [0, 100, 222, 400]) assert.deepEqual(layQuadrant(0, c, w), layQuadrant(c, 0, w));
  });
  test('no cards is columns with no stacks, whatever the width', () => {
    for (const w of [0, 50, 222]) assert.deepEqual(layQuadrant(3, 0, w), L('columns', [2, 1], []));
  });
  test('stacks hold as many kinds as the house has rows', () => {
    assert.deepEqual(layQuadrant(1, 5, 1000).cards, [1, 1, 1, 1, 1]);
    assert.deepEqual(layQuadrant(3, 5, 1000).cards, [2, 2, 1]);
    assert.deepEqual(layQuadrant(5, 7, 1000).cards, [3, 3, 1]);
  });
});

describe('boxes', () => {
  test('a hand-built layout with no kinds has no boxes', () => {
    for (const mode of ['columns', 'rows'] as const) assert.deepEqual(boxes(four(L(mode, [], []))).flat(), []);
  });
  test('Heat columns [2,1] with a stack: house at the left, stack inward', () => {
    near(boxes(four(L('columns', [2, 1], [2])))[0]!, [B(0, 0, 1 / 3, 0.5), B(1 / 3, 0, 1 / 3, 0.5), B(0, 0.5, 2 / 3, 0.5), B(2 / 3, 0, 1 / 3, 0.5), B(2 / 3, 0.5, 1 / 3, 0.5)]);
  });
  test('Calm columns put the house at the right of its square and stacks inward (leftward)', () => {
    near(boxes(four(L('columns', [1], [1, 1])))[3]!, [B(1 + 2 / 3, 1, 1 / 3, 1), B(1 + 1 / 3, 1, 1 / 3, 1), B(1, 1, 1 / 3, 1)]);
  });
  test('Groan columns put the house at the left', () => {
    near(boxes(four(L('columns', [1], [1])))[2]!, [B(0, 1, 0.5, 1), B(0.5, 1, 0.5, 1)]);
  });
  test('rows: Heat and Hype put the card rows under the house, nearest first', () => {
    const l = L('rows', [2], [1, 1]);
    for (const q of [0, 1]) {
      const ox = q;
      near(boxes(four(l))[q]!, [B(ox, 0, 0.5, 1 / 3), B(ox + 0.5, 0, 0.5, 1 / 3), B(ox, 1 / 3, 1, 1 / 3), B(ox, 2 / 3, 1, 1 / 3)]);
    }
  });
  test('rows: Groan puts the card rows over the house, the row beside the house just above it', () => {
    near(boxes(four(L('rows', [2], [1, 2, 1])))[2]!, [
      B(0, 1.75, 0.5, 0.25), B(0.5, 1.75, 0.5, 0.25), // house, the bottom band
      B(0, 1.5, 1, 0.25), // cards[0], just above the house
      B(0, 1.25, 0.5, 0.25), B(0.5, 1.25, 0.5, 0.25), // cards[1]
      B(0, 1, 1, 0.25), // cards[2], the top band
    ]);
  });
  test('columns: Hype with several stacks puts them inward, in order', () => {
    near(boxes(four(L('columns', [2, 2], [2, 2, 1])))[1]!, [
      B(1.6, 0, 0.2, 0.5), B(1.8, 0, 0.2, 0.5), B(1.6, 0.5, 0.2, 0.5), B(1.8, 0.5, 0.2, 0.5),
      B(1.4, 0, 0.2, 0.5), B(1.4, 0.5, 0.2, 0.5),
      B(1.2, 0, 0.2, 0.5), B(1.2, 0.5, 0.2, 0.5),
      B(1, 0, 0.2, 1),
    ]);
  });
  test('rows: Calm puts the card rows over the house, the row beside the house nearest it', () => {
    const l = L('rows', [2], [2, 1]);
    near(boxes(four(l))[3]!, [B(1, 1 + 2 / 3, 0.5, 1 / 3), B(1.5, 1 + 2 / 3, 0.5, 1 / 3), B(1, 1 + 1 / 3, 0.5, 1 / 3), B(1.5, 1 + 1 / 3, 0.5, 1 / 3), B(1, 1, 1, 1 / 3)]);
  });
  test('a quadrant with no tiles has no boxes', () => {
    const e = L('columns', [], []);
    assert.deepEqual(boxes([e, L('columns', [1], []), e, e]).map((q) => q.length), [0, 1, 0, 0]);
  });
  test('boxes never overlap and fill the square, over many layouts', () => {
    for (let h = 0; h <= 6; h++) for (let c = 0; c <= 8; c++) for (const w of [0, 90, 151, 222, 500]) {
      const lay = layQuadrant(h, c, w);
      const all = boxes(four(lay));
      all.forEach((q, qi) => {
        assert.equal(q.length, h + c, `${h},${c},${w} q${qi}`);
        if (q.length === 0) return;
        assert.ok(Math.abs(q.reduce((s, b) => s + b.w * b.h, 0) - 1) < 1e-9, `area ${h},${c},${w}`);
        const ox = qi % 2, oy = Math.floor(qi / 2);
        for (const b of q) {
          assert.ok(b.x >= ox - 1e-9 && b.y >= oy - 1e-9 && b.x + b.w <= ox + 1 + 1e-9 && b.y + b.h <= oy + 1 + 1e-9, 'inside');
          assert.ok(b.w > 0 && b.h > 0);
        }
        for (let i = 0; i < q.length; i++) for (let j = i + 1; j < q.length; j++) assert.ok(!overlap(q[i]!, q[j]!), `overlap ${h},${c},${w} q${qi} ${i},${j}`);
      });
    }
  });
});

describe('step', () => {
  test('null for an index out of range', () => {
    assert.equal(step([B(0, 0, 1, 1)], 3, 'ArrowRight'), null);
  });
  test('a candidate that only touches along the edge is not one', () => {
    const all = [B(0, 0, 0.5, 0.5), B(0.5, 0.5, 0.5, 0.5)];
    assert.equal(step(all, 0, 'ArrowRight'), null);
    assert.equal(step(all, 0, 'ArrowDown'), null);
    assert.equal(step(all, 1, 'ArrowLeft'), null);
    assert.equal(step(all, 1, 'ArrowUp'), null);
  });
  test('edges are compared with a 1e-9 tolerance', () => {
    const all = [B(0, 0, 0.5, 0.5), B(0.5 - 5e-10, 0, 0.5, 0.5), B(0.5 + 5e-10, 0.25, 0.5, 0.5)];
    assert.equal(step(all, 0, 'ArrowRight'), 1); // starts 5e-10 inside the edge: still at or past it
    const overlapped = [B(0, 0, 0.5, 0.5), B(0.5 - 2e-9, 0, 0.5, 0.5)];
    assert.equal(step(overlapped, 0, 'ArrowRight'), null);
    const sliver = [B(0, 0, 0.5, 0.5), B(0.5, 0.5 - 5e-10, 0.5, 0.5)];
    assert.equal(step(sliver, 0, 'ArrowRight'), null); // vertical overlap not more than nothing
    const real = [B(0, 0, 0.5, 0.5), B(0.5, 0.5 - 2e-9, 0.5, 0.5)];
    assert.equal(step(real, 0, 'ArrowRight'), 1);
  });
  test('the nearest gap wins over a better-centered farther one', () => {
    const all = [B(0, 0, 1, 1), B(1, 0, 1, 0.5), B(1.5, 0, 1, 1)];
    assert.equal(step(all, 0, 'ArrowRight'), 1);
  });
  test('equal gaps (within tolerance) go to the nearer center across, then the lower index', () => {
    // from's center is .5; the three candidates' centers are .15, .45 and .75, and 2 starts 5e-10 later than the rest
    const near3 = [B(0, 0.4, 1, 0.2), B(1, 0, 1, 0.3), B(1 + 5e-10, 0.3, 1, 0.3), B(1, 0.6, 1, 0.3)];
    assert.equal(step(near3, 0, 'ArrowRight'), 2);
    // a farther gap loses even to a better-centered tile; a gap just past the tolerance loses to the nearer one
    const past = [B(0, 0.4, 1, 0.2), B(1 + 2e-9, 0.4, 1, 0.2), B(1, 0.3, 1, 0.3)];
    assert.equal(step(past, 0, 'ArrowRight'), 2);
    // two tiles .25 away on either side: the lower index wins, whichever box it is
    const equal = [B(0, 0.4, 1, 0.2), B(1, 0.5, 1, 0.5), B(1, 0, 1, 0.5)];
    assert.equal(step(equal, 0, 'ArrowRight'), 1);
    assert.equal(step([equal[0]!, equal[2]!, equal[1]!], 0, 'ArrowRight'), 1);
  });
  test('the four keys mirror each other', () => {
    const all = [B(1, 1, 1, 1), B(2, 1, 1, 1), B(0, 1, 1, 1), B(1, 0, 1, 1), B(1, 2, 1, 1)];
    assert.equal(step(all, 0, 'ArrowRight'), 1);
    assert.equal(step(all, 0, 'ArrowLeft'), 2);
    assert.equal(step(all, 0, 'ArrowUp'), 3);
    assert.equal(step(all, 0, 'ArrowDown'), 4);
    assert.equal(step(all, 1, 'ArrowRight'), null);
    assert.equal(step(all, 2, 'ArrowLeft'), null);
    assert.equal(step(all, 3, 'ArrowUp'), null);
    assert.equal(step(all, 4, 'ArrowDown'), null);
  });
  test('Left, Up and Down share the tie-break order (nearer center, then lower index)', () => {
    const left = [B(2, 0.4, 1, 0.2), B(1, 0.5, 1, 0.5), B(1, 0, 1, 0.5), B(1, 0.35, 1, 0.1)];
    assert.equal(step(left, 0, 'ArrowLeft'), 3);
    assert.equal(step([left[0]!, left[1]!, left[2]!], 0, 'ArrowLeft'), 1);
    assert.equal(step([left[0]!, left[2]!, left[1]!], 0, 'ArrowLeft'), 1);
    const up = [B(0.4, 2, 0.2, 1), B(0, 1, 0.5, 1), B(0.5, 1, 0.5, 1)];
    assert.equal(step(up, 0, 'ArrowUp'), 1);
    const down = [B(0.4, 0, 0.2, 1), B(0.5, 1, 0.5, 1), B(0, 1, 0.5, 1)];
    assert.equal(step(down, 0, 'ArrowDown'), 1);
  });
  test('a candidate behind the tile is never chosen', () => {
    const all = [B(1, 0, 1, 1), B(0, 0, 1, 1)];
    assert.equal(step(all, 0, 'ArrowRight'), null);
    assert.equal(step(all, 1, 'ArrowLeft'), null);
  });
});

describe('quadrantWidth', () => {
  test('popover is 222 whatever the window', () => {
    assert.equal(quadrantWidth('popover', 100), 222);
    assert.equal(quadrantWidth('popover', 2000), 222);
  });
  test('sheet is floor((windowWidth - 32 - 8) / 2) - 24', () => {
    assert.equal(quadrantWidth('sheet', 390), 151);
    assert.equal(quadrantWidth('sheet', 414), 163);
    assert.equal(quadrantWidth('sheet', 415), 163);
    assert.equal(quadrantWidth('sheet', 416), 164);
  });
});

describe('one row in the side layout', () => {
  const card = L('columns', [4], [1]);
  test('a run of 4 and a card kind are five columns, the house four of them, outward to the right in the right-hand quadrants', () => {
    const [heat, hype, groan, calm] = boxes([card, card, card, card]);
    near(heat!, [B(0, 0, .2, 1), B(.2, 0, .2, 1), B(.4, 0, .2, 1), B(.6, 0, .2, 1), B(.8, 0, .2, 1)]);
    near(hype!, [B(1.2, 0, .2, 1), B(1.4, 0, .2, 1), B(1.6, 0, .2, 1), B(1.8, 0, .2, 1), B(1, 0, .2, 1)]);
    near(groan!, [B(0, 1, .2, 1), B(.2, 1, .2, 1), B(.4, 1, .2, 1), B(.6, 1, .2, 1), B(.8, 1, .2, 1)]);
    near(calm!, [B(1.2, 1, .2, 1), B(1.4, 1, .2, 1), B(1.6, 1, .2, 1), B(1.8, 1, .2, 1), B(1, 1, .2, 1)]);
    for (const q of [heat!, hype!, groan!, calm!]) for (const [i, a] of q.entries()) for (const b of q.slice(i + 1)) assert.ok(!overlap(a, b));
  });
  test('two card kinds stand one column each', () => {
    near(boxes(four(L('columns', [4], [1, 1])))[0]!, [0, 1, 2, 3, 4, 5].map((i) => B(i / 6, 0, 1 / 6, 1)));
    near(boxes(four(L('columns', [4], [1, 1])))[1]!, [B(1 + 2 / 6, 0, 1 / 6, 1), B(1 + 3 / 6, 0, 1 / 6, 1), B(1 + 4 / 6, 0, 1 / 6, 1), B(1 + 5 / 6, 0, 1 / 6, 1), B(1 + 1 / 6, 0, 1 / 6, 1), B(1, 0, 1 / 6, 1)]);
  });
  test('the arrows walk the row and cross into the quadrant beside and below', () => {
    const all = boxes(four(card)).flat();
    assert.equal(step(all, 3, 'ArrowRight'), 4); // the card kind, at the end of the house block
    assert.equal(step(all, 4, 'ArrowRight'), 9); // into Hype, whose card kind stands first
    assert.equal(step(all, 9, 'ArrowRight'), 5);
    assert.equal(step(all, 0, 'ArrowDown'), 10);
    assert.equal(step(all, 0, 'ArrowUp'), null);
  });
  test('the guess for the side layout takes less from the room than the sheet does', () => {
    assert.equal(quadrantWidth('side', 714), 321);
    assert.equal(quadrantWidth('side', 537), 232);
  });
});
