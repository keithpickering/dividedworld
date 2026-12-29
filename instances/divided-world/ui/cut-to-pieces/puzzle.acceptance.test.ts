/**
 * Acceptance (docs/plans/2026-12-28-cut-to-pieces-plan.md, Task 1): the jigsaw with no screen. The grid and the picture's height for a post's size,
 * the deal, the pieces' shapes and their order in the heap, a drop, what is kept, and the outline of one piece.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  BURST_MS, GLIMPSE_MS, LEAST_SIDE, PIECES, SHORTEST, SLICE_MS, SNAP, TALLEST,
  deal, drop, gridFor, heapOf, kindOf, outline, parseKept, pictureTall, placed, sidesOf, solved,
  type Count, type Grid, type Kept, type Side, type Sides, type Size,
} from './puzzle.ts';

/** A small seeded generator (mulberry32), so a failing property names a case that runs again. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const whole = (random: () => number, from: number, to: number) => from + Math.floor(random() * (to - from + 1));

/** Every grid with at least 2 columns and 2 rows that makes the count. */
const gridsOf = (count: number): Grid[] => Array.from({ length: count }, (_, i) => i + 1)
  .filter((cols) => cols >= 2 && count % cols === 0 && count / cols >= 2)
  .map((cols) => ({ cols, rows: count / cols }));
const roomy = (p: Size, g: Grid) => p.w / g.cols >= LEAST_SIDE && p.h / g.rows >= LEAST_SIDE;
const off115 = (p: Size, g: Grid) => Math.abs(Math.log((p.w / g.cols) / (p.h / g.rows) / 1.15));
const shorter = (p: Size, g: Grid) => Math.min(p.w / g.cols, p.h / g.rows);

const PICTURES: readonly Size[] = [{ w: 390, h: 560 }, { w: 390, h: 400 }, { w: 900, h: 240 }, { w: 900, h: 560 }, { w: 300, h: 352 }, { w: 640, h: 300 }];

/** Many deals, over every count, several pictures and seeds. */
function* deals(seeds = 25): Generator<{ kept: Kept; picture: Size; count: Count; name: string }> {
  for (const count of PIECES) {
    for (const picture of PICTURES) {
      for (let s = 1; s <= seeds; s++) yield { kept: deal(picture, count, seeded(s * 7919 + count)), picture, count, name: `${count} on ${picture.w} by ${picture.h}, seed ${s}` };
    }
  }
}

const place = (k: Grid, piece: number): [number, number] => [(piece % k.cols) / k.cols, Math.floor(piece / k.cols) / k.rows];
const away = (k: Grid, piece: number, at: readonly [number, number], picture: Size) => {
  const [x, y] = place(k, piece);
  return Math.hypot((at[0] - x) * picture.w, (at[1] - y) * picture.h);
};
const snapOf = (k: Grid, picture: Size) => SNAP * shorter(picture, k);
const withPlaced = (k: Kept, pieces: readonly number[]): Kept => ({ ...k, at: k.at.map((a, i) => (pieces.includes(i) ? null : a)) });
const near = (a: number, b: number, why: string, within = 1e-9) => assert.ok(Math.abs(a - b) <= within, `${why}: ${a} is not ${b}`);
const frozen = (k: Kept): Kept => Object.freeze({ ...k, at: Object.freeze(k.at.map((a) => (a === null ? null : Object.freeze([...a] as [number, number])))) });

test('[holds] the numbers the puzzle is built on', () => {
  assert.deepEqual([...PIECES], [12, 24, 48]);
  assert.deepEqual([TALLEST, SHORTEST, LEAST_SIDE, SNAP, GLIMPSE_MS, SLICE_MS, BURST_MS], [560, 240, 44, 0.22, 800, 800, 800]);
});

