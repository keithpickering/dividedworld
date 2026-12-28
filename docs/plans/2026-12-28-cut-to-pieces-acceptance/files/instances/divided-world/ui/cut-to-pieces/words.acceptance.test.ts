/**
 * Acceptance (docs/plans/2026-12-28-cut-to-pieces-plan.md, Task 1): the puzzle played by keys and buttons, in words. What is said of the puzzle, a
 * piece, its face and a spot, what each press does, and that the whole puzzle can be finished through `press` alone.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { PIECES, deal, heapOf, kindOf, sidesOf, type Count, type Kept } from './puzzle.ts';
import { START, faceWords, opening, press, shapeOf, spotWords, type Face, type Key, type Walk } from './words.ts';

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

/* On 390 by 560 the grids are 3 by 4, 4 by 6 and 6 by 8 (the Task's table). */
const PICTURE = { w: 390, h: 560 };
const dealt = (count: Count, seed = 1): Kept => deal(PICTURE, count, seeded(seed));
const withPlaced = (k: Kept, pieces: readonly number[]): Kept => ({ ...k, at: k.at.map((a, i) => (pieces.includes(i) ? null : a)) });
const placeAll = (k: Kept, but: readonly number[] = []): Kept => ({ ...k, at: k.at.map((a, i) => (but.includes(i) ? a : null)) });
const facesOf = (count: number): Face[] => Array.from({ length: count }, (_, i) => ({ reads: [`word ${i}`], shows: [], covered: i % 5 === 0, panel: false }));
/** The loose piece, moved so that its cell's middle lies over the middle of a spot, pushed a little off it. */
const over = (k: Kept, piece: number, spot: number, dx = 0.3, dy = -0.3): Kept => ({
  ...k,
  at: k.at.map((a, i) => (i === piece ? [(spot % k.cols + dx) / k.cols, (Math.floor(spot / k.cols) + dy) / k.rows] as const : a)),
});

const ARROWS = ['left', 'right', 'up', 'down'] as const;
const KEYS: readonly Key[] = [...ARROWS, 'go', 'back'];
const SIDES = ['top', 'right', 'bottom', 'left'] as const;
const list = (words: readonly string[]) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** What going to a piece says. */
const pieceSaid = (k: Kept, piece: number, faces: readonly Face[]) => `Piece ${heapOf(k).indexOf(piece) + 1} of ${heapOf(k).length}. ${shapeOf(k, piece)} ${faceWords(faces[piece]!)}`;
const solvedWords = 'The post is back together.';

test('[holds] the walk starts on no piece', () => {
  assert.deepEqual(START, { at: null, spot: null });
});

describe('the opening', () => {
  const words: Record<Count, readonly [string, string]> = {
    12: ['This post is in 12 pieces: 4 corners, 6 edges and 2 inner, for 4 rows of 3.', 'Press an arrow to go through them.'],
    24: ['This post is in 24 pieces: 4 corners, 12 edges and 8 inner, for 6 rows of 4.', 'Press an arrow to go through them.'],
    48: ['This post is in 48 pieces: 4 corners, 20 edges and 24 inner, for 8 rows of 6.', 'Press an arrow to go through them.'],
  };
  test('counts the whole puzzle\'s pieces by kind, and its rows', () => {
    for (const count of PIECES) assert.equal(opening(dealt(count)), words[count].join(' '));
  });

  /* Two rows or two columns leave no inner piece. */
  const thin: readonly (readonly [number, number, string])[] = [
    [6, 2, 'This post is in 12 pieces: 4 corners and 8 edges, for 2 rows of 6. Press an arrow to go through them.'],
    [2, 6, 'This post is in 12 pieces: 4 corners and 8 edges, for 6 rows of 2. Press an arrow to go through them.'],
    [2, 12, 'This post is in 24 pieces: 4 corners and 20 edges, for 12 rows of 2. Press an arrow to go through them.'],
  ];
  for (const [cols, rows, said] of thin) {
    test(`leaves out a kind the grid has none of: ${cols} by ${rows}`, () => {
      assert.equal(opening({ seed: 7, cols, rows, at: Array.from({ length: cols * rows }, () => [0.1, 0.1] as const) }), said);
    });
  }

  test('says how many are in place, once some are', () => {
    for (const count of PIECES) {
      const [head, tail] = words[count];
      assert.equal(opening(withPlaced(dealt(count), [3])), `${head} 1 is in place. ${tail}`);
      assert.equal(opening(withPlaced(dealt(count), [0, 1, 5, 7, 8])), `${head} 5 are in place. ${tail}`);
    }
  });
});

