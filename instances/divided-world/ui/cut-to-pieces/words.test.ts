import assert from 'node:assert/strict';
import { test } from 'node:test';
import { seeded } from '../seeded.ts';
import { PIECES, deal, heapOf, sidesOf, type Kept } from './puzzle.ts';
import { START, faceWords, opening, press, shapeOf, spotWords, type Face, type Key, type Walk } from './words.ts';

const SIDES = ['top', 'right', 'bottom', 'left'] as const;
const faces: readonly Face[] = Array.from({ length: 48 }, (_, i) => ({ reads: [`word ${i}`], shows: [], covered: false, panel: false }));
const loose = (cols: number, rows: number): Kept => ({ cols, rows, seed: 9, at: Array.from({ length: cols * rows }, () => [0.1, 0.1] as const) });
const without = (k: Kept, ...pieces: number[]): Kept => ({ ...k, at: k.at.map((a, i) => (pieces.includes(i) ? null : a)) });
const lying = (k: Kept, piece: number, to: readonly [number, number]): Kept => ({ ...k, at: k.at.map((a, i) => (i === piece ? to : a)) });
const on = (at: number | null, spot: number | null = null): Walk => ({ at, spot });
const piece = (k: Kept, p: number) => `Piece ${heapOf(k).indexOf(p) + 1} of ${heapOf(k).length}. ${shapeOf(k, p)} ${faceWords(faces[p]!)}`;

test('says the puzzle, leaving out a kind it has none of, and how many are in', () => {
  assert.equal(opening(loose(3, 3)), 'This post is in 9 pieces: 4 corners, 4 edges and 1 inner, for 3 rows of 3. Press an arrow to go through them.');
  assert.equal(opening(without(loose(2, 3), 1)), 'This post is in 6 pieces: 4 corners and 2 edges, for 3 rows of 2. 1 is in place. Press an arrow to go through them.');
  assert.equal(opening(without(loose(2, 2), 0, 1)), 'This post is in 4 pieces: 4 corners, for 2 rows of 2. 2 are in place. Press an arrow to go through them.');
});

test('says a shape by its flat sides, tabs and holes, in that order', () => {
  const k = loose(4, 4);
  assert.equal(shapeOf(k, 0), 'Corner piece. Flat on the top and left; holes on the right and bottom.');
  assert.equal(shapeOf(k, 3), 'Corner piece. Flat on the top and right; tab on the left; hole on the bottom.');
  assert.equal(shapeOf(k, 1), 'Edge piece. Flat on the top; tabs on the right and left; hole on the bottom.');
  assert.equal(shapeOf(k, 8), 'Edge piece. Flat on the left; tab on the right; holes on the top and bottom.');
  assert.equal(shapeOf(k, 9), 'Inner piece. Tabs on the top, right and bottom; hole on the left.');
  assert.equal(shapeOf(k, 10), 'Inner piece. Holes on the top, right, bottom and left.');
});

test('says a face: its lines, what it shows, and a cover, or that it is blank', () => {
  const face = { reads: [] as string[], shows: [] as string[], covered: false, panel: false };
  assert.equal(faceWords(face), 'Blank.');
  assert.equal(faceWords({ ...face, panel: true }), 'Blank, in the color of the author’s panel.');
  assert.equal(faceWords({ ...face, covered: true, panel: true }), 'Something covers its words.');
  assert.equal(faceWords({ ...face, reads: ['a', 'b'], shows: ['x', 'y', 'z'] }), 'Reads: “a / b”. Shows x, y and z.');
});