describe('the grid', () => {
  const table: readonly (readonly [number, number, readonly (readonly [number, number])[]])[] = [
    [390, 560, [[3, 4], [4, 6], [6, 8]]],
    [390, 400, [[3, 4], [4, 6], [6, 8]]],
    [900, 240, [[6, 2], [8, 3], [12, 4]]],
    [900, 560, [[4, 3], [6, 4], [8, 6]]],
  ];
  test('is the one the examples give', () => {
    for (const [w, h, wanted] of table) {
      PIECES.forEach((count, i) => {
        const { cols, rows } = gridFor({ w, h }, count);
        assert.deepEqual([cols, rows], wanted[i], `${count} on ${w} by ${h}`);
      });
    }
  });

  test('makes the count exactly, with at least 2 columns and 2 rows, on any picture', () => {
    const random = seeded(11);
    for (let i = 0; i < 1500; i++) {
      const picture = { w: whole(random, 30, 2000), h: whole(random, 30, 1200) };
      for (const count of PIECES) {
        const g = gridFor(picture, count);
        assert.ok(Number.isInteger(g.cols) && Number.isInteger(g.rows) && g.cols >= 2 && g.rows >= 2 && g.cols * g.rows === count, `${count} on ${picture.w} by ${picture.h}: ${g.cols} by ${g.rows}`);
      }
    }
  });

  test('is, of the grids with finger-sized cells, the one whose cells are nearest 1.15 wide for 1 tall', () => {
    const random = seeded(12);
    let held = 0;
    for (let i = 0; i < 1500; i++) {
      const picture = { w: whole(random, 90, 1600), h: whole(random, 90, 900) };
      for (const count of PIECES) {
        const fit = gridsOf(count).filter((g) => roomy(picture, g));
        if (fit.length === 0) continue;
        held++;
        const g = gridFor(picture, count);
        const name = `${count} on ${picture.w} by ${picture.h}: ${g.cols} by ${g.rows}`;
        assert.ok(roomy(picture, g), `${name} has cells under ${LEAST_SIDE}px`);
        assert.ok(off115(picture, g) <= Math.min(...fit.map((f) => off115(picture, f))) + 1e-9, `${name} is not the nearest to 1.15`);
      }
    }
    assert.ok(held > 500);
  });

  test('is, where no grid has finger-sized cells, the one whose cells\' shorter side is longest', () => {
    const small = gridFor({ w: 100, h: 560 }, 48);
    assert.deepEqual([small.cols, small.rows], [3, 16]);
    const random = seeded(13);
    let held = 0;
    for (let i = 0; i < 2000; i++) {
      const picture = { w: whole(random, 30, 700), h: whole(random, 30, 700) };
      for (const count of PIECES) {
        if (gridsOf(count).some((g) => roomy(picture, g))) continue;
        held++;
        const g = gridFor(picture, count);
        assert.ok(shorter(picture, g) >= Math.max(...gridsOf(count).map((f) => shorter(picture, f))) - 1e-9, `${count} on ${picture.w} by ${picture.h}: ${g.cols} by ${g.rows}`);
      }
    }
    assert.ok(held > 100);
  });
});

describe('the picture\'s height', () => {
  test('is the one the examples give', () => {
    assert.deepEqual(PIECES.map((c) => pictureTall({ w: 390, h: 100 }, c)), [240, 240, 264]);
    assert.equal(pictureTall({ w: 300, h: 100 }, 48), 352);
    for (const count of PIECES) assert.equal(pictureTall({ w: 390, h: 20000 }, count), 560);
  });

  test('is the post\'s height held between 240 and 560, taller only where the pieces would be under a finger, and 560 where no height serves', () => {
    const random = seeded(14);
    const seen = { held: 0, taller: 0, never: 0 };
    for (let i = 0; i < 1500; i++) {
      const post = { w: whole(random, 60, 1400), h: whole(random, 1, 1500) };
      for (const count of PIECES) {
        const serves = (h: number) => gridsOf(count).some((g) => roomy({ w: post.w, h }, g));
        let want = Math.min(TALLEST, Math.max(SHORTEST, post.h));
        if (serves(want)) seen.held++;
        else {
          while (want < TALLEST && !serves(want)) want++;
          seen[serves(want) ? 'taller' : 'never']++;
        }
        assert.equal(pictureTall(post, count), want, `${count} for a post ${post.w} by ${post.h}`);
      }
    }
    assert.ok(seen.held > 0 && seen.taller > 0 && seen.never > 0, JSON.stringify(seen));
  });
});