describe('a piece\'s shape in words', () => {
  test('says the kind, then its flat sides, tabs and holes, each with its sides from the top around', () => {
    const forms = new Set<string>();
    for (const count of PIECES) {
      for (let s = 1; s <= 40; s++) {
        const kept = dealt(count, s);
        for (let piece = 0; piece < count; piece++) {
          const sides = sidesOf(kept, piece);
          const parts = ([['flat', 'flat', 0], ['tab', 'tabs', 1], ['hole', 'holes', -1]] as const).flatMap(([one, many, cut]) => {
            const where = SIDES.filter((n) => sides[n].cut === cut);
            if (where.length === 0) return [];
            forms.add(`${cut}:${where.length}`);
            return [`${cut !== 0 && where.length > 1 ? many : one} on the ${list(where)}`];
          });
          assert.equal(shapeOf(kept, piece), `${capital(kindOf(kept, piece))} piece. ${capital(parts.join('; '))}.`, `${count}, seed ${s}, piece ${piece}`);
        }
      }
    }
    for (const form of ['0:1', '0:2', '1:1', '1:2', '1:3', '-1:1', '-1:2', '-1:3']) assert.ok(forms.has(form), `no piece tried the form ${form}`);
  });
});

describe('a piece\'s face in words', () => {
  const face = (over: Partial<Face>): Face => ({ reads: [], shows: [], covered: false, panel: false, ...over });
  test('reads its lines', () => {
    assert.equal(faceWords(face({ reads: ['OK here is', 'the castle'] })), 'Reads: “OK here is / the castle”.');
    assert.equal(faceWords(face({ reads: ['castle'] })), 'Reads: “castle”.');
  });

  test('says what it shows, joined with commas and "and"', () => {
    assert.equal(faceWords(face({ shows: ['the author’s avatar'] })), 'Shows the author’s avatar.');
    assert.equal(faceWords(face({ shows: ['the top left of a picture', 'the author’s avatar'] })), 'Shows the top left of a picture and the author’s avatar.');
    assert.equal(faceWords(face({ shows: ['a', 'b', 'c'] })), 'Shows a, b and c.');
  });

  test('says where something covers its words, after what it reads and shows', () => {
    assert.equal(faceWords(face({ covered: true })), 'Something covers its words.');
    assert.equal(faceWords(face({ reads: ['OK here is', 'the castle'], shows: ['the top left of a picture', 'the author’s avatar'], covered: true, panel: true })),
      'Reads: “OK here is / the castle”. Shows the top left of a picture and the author’s avatar. Something covers its words.');
  });

  test('is blank with none of the three, and says where the blank is the author\'s panel', () => {
    assert.equal(faceWords(face({})), 'Blank.');
    assert.equal(faceWords(face({ panel: true })), 'Blank, in the color of the author’s panel.');
    assert.equal(faceWords(face({ reads: ['hi'], panel: true })), 'Reads: “hi”.');
  });
});