test('says a spot: its edges, then each neighbor in place with the cut it turns here', () => {
  const k = loose(3, 3);
  assert.equal(spotWords(k, 4, faces), 'Row 2, column 2. Nothing beside it yet.');
  assert.equal(spotWords(k, 6, faces), 'Row 3, column 1. Edge of the post on the bottom and left. Nothing beside it yet.');
  assert.equal(spotWords(without(k, 6), 6, faces), 'Row 3, column 1. Filled. Reads: “word 6”.');
  const beside = (p: number, side: (typeof SIDES)[number]) => (sidesOf(k, p)[side].cut === 1 ? 'tab' : 'hole');
  assert.equal(spotWords(without(k, 1, 3), 0, faces),
    `Row 1, column 1. Edge of the post on the top and left. On the right, a ${beside(1, 'left')}. Reads: “word 1”. Below, a ${beside(3, 'top')}. Reads: “word 3”.`);
  assert.equal(spotWords(without(k, 5, 7), 8, faces),
    `Row 3, column 3. Edge of the post on the right and bottom. Above, a ${beside(5, 'bottom')}. Reads: “word 5”. On the left, a ${beside(7, 'right')}. Reads: “word 7”.`);
});

test('walks the heap round its ends, and the kinds with up and down', () => {
  const k = loose(4, 6);
  const heap = heapOf(k);
  const go = (walk: Walk, key: Key) => press(k, walk, key, faces).walk.at;
  assert.equal(go(START, 'left'), heap[0]);
  assert.equal(go(on(heap[0]!), 'left'), heap[23]);
  assert.equal(go(on(heap[23]!), 'right'), heap[0]);
  assert.equal(go(on(heap[1]!), 'down'), heap[4]);
  assert.equal(go(on(heap[1]!), 'up'), heap[16]);
  assert.equal(go(on(heap[20]!), 'down'), heap[0]);
  assert.equal(go(on(heap[20]!), 'up'), heap[4]);
});

test('lifts over the spot under the cell’s middle, a line between two going on to the next', () => {
  const k = loose(4, 6);
  const over = (to: readonly [number, number]) => press(lying(k, 9, to), on(9), 'go', faces).walk.spot;
  assert.equal(over([0.125, 0]), 1);
  assert.equal(over([0.124, 0]), 0);
  assert.equal(over([0, 0.25]), 8);
  assert.equal(over([-0.2, -0.2]), 0);
  assert.equal(over([0.95, 0.95]), 23);
  assert.ok(Object.is(over([-0.1, -0.05]), 0));
});

test('keeps a carried piece inside the border', () => {
  const k = loose(3, 3);
  const carry = (spot: number, key: Key) => {
    const got = press(k, on(0, spot), key, faces);
    return got.said === 'That is the edge of the post.' ? 'edge' : got.walk.spot;
  };
  assert.deepEqual((['left', 'right', 'up', 'down'] as const).map((key) => carry(4, key)), [3, 5, 1, 7]);
  assert.deepEqual((['left', 'up'] as const).map((key) => carry(0, key)), ['edge', 'edge']);
  assert.deepEqual((['right', 'down'] as const).map((key) => carry(8, key)), ['edge', 'edge']);
});

test('lifts, puts back, drops and clicks, and goes on to the next piece or the last one', () => {
  const k = loose(3, 3);
  const heap = heapOf(k);
  const [first, last] = [heap[0]!, heap[8]!];
  const none = press(k, on(first), 'back', faces);
  assert.deepEqual([none.did, none.walk, none.said], ['moved', on(first), piece(k, first)]);
  const lifted = press(k, on(first), 'go', faces);
  assert.deepEqual([lifted.did, lifted.walk, lifted.said], ['lifted', on(first, 0), `Picked up. ${spotWords(k, 0, faces)}`]);
  const back = press(k, on(first, 4), 'back', faces);
  assert.deepEqual([back.did, back.walk, back.said], ['back', on(first), `Put back. ${piece(k, first)}`]);
  const wrong = press(k, on(first, (first + 1) % 9), 'go', faces);
  assert.deepEqual([wrong.did, wrong.walk, wrong.kept], ['dropped', on(first), k]);
  assert.equal(wrong.said, `It does not fit, and drops back in the heap. ${piece(k, first)}`);
  const middle = press(k, on(heap[3]!, heap[3]!), 'go', faces);
  assert.deepEqual([middle.did, middle.walk, middle.said], ['clicked', on(heap[4]!), `It clicks in. ${piece(without(k, heap[3]!), heap[4]!)}`]);
  assert.deepEqual(press(k, on(last, last), 'go', faces).walk, on(heap[7]!));
  const nearly = without(k, ...heap.slice(1));
  assert.deepEqual(press(nearly, on(first, first), 'go', faces), { kept: without(k, ...heap), walk: START, said: 'It clicks in. The post is back together.', did: 'solved' });
});