describe('a deal', () => {
  test('uses the picture\'s grid and leaves every piece loose', () => {
    for (const { kept, picture, count, name } of deals()) {
      const g = gridFor(picture, count);
      assert.deepEqual([kept.cols, kept.rows], [g.cols, g.rows], name);
      assert.equal(kept.at.length, count, name);
      assert.ok(kept.at.every((a) => a !== null), name);
      assert.ok(Number.isSafeInteger(kept.seed), `${name}: seed ${kept.seed}`);
    }
  });

  test('lays each piece\'s whole cell inside the picture, farther from its place than a drop would click', () => {
    for (const { kept, picture, name } of deals(60)) {
      kept.at.forEach((a, piece) => {
        assert.ok(a, `${name}: piece ${piece}`);
        const [x, y] = a;
        assert.ok(x >= -1e-9 && x <= 1 - 1 / kept.cols + 1e-9 && y >= -1e-9 && y <= 1 - 1 / kept.rows + 1e-9, `${name}: piece ${piece} at ${x}, ${y} is not inside`);
        assert.ok(away(kept, piece, a, picture) > snapOf(kept, picture), `${name}: piece ${piece} lies within a click of its place`);
      });
    }
  });

  test('is the same for the same random, and takes everything from it', (t) => {
    t.mock.method(Math, 'random', () => {
      throw new Error('deal read Math.random');
    });
    for (const count of PIECES) {
      for (let s = 1; s <= 10; s++) {
        const one = deal({ w: 390, h: 560 }, count, seeded(s));
        t.mock.timers.enable({ apis: ['Date'], now: 0 });
        const early = deal({ w: 390, h: 560 }, count, seeded(s));
        t.mock.timers.setTime(2_000_000_000_000);
        const late = deal({ w: 390, h: 560 }, count, seeded(s));
        t.mock.timers.reset();
        assert.deepEqual(early, one);
        assert.deepEqual(late, one);
      }
      assert.notDeepEqual(deal({ w: 390, h: 560 }, count, seeded(1)).at, deal({ w: 390, h: 560 }, count, seeded(2)).at);
    }
  });
});

describe('a piece\'s shape', () => {
  test('is a corner, an edge or an inner piece by where it belongs', () => {
    for (const count of PIECES) {
      for (const g of gridsOf(count)) {
        for (let piece = 0; piece < count; piece++) {
          const col = piece % g.cols;
          const row = Math.floor(piece / g.cols);
          const borders = Number(col === 0) + Number(col === g.cols - 1) + Number(row === 0) + Number(row === g.rows - 1);
          assert.equal(kindOf(g, piece), borders === 2 ? 'corner' : borders === 1 ? 'edge' : 'inner', `${g.cols} by ${g.rows}, piece ${piece}`);
        }
      }
    }
  });

  test('is flat on the picture\'s border, with no nudge, and nowhere else', () => {
    for (const { kept, name } of deals()) {
      for (let piece = 0; piece < kept.at.length; piece++) {
        const s = sidesOf(kept, piece);
        const col = piece % kept.cols;
        const row = Math.floor(piece / kept.cols);
        const border = { top: row === 0, right: col === kept.cols - 1, bottom: row === kept.rows - 1, left: col === 0 };
        for (const side of ['top', 'right', 'bottom', 'left'] as const) {
          if (border[side]) {
            assert.equal(s[side].cut, 0, `${name}: piece ${piece} ${side}`);
            assert.ok(s[side].off === 0, `${name}: piece ${piece} ${side} is flat and nudged ${s[side].off}`);
          } else assert.ok(s[side].cut === 1 || s[side].cut === -1, `${name}: piece ${piece} ${side} is ${s[side].cut}`);
        }
      }
    }
  });

  test('meets its neighbors, a tab to a hole, at the same nudge of at most a tenth', () => {
    for (const { kept, name } of deals()) {
      for (let piece = 0; piece < kept.at.length; piece++) {
        const s = sidesOf(kept, piece);
        for (const side of [s.top, s.right, s.bottom, s.left]) assert.ok(Math.abs(side.off) <= 0.1, `${name}: piece ${piece} nudged ${side.off}`);
        if (piece % kept.cols < kept.cols - 1) {
          const b = sidesOf(kept, piece + 1).left;
          assert.equal(s.right.cut + b.cut, 0, `${name}: pieces ${piece} and ${piece + 1}`);
          assert.equal(s.right.off, b.off, `${name}: pieces ${piece} and ${piece + 1}`);
        }
        if (piece + kept.cols < kept.at.length) {
          const b = sidesOf(kept, piece + kept.cols).top;
          assert.equal(s.bottom.cut + b.cut, 0, `${name}: pieces ${piece} and ${piece + kept.cols}`);
          assert.equal(s.bottom.off, b.off, `${name}: pieces ${piece} and ${piece + kept.cols}`);
        }
      }
    }
  });

  test('comes of the seed and the grid alone, whatever lies where', () => {
    for (const { kept, name } of deals(10)) {
      const all = kept.at.map((_, piece) => sidesOf(kept, piece));
      const moved: Kept = { seed: kept.seed, cols: kept.cols, rows: kept.rows, at: kept.at.map((_, i) => (i % 3 === 0 ? null : [0.01, 0.02] as const)) };
      assert.deepEqual(moved.at.map((_, piece) => sidesOf(moved, piece)), all, name);
    }
  });
});