/** What a spot says, from the Task's rule. */
function spotSaid(kept: Kept, spot: number, faces: readonly Face[]): string {
  const col = spot % kept.cols;
  const row = Math.floor(spot / kept.cols);
  const head = `Row ${row + 1}, column ${col + 1}.`;
  if (kept.at[spot] === null) return `${head} Filled. ${faceWords(faces[spot]!)}`;
  const sides = sidesOf(kept, spot);
  const flats = SIDES.filter((n) => sides[n].cut === 0);
  const parts = [head];
  if (flats.length > 0) parts.push(`Edge of the post on the ${list(flats)}.`);
  const near = [
    { at: row > 0 ? spot - kept.cols : -1, facing: 'bottom', said: 'Above' },
    { at: col < kept.cols - 1 ? spot + 1 : -1, facing: 'left', said: 'On the right' },
    { at: row < kept.rows - 1 ? spot + kept.cols : -1, facing: 'top', said: 'Below' },
    { at: col > 0 ? spot - 1 : -1, facing: 'right', said: 'On the left' },
  ] as const;
  const there = near.filter((n) => n.at >= 0 && kept.at[n.at] === null);
  for (const n of there) parts.push(`${n.said}, a ${sidesOf(kept, n.at)[n.facing].cut === 1 ? 'tab' : 'hole'}.`, faceWords(faces[n.at]!));
  if (there.length === 0) parts.push('Nothing beside it yet.');
  return parts.join(' ');
}

describe('a spot in words', () => {
  test('says the row and column, then, where it is filled, the piece in it', () => {
    const kept = withPlaced(dealt(24), [0, 6]);
    const faces = facesOf(24);
    assert.equal(spotWords(kept, 0, faces), `Row 1, column 1. Filled. ${faceWords(faces[0]!)}`);
    assert.equal(spotWords(kept, 6, faces), `Row 2, column 3. Filled. ${faceWords(faces[6]!)}`);
  });

  test('says of an empty spot the edges of the post it is on, and that nothing is beside it', () => {
    const kept = dealt(24);
    const faces = facesOf(24);
    assert.equal(spotWords(kept, 0, faces), 'Row 1, column 1. Edge of the post on the top and left. Nothing beside it yet.');
    assert.equal(spotWords(kept, 1, faces), 'Row 1, column 2. Edge of the post on the top. Nothing beside it yet.');
    assert.equal(spotWords(kept, 23, faces), 'Row 6, column 4. Edge of the post on the right and bottom. Nothing beside it yet.');
    assert.equal(spotWords(kept, 5, faces), 'Row 2, column 2. Nothing beside it yet.');
  });

  test('says each neighbor in place: the cut it turns to this spot, then its face, from above around', () => {
    const faces = facesOf(24);
    const all = withPlaced(dealt(24), [1, 4, 6, 9]);
    const facing = (piece: number, side: (typeof SIDES)[number]) => (sidesOf(all, piece)[side].cut === 1 ? 'tab' : 'hole');
    assert.equal(spotWords(all, 5, faces), `Row 2, column 2. Above, a ${facing(1, 'bottom')}. ${faceWords(faces[1]!)} On the right, a ${facing(6, 'left')}. ${faceWords(faces[6]!)} Below, a ${facing(9, 'top')}. ${faceWords(faces[9]!)} On the left, a ${facing(4, 'right')}. ${faceWords(faces[4]!)}`);
    const random = seeded(41);
    for (const count of PIECES) {
      for (let s = 1; s <= 20; s++) {
        const kept = withPlaced(dealt(count, s), Array.from({ length: count }, (_, i) => i).filter(() => random() < 0.5));
        for (let spot = 0; spot < count; spot++) assert.equal(spotWords(kept, spot, facesOf(count)), spotSaid(kept, spot, facesOf(count)), `${count}, seed ${s}, spot ${spot}`);
      }
    }
  });
});