test('takes a piece placed some other way as none, and says so little once solved', () => {
  const k = without(loose(3, 3), 4);
  assert.deepEqual(press(k, on(4, 2), 'back', faces), { kept: k, walk: START, said: opening(k), did: 'moved' });
  assert.equal(press(k, on(4, 2), 'go', faces).walk.at, heapOf(k)[0]);
  assert.equal(press(k, on(4, 2), 'go', faces).walk.spot, null);
  const done = without(k, 0, 1, 2, 3, 5, 6, 7, 8);
  assert.deepEqual(press(done, START, 'go', faces), { kept: done, walk: START, said: 'The post is back together.', did: 'moved' });
});

/*
 * A solver that knows only what is said: a piece's flats, tabs and holes, and at each spot its edges, its neighbors' cuts and whether it is filled.
 * It carries each piece to every spot that could take it and tries it there.
 */
function sidesSaid(shape: string): Map<string, 'flat' | 'tab' | 'hole'> {
  const out = new Map<string, 'flat' | 'tab' | 'hole'>();
  for (const [, word, where] of shape.matchAll(/\b([Ff]lat|[Tt]abs?|[Hh]oles?) on the ([^;.]+)/g)) {
    for (const side of where!.match(/top|right|bottom|left/g)!) out.set(side, word!.toLowerCase().replace(/s$/, '') as 'flat' | 'tab' | 'hole');
  }
  return out;
}
function fits(mine: ReadonlyMap<string, string>, spot: string): boolean {
  if (spot.includes('Filled.')) return false;
  const edges: readonly string[] = /Edge of the post on the ([^.]+)\./.exec(spot)?.[1]?.match(/top|right|bottom|left/g) ?? [];
  if (SIDES.some((side) => (mine.get(side) === 'flat') !== edges.includes(side))) return false;
  return [...spot.matchAll(/(Above|On the right|Below|On the left), a (tab|hole)\./g)].every(([, where, cut]) => {
    const side = { Above: 'top', 'On the right': 'right', Below: 'bottom', 'On the left': 'left' }[where!]!;
    return mine.get(side) !== cut;
  });
}

test('can be finished at 12, 24 and 48 pieces by press alone, going by what is said', () => {
  for (const count of PIECES) {
    for (const seed of ['a', 'b', 'c']) {
      let kept = deal({ w: 390, h: 560 }, count, seeded(seed));
      let walk: Walk = START;
      let said = '';
      let presses = 0;
      const hit = (key: Key) => {
        assert.ok(++presses < 60_000, `${count}, seed ${seed}: not finishing`);
        ({ kept, walk, said } = press(kept, walk, key, faces));
      };
      const cols = Number(/rows of (\d+)/.exec(opening(kept))![1]);
      hit('right');
      while (said !== 'It clicks in. The post is back together.') {
        const mine = sidesSaid(said.slice(said.indexOf('Piece ')));
        let clicked = false;
        hit('go');
        for (let spot = 0; spot < count && !clicked; spot++) {
          const [row, col] = [Math.floor(spot / cols) + 1, (spot % cols) + 1];
          let here = said;
          const where = () => /Row (\d+), column (\d+)\./.exec(here)!.slice(1).map(Number) as [number, number];
          while (where()[0] !== row || where()[1] !== col) {
            const [r, c] = where();
            hit(r < row ? 'down' : r > row ? 'up' : c < col ? 'right' : 'left');
            here = said;
          }
          if (!fits(mine, here)) continue;
          hit('go');
          if (said.startsWith('It clicks in.')) clicked = true;
          else {
            assert.ok(said.startsWith('It does not fit'), said);
            hit('go');
          }
        }
        assert.ok(clicked, `${count}, seed ${seed}: no spot took the piece`);
      }
      assert.ok(kept.at.every((a) => a === null));
    }
  }
});