describe('the heap', () => {
  const rank = { corner: 0, edge: 1, inner: 2 } as const;

  test('holds every loose piece once, corners, then edges, then inner', () => {
    const random = seeded(21);
    for (const { kept, name } of deals()) {
      const some = withPlaced(kept, kept.at.map((_, i) => i).filter(() => random() < 0.4));
      const heap = heapOf(some);
      assert.deepEqual([...heap].sort((a, b) => a - b), some.at.map((a, i) => (a === null ? -1 : i)).filter((i) => i >= 0), name);
      const ranks = heap.map((p) => rank[kindOf(some, p)]);
      assert.deepEqual(ranks, [...ranks].sort((a, b) => a - b), name);
      assert.deepEqual(heapOf(some), heap, `${name}: the order is not the same the second time`);
    }
  });

  test('is mixed by the seed within a kind', () => {
    const orders = new Set<string>();
    let outOfReading = 0;
    for (let s = 1; s <= 30; s++) {
      const kept = deal({ w: 390, h: 560 }, 48, seeded(s));
      const inner = heapOf(kept).filter((p) => kindOf(kept, p) === 'inner');
      assert.equal(inner.length, 24);
      orders.add(inner.join());
      if (inner.join() !== [...inner].sort((a, b) => a - b).join()) outOfReading++;
    }
    assert.ok(outOfReading > 0, 'every seed gives the reading order');
    assert.ok(orders.size > 1, 'every seed gives one order');
  });

  test('loses a placed piece and leaves the others in their order', () => {
    const random = seeded(22);
    for (const { kept, name } of deals(10)) {
      let now = kept;
      let heap = [...heapOf(now)];
      while (heap.length > 0) {
        const gone = heap[Math.floor(random() * heap.length)]!;
        now = withPlaced(now, [gone]);
        heap = heap.filter((p) => p !== gone);
        assert.deepEqual([...heapOf(now)], heap, `${name}: without piece ${gone}`);
      }
    }
  });
});