const faces = facesOf(24);
const on = (at: number | null, spot: number | null = null): Walk => ({ at, spot });
/** Pressing on a piece that lies, or on none. */
function goesTo(kept: Kept, walk: Walk, key: Key, piece: number, why: string): void {
  const got = press(kept, walk, key, faces);
  assert.equal(got.did, 'moved', why);
  assert.deepEqual(got.walk, on(piece), why);
  assert.equal(got.said, pieceSaid(kept, piece, faces), why);
  assert.deepEqual(got.kept, kept, why);
}

describe('pressing with nothing picked up', () => {
  test('goes to the heap\'s first piece from no piece, by any arrow or Go', () => {
    const kept = dealt(24);
    for (const key of [...ARROWS, 'go'] as const) goesTo(kept, START, key, heapOf(kept)[0]!, key);
  });

  test('numbers a piece by its place in the heap, of the pieces still loose', () => {
    const kept = withPlaced(dealt(24), [0, 1, 2, 3, 4]);
    const got = press(kept, on(heapOf(kept)[1]!), 'right', faces);
    assert.ok(got.said.startsWith('Piece 3 of 19. '), got.said);
    assert.equal(got.said, pieceSaid(kept, heapOf(kept)[2]!, faces));
  });

  test('goes to the next piece and the last with right and left, round the ends', () => {
    const kept = withPlaced(dealt(24), [3, 9, 14]);
    const heap = heapOf(kept);
    heap.forEach((piece, i) => {
      goesTo(kept, on(piece), 'right', heap[(i + 1) % heap.length]!, `right of ${piece}`);
      goesTo(kept, on(piece), 'left', heap[(i + heap.length - 1) % heap.length]!, `left of ${piece}`);
    });
  });

  test('goes with down and up to the first piece of the next kind and the last, round the ends, past a kind with none loose', () => {
    const whole = dealt(24);
    const edges = whole.at.map((_, i) => i).filter((i) => kindOf(whole, i) === 'edge');
    const corners = whole.at.map((_, i) => i).filter((i) => kindOf(whole, i) === 'corner');
    for (const kept of [whole, withPlaced(whole, edges), withPlaced(whole, corners), withPlaced(whole, [...corners, ...edges])]) {
      const heap = heapOf(kept);
      const kinds = [...new Set(heap.map((p) => kindOf(kept, p)))];
      const firstOf = (i: number) => heap.find((p) => kindOf(kept, p) === kinds[(i + kinds.length) % kinds.length])!;
      for (const piece of heap) {
        const here = kinds.indexOf(kindOf(kept, piece));
        goesTo(kept, on(piece), 'down', firstOf(here + 1), `down from ${piece} with ${kinds.join()}`);
        goesTo(kept, on(piece), 'up', firstOf(here - 1), `up from ${piece} with ${kinds.join()}`);
      }
    }
  });

  test('picks the piece up with Go, over the spot its cell\'s middle lies on', () => {
    const whole = withPlaced(dealt(24), [6]);
    const piece = heapOf(whole)[2]!;
    for (let spot = 0; spot < 24; spot++) {
      for (const [dx, dy] of [[0.3, -0.3], [-0.3, 0.3], [0, 0]] as const) {
        const kept = over(whole, piece, spot, dx, dy);
        const got = press(kept, on(piece), 'go', faces);
        assert.equal(got.did, 'lifted');
        assert.deepEqual(got.walk, on(piece, spot), `over spot ${spot}`);
        assert.equal(got.said, `Picked up. ${spotWords(kept, spot, faces)}`);
        assert.deepEqual(got.kept, kept);
      }
    }
  });

  test('holds that spot inside the grid where the piece\'s middle lies past it', () => {
    const whole = dealt(24);
    const piece = heapOf(whole)[0]!;
    /* 4 columns by 6 rows. A cell 0.3 past the left or top edge has its middle inside; one a whole cell or more past does not. */
    const cases: readonly (readonly [readonly [number, number], number])[] = [[[-1, -1], 0], [[1, -1], 3], [[-1, 1], 20], [[1, 1], 23], [[0.3, -1], 1], [[1, 0.4], 11]];
    for (const [at, spot] of cases) {
      const kept: Kept = { ...whole, at: whole.at.map((a, i) => (i === piece ? at : a)) };
      assert.deepEqual(press(kept, on(piece), 'go', faces).walk, on(piece, spot), `at ${at.join()}`);
    }
  });

  test('does nothing with Back, and says the piece it is on again, or the opening', () => {
    const kept = withPlaced(dealt(24), [2, 8]);
    const none = press(kept, START, 'back', faces);
    assert.deepEqual([none.did, none.walk, none.said], ['moved', START, opening(kept)]);
    assert.deepEqual(none.kept, kept);
    const piece = heapOf(kept)[4]!;
    goesTo(kept, on(piece), 'back', piece, 'back on a piece');
  });

  test('takes a piece that came to be in place some other way as no piece', () => {
    const kept = withPlaced(dealt(24), [7]);
    for (const walk of [on(7), on(7, 3)]) {
      for (const key of [...ARROWS, 'go'] as const) goesTo(kept, walk, key, heapOf(kept)[0]!, `${key} from a placed piece, spot ${walk.spot}`);
      const back = press(kept, walk, 'back', faces);
      assert.deepEqual([back.did, back.said], ['moved', opening(kept)]);
      assert.deepEqual(back.kept, kept);
    }
  });
});