describe('a drop', () => {
  test('within 0.22 of the piece\'s shorter side of its place puts it in place', () => {
    for (const { kept, picture, name } of deals(8)) {
      const reach = snapOf(kept, picture);
      for (let piece = 0; piece < kept.at.length; piece++) {
        const [x, y] = place(kept, piece);
        for (let turn = 0; turn < 8; turn++) {
          const d = turn % 2 === 0 ? 0.999 * reach : 0.5 * reach;
          const angle = (turn * Math.PI) / 4;
          const after = drop(kept, piece, [x + (d * Math.cos(angle)) / picture.w, y + (d * Math.sin(angle)) / picture.h], picture);
          assert.equal(after.at[piece], null, `${name}: piece ${piece} let go ${d}px off`);
        }
        assert.equal(drop(kept, piece, [x, y], picture).at[piece], null, `${name}: piece ${piece} on its place`);
      }
    }
  });

  test('farther than that leaves it lying where it was let go', () => {
    for (const { kept, picture, name } of deals(8)) {
      const reach = snapOf(kept, picture);
      for (let piece = 0; piece < kept.at.length; piece++) {
        const [x, y] = place(kept, piece);
        for (let turn = 0; turn < 8; turn++) {
          const angle = (turn * Math.PI) / 4;
          const to: [number, number] = [x + (1.001 * reach * Math.cos(angle)) / picture.w, y + (1.001 * reach * Math.sin(angle)) / picture.h];
          const lies = drop(kept, piece, to, picture).at[piece];
          assert.ok(lies, `${name}: piece ${piece} clicked from too far`);
          near(lies[0], to[0], `${name}: piece ${piece} across`);
          near(lies[1], to[1], `${name}: piece ${piece} down`);
        }
      }
    }
  });

  test('outside the picture is held so that 0.7 of the cell stays in, on every side', () => {
    const picture = { w: 390, h: 560 };
    const kept = deal(picture, 24, seeded(3));
    const low = [-0.3 / kept.cols, -0.3 / kept.rows] as const;
    const high = [1 - 0.7 / kept.cols, 1 - 0.7 / kept.rows] as const;
    for (let piece = 0; piece < 24; piece++) {
      const left = drop(kept, piece, [-5, 0.41], picture).at[piece]!;
      near(left[0], low[0], `piece ${piece} past the left`);
      near(left[1], 0.41, `piece ${piece} past the left, down`);
      const right = drop(kept, piece, [5, 0.41], picture).at[piece]!;
      near(right[0], high[0], `piece ${piece} past the right`);
      const top = drop(kept, piece, [0.41, -5], picture).at[piece]!;
      near(top[0], 0.41, `piece ${piece} past the top, across`);
      near(top[1], low[1], `piece ${piece} past the top`);
      const bottom = drop(kept, piece, [0.41, 5], picture).at[piece]!;
      near(bottom[1], high[1], `piece ${piece} past the bottom`);
    }
  });

  test('changes nothing else, and never the state it was given', () => {
    const picture = { w: 390, h: 560 };
    const kept = frozen(deal(picture, 12, seeded(4)));
    const before = structuredClone(kept);
    for (let piece = 0; piece < 12; piece++) {
      for (const to of [place(kept, piece), [0.33, 0.44] as [number, number]]) {
        const after = drop(kept, piece, to, picture);
        assert.deepEqual([after.seed, after.cols, after.rows, after.at.length], [kept.seed, kept.cols, kept.rows, 12]);
        assert.deepEqual(after.at.filter((_, i) => i !== piece), kept.at.filter((_, i) => i !== piece), `piece ${piece}`);
      }
    }
    assert.deepEqual(kept, before);
  });

  test('returns the same object for a piece in place, no piece, or a number that is not finite', () => {
    const picture = { w: 390, h: 560 };
    const kept = withPlaced(deal(picture, 12, seeded(5)), [2]);
    assert.equal(drop(kept, 2, [0.5, 0.5], picture), kept);
    for (const piece of [-1, 12, 99, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) assert.equal(drop(kept, piece, [0.5, 0.5], picture), kept, `piece ${piece}`);
    for (const to of [[Number.NaN, 0.5], [0.5, Number.NaN], [Number.POSITIVE_INFINITY, 0.5], [0.5, Number.NEGATIVE_INFINITY]] as const) {
      assert.equal(drop(kept, 0, to, picture), kept, `to ${to.join()}`);
    }
  });

  test('counts the pieces in place, and the puzzle is solved when all are', () => {
    for (const count of PIECES) {
      const picture = { w: 390, h: 560 };
      let kept = deal(picture, count, seeded(6));
      for (let piece = 0; piece < count; piece++) {
        assert.equal(placed(kept), piece);
        assert.equal(solved(kept), false);
        kept = drop(kept, piece, place(kept, piece), picture);
      }
      assert.equal(placed(kept), count);
      assert.equal(solved(kept), true);
    }
  });
});

describe('what is kept', () => {
  const back = (k: Kept, count: Count) => parseKept(JSON.parse(JSON.stringify(k)), count);
  const good = () => JSON.parse(JSON.stringify(deal({ w: 390, h: 560 }, 12, seeded(8)))) as { seed: number; cols: number; rows: number; at: unknown[] };

  test('comes back from JSON as it was, for a deal and for any state drops reach', () => {
    const random = seeded(31);
    for (const { kept, picture, count, name } of deals(6)) {
      assert.deepEqual(back(kept, count), kept, name);
      let now = kept;
      for (let i = 0; i < 40; i++) {
        const piece = whole(random, 0, count - 1);
        const to: [number, number] = random() < 0.4 ? place(now, piece) : [random() * 3 - 1, random() * 3 - 1];
        now = drop(now, piece, to, picture);
        assert.deepEqual(back(now, count), now, `${name}: after ${i + 1} drops`);
      }
      for (let piece = 0; piece < count; piece++) now = drop(now, piece, place(now, piece), picture);
      assert.deepEqual(back(now, count), now, `${name}: solved`);
    }
  });

  test('is null where it is not an object', () => {
    for (const raw of [null, undefined, 0, 12, '', 'kept', true, [], JSON.stringify(good())]) assert.equal(parseKept(raw, 12), null, String(raw));
  });

  test('is null where the grid does not make the count with at least 2 each way', () => {
    assert.ok(parseKept(good(), 12));
    assert.equal(parseKept(good(), 24), null);
    for (const [cols, rows] of [[1, 12], [12, 1], [3, 3], [6, 4], [-3, -4], [2.5, 4.8], [0, 0], ['3', 4], [null, 4], [undefined, undefined]]) {
      assert.equal(parseKept({ ...good(), cols, rows }, 12), null, `${String(cols)} by ${String(rows)}`);
    }
  });

  test('is null where the seed is not a safe integer', () => {
    assert.ok(parseKept(good(), 12));
    for (const seed of [1.5, 2 ** 53, '1', null, undefined, Number.NaN, Number.POSITIVE_INFINITY]) assert.equal(parseKept({ ...good(), seed }, 12), null, String(seed));
  });

  test('is null where the places are not one for each piece', () => {
    assert.ok(parseKept(good(), 12));
    for (const at of [undefined, null, {}, 'places', [], good().at.slice(1), [...good().at, null]]) assert.equal(parseKept({ ...good(), at }, 12), null, JSON.stringify(at));
  });

  test('is null where a place is neither null nor two finite numbers from -1 to 1', () => {
    const withEntry = (entry: unknown) => ({ ...good(), at: good().at.map((a, i) => (i === 5 ? entry : a)) });
    for (const entry of [null, [-1, -1], [1, 1], [0, 0], [-0.1, 0.9]]) {
      assert.deepEqual(parseKept(withEntry(entry), 12)?.at[5], entry, JSON.stringify(entry));
    }
    for (const entry of [undefined, 0, 'here', {}, [], [0], [0, 0, 0], ['0', 0], [0, null], [Number.NaN, 0], [0, Number.POSITIVE_INFINITY], [1.001, 0], [0, -1.001], [2, 2]]) {
      assert.equal(parseKept(withEntry(entry), 12), null, JSON.stringify(entry) ?? 'undefined');
    }
  });
});

/* The outline is read as SVG path data: every command is turned into points along its curve, and the path is cut at the cell's four corners. */
type Point = readonly [number, number];
interface Run { readonly points: readonly Point[] }

function arcPoints(from: Point, rx: number, ry: number, turn: number, large: number, sweep: number, to: Point): Point[] {
  if (rx === 0 || ry === 0) return [to];
  const phi = (turn * Math.PI) / 180;
  const [cos, sin] = [Math.cos(phi), Math.sin(phi)];
  const [dx, dy] = [(from[0] - to[0]) / 2, (from[1] - to[1]) / 2];
  const [x1, y1] = [cos * dx + sin * dy, -sin * dx + cos * dy];
  let [a, b] = [Math.abs(rx), Math.abs(ry)];
  const grow = (x1 * x1) / (a * a) + (y1 * y1) / (b * b);
  if (grow > 1) [a, b] = [a * Math.sqrt(grow), b * Math.sqrt(grow)];
  const top = a * a * b * b - a * a * y1 * y1 - b * b * x1 * x1;
  const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, top / (a * a * y1 * y1 + b * b * x1 * x1)));
  const [cx1, cy1] = [(k * a * y1) / b, (-k * b * x1) / a];
  const [cx, cy] = [cos * cx1 - sin * cy1 + (from[0] + to[0]) / 2, sin * cx1 + cos * cy1 + (from[1] + to[1]) / 2];
  const start = Math.atan2((y1 - cy1) / b, (x1 - cx1) / a);
  let span = Math.atan2((-y1 - cy1) / b, (-x1 - cx1) / a) - start;
  if (sweep === 0 && span > 0) span -= 2 * Math.PI;
  if (sweep === 1 && span < 0) span += 2 * Math.PI;
  return Array.from({ length: 64 }, (_, i) => {
    const t = start + (span * (i + 1)) / 64;
    return [cx + a * Math.cos(t) * cos - b * Math.sin(t) * sin, cy + a * Math.cos(t) * sin + b * Math.sin(t) * cos] as Point;
  });
}

/** The path as runs of points, one for each command that draws, the closing line included. */
function runs(d: string): Run[] {
  const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) ?? [];
  assert.ok(/^\s*[Mm]/.test(d), `the path does not begin with a move: ${d}`);
  assert.ok(/[Zz]\s*$/.test(d), `the path is not closed: ${d}`);
  const out: Run[] = [];
  let at: Point = [0, 0];
  let start: Point = [0, 0];
  let cubic: Point | null = null;
  let quad: Point | null = null;
  let command = '';
  let i = 0;
  const next = () => {
    const n = Number(tokens[i++]);
    assert.ok(Number.isFinite(n), `the path has a number that is none: ${d}`);
    return n;
  };
  const line = (from: Point, to: Point) => Array.from({ length: 64 }, (_, k) => [from[0] + ((to[0] - from[0]) * (k + 1)) / 64, from[1] + ((to[1] - from[1]) * (k + 1)) / 64] as Point);
  const bezier = (controls: readonly Point[]) => Array.from({ length: 64 }, (_, k) => {
    const t = (k + 1) / 64;
    let p = controls;
    while (p.length > 1) p = p.slice(1).map((q, j) => [p[j]![0] + (q[0] - p[j]![0]) * t, p[j]![1] + (q[1] - p[j]![1]) * t] as Point);
    return p[0]!;
  });
  while (i < tokens.length) {
    if (/^[a-zA-Z]$/.test(tokens[i]!)) command = tokens[i++]!;
    const upper = command.toUpperCase();
    const rel = command !== upper;
    const pair = (): Point => {
      const x = next();
      const y = next();
      return rel ? [at[0] + x, at[1] + y] : [x, y];
    };
    const mirror = (c: Point | null): Point => (c ? [2 * at[0] - c[0], 2 * at[1] - c[1]] : at);
    let points: Point[] = [];
    let c: Point | null = null;
    let q: Point | null = null;
    if (upper === 'M') {
      at = start = pair();
      command = rel ? 'l' : 'L';
      cubic = quad = null;
      continue;
    } else if (upper === 'L') points = line(at, pair());
    else if (upper === 'H') points = line(at, [next() + (rel ? at[0] : 0), at[1]]);
    else if (upper === 'V') points = line(at, [at[0], next() + (rel ? at[1] : 0)]);
    else if (upper === 'C') {
      const c1 = pair();
      c = pair();
      points = bezier([at, c1, c, pair()]);
    } else if (upper === 'S') {
      const c1 = mirror(cubic);
      c = pair();
      points = bezier([at, c1, c, pair()]);
    } else if (upper === 'Q') {
      q = pair();
      points = bezier([at, q, pair()]);
    } else if (upper === 'T') {
      q = mirror(quad);
      points = bezier([at, q, pair()]);
    } else if (upper === 'A') {
      const [rx, ry, turn, large, sweep] = [next(), next(), next(), next(), next()];
      points = arcPoints(at, rx, ry, turn, large, sweep, pair());
    } else if (upper === 'Z') {
      if (Math.hypot(at[0] - start[0], at[1] - start[1]) > 0.01) out.push({ points: line(at, start) });
      at = start;
      command = '';
      cubic = quad = null;
      continue;
    } else assert.fail(`an unread path command "${command}" in ${d}`);
    out.push({ points });
    at = points[points.length - 1]!;
    cubic = c;
    quad = q;
  }
  return out;
}