describe('pressing with a piece picked up', () => {
  /* Dealt inside each case: a deal while the suite is collected would fail the suite, and its cases would never be reported. */
  const some = () => {
    const kept = withPlaced(dealt(24), [1, 6, 11]);
    return { kept, piece: heapOf(kept)[3]! };
  };

  test('carries it one spot with an arrow, and says the spot', () => {
    const { kept, piece } = some();
    for (let spot = 0; spot < 24; spot++) {
      const col = spot % 4;
      const row = Math.floor(spot / 4);
      const to = { left: col > 0 ? spot - 1 : null, right: col < 3 ? spot + 1 : null, up: row > 0 ? spot - 4 : null, down: row < 5 ? spot + 4 : null };
      for (const key of ARROWS) {
        const got = press(kept, on(piece, spot), key, faces);
        const next = to[key];
        assert.equal(got.did, 'moved');
        assert.deepEqual(got.walk, on(piece, next ?? spot), `${key} from spot ${spot}`);
        assert.equal(got.said, next === null ? 'That is the edge of the post.' : spotWords(kept, next, faces), `${key} from spot ${spot}`);
        assert.deepEqual(got.kept, kept);
      }
    }
  });

  test('lets it lie where it lay with Back', () => {
    const { kept, piece } = some();
    const got = press(kept, on(piece, piece === 0 ? 2 : 0), 'back', faces);
    assert.equal(got.did, 'back');
    assert.deepEqual(got.walk, on(piece));
    assert.equal(got.said, `Put back. ${pieceSaid(kept, piece, faces)}`);
    assert.deepEqual(got.kept, kept);
  });

  test('drops it back in the heap with Go over any other spot, filled or not', () => {
    const { kept, piece } = some();
    for (let spot = 0; spot < 24; spot++) {
      if (spot === piece) continue;
      const got = press(kept, on(piece, spot), 'go', faces);
      assert.equal(got.did, 'dropped', `spot ${spot}`);
      assert.deepEqual(got.walk, on(piece), `spot ${spot}`);
      assert.equal(got.said, `It does not fit, and drops back in the heap. ${pieceSaid(kept, piece, faces)}`);
      assert.deepEqual(got.kept, kept, `spot ${spot}`);
    }
  });

  test('clicks it in with Go over its own spot, and goes on to the piece after it in the heap, else the one before', () => {
    const { kept } = some();
    const heap = heapOf(kept);
    heap.forEach((p, i) => {
      const got = press(kept, on(p, p), 'go', faces);
      const then = heap[i + 1] ?? heap[i - 1]!;
      assert.equal(got.did, 'clicked');
      assert.deepEqual(got.kept, withPlaced(kept, [p]), `piece ${p}`);
      assert.deepEqual(got.walk, on(then), `after piece ${p}`);
      assert.equal(got.said, `It clicks in. ${pieceSaid(withPlaced(kept, [p]), then, faces)}`);
    });
  });

  test('puts the post back together with the last piece', () => {
    for (const last of [0, 9, 23]) {
      const nearly = placeAll(dealt(24), [last]);
      const got = press(nearly, on(last, last), 'go', faces);
      assert.equal(got.did, 'solved');
      assert.deepEqual(got.kept, placeAll(dealt(24)));
      assert.deepEqual(got.walk, START);
      assert.equal(got.said, 'It clicks in. The post is back together.');
    }
  });

  test('says on a solved puzzle that the post is back together, whatever is pressed, and changes nothing', () => {
    const done = placeAll(dealt(24));
    for (const walk of [START, on(3), on(3, 5)]) {
      for (const key of KEYS) {
        const got = press(done, walk, key, faces);
        assert.deepEqual([got.did, got.said, got.walk], ['moved', solvedWords, walk], `${key} on ${JSON.stringify(walk)}`);
        assert.deepEqual(got.kept, done);
      }
    }
  });
});

describe('any run of presses', () => {
  test('changes what is kept only when a piece clicks in, then by that piece alone, and never the state it was given', () => {
    const random = seeded(51);
    for (const count of PIECES) {
      for (let s = 1; s <= 6; s++) {
        let kept = dealt(count, s);
        let walk: Walk = START;
        const f = facesOf(count);
        for (let i = 0; i < 600; i++) {
          const key = random() < 0.25 ? 'go' : KEYS[Math.floor(random() * KEYS.length)]!;
          const before = structuredClone(kept);
          const was = { ...walk };
          const got = press(kept, walk, key, f);
          assert.deepEqual(kept, before, 'the state given to press was changed');
          assert.deepEqual(walk, was, 'the walk given to press was changed');
          if (got.did === 'clicked' || got.did === 'solved') {
            assert.equal(key, 'go');
            assert.equal(was.spot, was.at);
            assert.deepEqual(got.kept, withPlaced(before, [was.at!]));
          } else assert.deepEqual(got.kept, before, `${got.did} changed what is kept`);
          if (got.walk.at !== null) assert.notEqual(got.kept.at[got.walk.at], null);
          if (got.walk.spot !== null) assert.ok(got.walk.spot >= 0 && got.walk.spot < count);
          kept = got.kept;
          walk = got.walk;
        }
      }
    }
  });

  test('can finish 12, 24 and 48 pieces knowing only that piece n belongs at spot n', () => {
    for (const count of PIECES) {
      for (let s = 1; s <= 8; s++) {
        let kept = dealt(count, s);
        let walk: Walk = START;
        const f = facesOf(count);
        let presses = 0;
        let did = '';
        const hit = (key: Key) => {
          assert.ok(++presses < count * 30, `${count}, seed ${s}: the puzzle is not finishing`);
          const got = press(kept, walk, key, f);
          kept = got.kept;
          walk = got.walk;
          did = got.did;
        };
        hit('right');
        while (kept.at.some((a) => a !== null)) {
          const piece = walk.at;
          assert.ok(piece !== null, `${count}, seed ${s}: on no piece with pieces loose`);
          hit('go');
          assert.equal(did, 'lifted');
          while (walk.spot! % kept.cols < piece % kept.cols) hit('right');
          while (walk.spot! % kept.cols > piece % kept.cols) hit('left');
          while (walk.spot! < piece) hit('down');
          while (walk.spot! > piece) hit('up');
          hit('go');
          assert.equal(kept.at[piece], null, `${count}, seed ${s}: piece ${piece} did not click in`);
        }
        assert.equal(did, 'solved');
      }
    }
  });
});