type Name = 'top' | 'right' | 'bottom' | 'left';
const NAMES: readonly Name[] = ['top', 'right', 'bottom', 'left'];

/** The path's points between each two of the cell's corners, by the side they join. */
function sidesDrawn(d: string, cell: Size, pad: number): Record<Name, Point[]> {
  const corners: Point[] = [[pad, pad], [pad + cell.w, pad], [pad + cell.w, pad + cell.h], [pad, pad + cell.h]];
  const cornerAt = (p: Point) => corners.findIndex((c) => Math.hypot(c[0] - p[0], c[1] - p[1]) < 0.05);
  const all = runs(d);
  assert.ok(all.length > 0, `the path draws nothing: ${d}`);
  const before = (i: number) => all[(i + all.length - 1) % all.length]!.points.at(-1)!;
  const first = all.findIndex((_, i) => cornerAt(before(i)) >= 0);
  assert.ok(first >= 0, `no corner of the cell is on the path: ${d}`);
  const out: Partial<Record<Name, Point[]>> = {};
  let from = cornerAt(before(first));
  let points: Point[] = [before(first)];
  for (let k = 0; k < all.length; k++) {
    const run = all[(first + k) % all.length]!;
    points.push(...run.points);
    const to = cornerAt(run.points.at(-1)!);
    if (to < 0 || to === from) continue;
    const pair = [from, to].sort().join('');
    const name = ({ '01': 'top', '12': 'right', '23': 'bottom', '03': 'left' } as const)[pair as '01' | '12' | '23' | '03'];
    assert.ok(name, `the path goes from one corner straight to the opposite one: ${d}`);
    assert.equal(out[name], undefined, `the ${name} side is drawn twice: ${d}`);
    out[name] = points;
    from = to;
    points = [run.points.at(-1)!];
  }
  for (const name of NAMES) assert.ok(out[name], `the ${name} side does not run from corner to corner: ${d}`);
  return out as Record<Name, Point[]>;
}

/** How far a point stands out of the cell past one side (negative: inside). */
const outward: Record<Name, (p: Point, cell: Size, pad: number) => number> = {
  top: (p, _c, pad) => pad - p[1],
  right: (p, c, pad) => p[0] - (pad + c.w),
  bottom: (p, c, pad) => p[1] - (pad + c.h),
  left: (p, _c, pad) => pad - p[0],
};
const flat: Side = { cut: 0, off: 0 };
const allFlat: Sides = { top: flat, right: flat, bottom: flat, left: flat };
const CELLS: readonly Size[] = [{ w: 100, h: 90 }, { w: 90, h: 100 }, { w: 65, h: 70 }];

describe('the outline', () => {
  test('of a piece with four flat sides is its cell\'s four corners and nothing outside them', () => {
    for (const cell of CELLS) {
      for (const pad of [0, 7, 30]) {
        const d = outline(cell, allFlat, pad);
        const drawn = sidesDrawn(d, cell, pad);
        for (const name of NAMES) for (const p of drawn[name]) assert.ok(Math.abs(outward[name](p, cell, pad)) < 0.01, `${name} leaves the cell's side at ${p.join()}: ${d}`);
        for (const [x, y] of NAMES.flatMap((n) => drawn[n])) assert.ok(x >= pad - 0.01 && x <= pad + cell.w + 0.01 && y >= pad - 0.01 && y <= pad + cell.h + 0.01, `${x},${y} is outside the cell: ${d}`);
      }
    }
  });

  test('is a closed path with a tab standing out, a hole cut in, and a flat side straight, the cell\'s top left at the pad', () => {
    for (const cell of CELLS) {
      const least = 0.1 * Math.min(cell.w, cell.h);
      for (const pad of [20, 41]) {
        for (const name of NAMES) {
          for (const cut of [1, -1] as const) {
            const d = outline(cell, { ...allFlat, [name]: { cut, off: 0.05 } }, pad);
            const drawn = sidesDrawn(d, cell, pad);
            const reach = drawn[name].map((p) => outward[name](p, cell, pad));
            if (cut === 1) assert.ok(Math.max(...reach) > least, `no tab on the ${name}: ${d}`);
            else assert.ok(Math.min(...reach) < -least, `no hole on the ${name}: ${d}`);
            for (const other of NAMES.filter((n) => n !== name)) {
              for (const p of drawn[other]) assert.ok(Math.abs(outward[other](p, cell, pad)) < 0.01, `the flat ${other} side bends at ${p.join()}: ${d}`);
            }
          }
        }
      }
    }
  });

  test('nudges a side\'s middle along the side by its share', () => {
    const cell = { w: 100, h: 90 };
    const pad = 30;
    for (const name of NAMES) {
      const axis = name === 'top' || name === 'bottom' ? 0 : 1;
      const long = axis === 0 ? cell.w : cell.h;
      for (const cut of [1, -1] as const) {
        /* The middle of the knob: between the least and the greatest place along the side of the points that reach at least half as deep as the deepest. */
        const middle = (off: number) => {
          const points = sidesDrawn(outline(cell, { ...allFlat, [name]: { cut, off } }, pad), cell, pad)[name];
          const depth = points.map((p) => cut * outward[name](p, cell, pad));
          const deep = points.filter((_, i) => depth[i]! >= Math.max(...depth) / 2).map((p) => p[axis]);
          return (Math.min(...deep) + Math.max(...deep)) / 2;
        };
        const moved = Math.abs(middle(0.1) - middle(-0.1));
        assert.ok(Math.abs(moved - 0.2 * long) < 0.06 * long, `${name}, cut ${cut}: nudges of 0.1 and -0.1 lie ${moved}px apart, not about ${0.2 * long}`);
      }
    }
  });

  test('of two pieces that meet fits: the side they share is one line', () => {
    const picture = { w: 390, h: 560 };
    for (const count of PIECES) {
      const kept = deal(picture, count, seeded(9));
      const cell = { w: picture.w / kept.cols, h: picture.h / kept.rows };
      const pad = 40;
      const drawn = kept.at.map((_, p) => sidesDrawn(outline(cell, sidesOf(kept, p), pad), cell, pad));
      const fits = (a: readonly Point[], b: readonly Point[], why: string) => {
        for (const [from, to] of [[a, b], [b, a]]) {
          for (const p of from!) assert.ok(Math.min(...to!.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1]))) < 2, `${why}: ${p.join()} has no match`);
        }
      };
      for (let p = 0; p < count; p++) {
        if (p % kept.cols < kept.cols - 1) fits(drawn[p]!.right, drawn[p + 1]!.left.map(([x, y]) => [x + cell.w, y] as Point), `${count}: pieces ${p} and ${p + 1}`);
        if (p + kept.cols < count) fits(drawn[p]!.bottom, drawn[p + kept.cols]!.top.map(([x, y]) => [x, y + cell.h] as Point), `${count}: pieces ${p} and ${p + kept.cols}`);
      }
    }
  });
});
