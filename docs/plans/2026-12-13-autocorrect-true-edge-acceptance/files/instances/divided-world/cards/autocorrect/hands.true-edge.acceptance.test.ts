/**
 * Acceptance, Task 2 of docs/plans/2026-12-13-autocorrect-true-edge-plan.md: a finished pick takes its corner. Written from the plan's
 * Spec alone, through hands.ts's public surface (the expected take is computed with fold.ts's own `foldEnd` and `pickTake`, as the
 * spec says).
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { Hands, type HandEvent, type HandSettings, type PieceSpec } from './hands.ts';
import { foldEnd, pickTake } from './fold.ts';

const SETTINGS: HandSettings = { pace: 90, pickMs: 450, give: 34, peekStayMs: 300, peekSettle: 300, reduced: false, slop: 8, cornerDelayMs: 150, author: true };
const ID = 's:0:0';
const piece = (o: Partial<PieceSpec> = {}): PieceSpec => ({ id: ID, strip: 's:0', index: 0, w: 200, h: 20, stuck: [[0, 200, 0]], open: true, under: [], held: false, ...o });
const make = (specs: PieceSpec[], over: Partial<HandSettings> = {}) => {
  const hands = new Hands({ ...SETTINGS, ...over });
  hands.sync(specs);
  return hands;
};
/** Time passes in frames of 16 milliseconds. */
const run = (h: Hands, ms: number) => { for (let t = 0; t < ms; t += 16) h.tick(Math.min(16, ms - t)); };
const near = (actual: number, expected: number, tol: number, what: string) =>
  assert.ok(Math.abs(actual - expected) <= tol, `${what}: ${actual} is not within ${tol} of ${expected}`);
const stuckOf = (h: Hands) => h.view(ID).stuck.map((s) => [...s]);
/** Ticks in frames of 16ms until the tick in which `picked` is said; returns that tick's events (drained). */
const pickUp = (h: Hands): HandEvent[] => {
  for (let i = 0; i < 100; i++) {
    h.tick(16);
    const ev = h.drain();
    if (ev.some((e) => e.kind === 'picked')) return ev;
  }
  throw new Error('the pick never came up');
};
/** The take a finished pick should make, as the spec computes it. */
const takeOf = (side: 'a' | 'b', edge: number, edges: number, room: number, w = 200, h = 20) => pickTake(foldEnd(side, edge, edges, w, h, ID), h, room);
/** A press at an end of a whole piece, held until the pick is up. Returns the hands, the take and the pick's events. */
const picked = (x = 3, side: 'a' | 'b' = 'a') => {
  const hands = make([piece()]);
  assert.equal(hands.press(ID, x, 1), 'pending');
  const events = pickUp(hands);
  const take = side === 'a' ? takeOf('a', 0, 0, 200) : takeOf('b', 200, 0, 200);
  return { hands, take, events };
};
/** What a spec-conforming take must be at least: positive and a sane size, so a case cannot pass on a take that is NaN or 0. */
const sane = (take: number, what = 'take') => assert.ok(take > 16 && take < 25, `${what} is a corner's worth of tape (${take})`);

describe('when a pick comes up, on a whole strip piece at its start', () => {
  test('[holds] `picked` is said once', () => {
    const { hands, events } = picked();
    assert.equal(events.filter((e) => e.kind === 'picked').length, 1);
    assert.deepEqual(events.find((e) => e.kind === 'picked'), { kind: 'picked', piece: ID });
    run(hands, 1000);
    assert.equal(hands.drain().filter((e) => e.kind === 'picked').length, 0, 'said once, not again');
  });
  test('the picked edge moves in by take and becomes a peel line; the other edge is untouched', () => {
    const { hands, take } = picked();
    sane(take);
    const s = stuckOf(hands);
    assert.equal(s.length, 1);
    near(s[0]![0]!, take, 1e-6, 'the new edge');
    assert.equal(s[0]![1], 200, 'the other edge');
    assert.equal(s[0]![2], 1 * 3 + 0, 'start kind 1, end kind as before');
  });
  test('the pick tick holds one change for the strip', () => {
    const { events, take } = picked();
    sane(take);
    const changes = events.filter((e) => e.kind === 'change');
    assert.deepEqual(changes, [{ kind: 'change', strip: 's:0' }]);
  });
  test('view().rolls holds one live roll rooted at the piece end, and the corner is null', () => {
    const { hands, take } = picked();
    sane(take);
    const v = hands.view(ID);
    assert.equal(v.rolls.length, 1);
    const r = v.rolls[0]!;
    near(r.x, take, 1e-6, 'roll x');
    assert.equal(r.side, 'a');
    near(r.rolled, take, 1e-6, 'rolled');
    assert.equal(r.live, true);
    assert.equal(r.from, 0);
    assert.equal(r.cut, 0);
    assert.equal(v.corner, null);
  });
  test('travel().peel does not count the take', () => {
    const { hands, take } = picked();
    sane(take);
    assert.ok(hands.view(ID).stuck[0]![0] > 16, 'the edge has moved by the take');
    assert.equal(hands.travel().peel, 0);
  });
  test('[holds] travel().corner is as on main: the 300ms between cornerDelayMs and pickMs', () => {
    const { hands } = picked();
    near(hands.travel().corner, 300, 1e-6, 'corner ms');
  });
});

describe('on the far end', () => {
  test('side b takes its corner from the right: the edge moves in, the roll is rooted at the piece\'s width', () => {
    const { hands, take } = picked(198, 'b');
    sane(take);
    const s = stuckOf(hands);
    assert.equal(s[0]![0], 0);
    near(s[0]![1]!, 200 - take, 1e-6, 'the new edge');
    assert.equal(s[0]![2], 0 * 3 + 1, 'end kind 1');
    const r = hands.view(ID).rolls;
    assert.equal(r.length, 1);
    near(r[0]!.x, 200 - take, 1e-6, 'roll x');
    assert.equal(r[0]!.side, 'b');
    near(r[0]!.rolled, take, 1e-6, 'rolled');
    assert.equal(r[0]!.live, true);
    assert.equal(r[0]!.from, 200);
    assert.equal(r[0]!.cut, 0);
  });
});

describe('the rest of that hold', () => {
  test('a hand held still moves nothing: same stuck model, no strain, no peel, no unroll', () => {
    const { hands, take } = picked();
    sane(take);
    hands.travel();
    const before = stuckOf(hands);
    near(before[0]![0]!, take, 1e-6, 'the edge starts at the take');
    run(hands, 1500);
    assert.deepEqual(stuckOf(hands), before);
    assert.equal(hands.view(ID).strain, null);
    const t = hands.travel();
    assert.equal(t.peel, 0);
    assert.equal(t.unroll, 0);
  });
  test('a hand moved 20px into the tape, given a second, leaves the edge at e0 + 20 and the peel near 20', () => {
    const { hands, take } = picked(3);
    sane(take);
    hands.travel();
    hands.move(1, 3 + 20);
    run(hands, 1000);
    near(stuckOf(hands)[0]![0]!, take + 20, 0.5, 'the edge');
    near(hands.travel().peel, 20, 0.5, 'travel().peel');
  });
  test('a hand moved 10px back toward the end leaves the edge at e0 - 10: the roll unrolls', () => {
    const { hands, take } = picked(3);
    sane(take);
    hands.travel();
    hands.move(1, 3 - 10);
    run(hands, 1000);
    near(stuckOf(hands)[0]![0]!, take - 10, 0.5, 'the edge');
    assert.ok(hands.travel().unroll > 9, 'tape was pressed back down');
  });
  test('a hand moved back past the end unrolls to the root: the stretch is whole again, no rolls, shares [[0, 1, 0]]', () => {
    const { hands, take } = picked(3);
    sane(take);
    assert.deepEqual(hands.sharesOf('s:0').map((s) => s[2]), [3], 'first the corner was taken');
    hands.move(1, 3 - take - 40);
    run(hands, 2000);
    assert.deepEqual(stuckOf(hands), [[0, 200, 0]]);
    assert.deepEqual(hands.view(ID).rolls, []);
    assert.deepEqual(hands.sharesOf('s:0'), [[0, 1, 0]]);
  });
});

describe('letting go right after the pick', () => {
  test('leaves the roll waiting, rooted at the end', () => {
    const { hands, take } = picked(3);
    sane(take);
    hands.release(1);
    run(hands, 200);
    const r = hands.view(ID).rolls;
    assert.equal(r.length, 1);
    near(r[0]!.x, take, 1e-6, 'x is e0');
    assert.equal(r[0]!.side, 'a');
    near(r[0]!.rolled, take, 1e-6, 'rolled');
    assert.equal(r[0]!.live, false);
    assert.equal(r[0]!.from, 0);
    assert.equal(r[0]!.cut, 0);
  });
  test('saves one stretch [round4(take / 200), 1, 3] on a piece 200 wide', () => {
    const { hands, take } = picked(3);
    sane(take);
    hands.release(1);
    run(hands, 200);
    const shares = hands.sharesOf('s:0');
    assert.equal(shares.length, 1);
    near(shares[0]![0], Math.round((take / 200) * 10_000) / 10_000, 1e-9, 'start share');
    assert.equal(shares[0]![1], 1);
    assert.equal(shares[0]![2], 3);
  });
});

describe('a waiting roll grabbed', () => {
  test('[holds] follows the hand itself, with no offset: pressed 5px ahead of its line and held still, the line comes to the hand', () => {
    const hands = make([piece({ stuck: [[60, 200, 3]] })]);
    assert.equal(hands.press(ID, 65, 1), 'peeling');
    run(hands, 1000);
    near(hands.view(ID).stuck[0]![0], 65, 0.5, 'the line');
  });
});

describe('a key\'s peel', () => {
  test('takes the corner as a hand\'s does, then goes on at pace: 200ms after the pick the edge is past take and within take + pace * 0.25', () => {
    const hands = make([piece()]);
    assert.equal(hands.keyDown('s:0', 'peel'), true);
    pickUp(hands);
    const take = takeOf('a', 0, 0, 200);
    sane(take);
    near(stuckOf(hands)[0]![0]!, take, 1e-6, 'the pick took the corner');
    run(hands, 200);
    const edge = stuckOf(hands)[0]![0]!;
    assert.ok(edge > take, `the edge ${edge} is past the take ${take}`);
    assert.ok(edge <= take + 90 * 0.25 + 1e-6, `the edge ${edge} is within take + pace * 0.25 (${take + 22.5})`);
  });
});

describe('a tear', () => {
  const tearPiece = () => piece({ stuck: [[50, 200, 6]], drops: [50] });
  const pickTear = () => {
    const hands = make([tearPiece()]);
    assert.equal(hands.press(ID, 50, 1), 'pending');
    pickUp(hands);
    return hands;
  };
  test('take is read from the tear\'s own outline; the edge is 50 + take, the roll\'s from is 50 and its cut is 2', () => {
    const take = takeOf('a', 50, 6, 150);
    sane(take, 'tear take');
    const hands = pickTear();
    const s = stuckOf(hands);
    assert.equal(s.length, 1);
    near(s[0]![0]!, 50 + take, 1e-6, 'edge');
    assert.equal(s[0]![1], 200);
    assert.equal(s[0]![2], 1 * 3 + 0, 'a peel line now, the far end as before');
    const r = hands.view(ID).rolls;
    assert.equal(r.length, 1);
    near(r[0]!.x, 50 + take, 1e-6, 'roll x');
    near(r[0]!.rolled, take, 1e-6, 'rolled');
    assert.equal(r[0]!.live, true);
    assert.equal(r[0]!.from, 50);
    assert.equal(r[0]!.cut, 2);
  });
  test('unrolled all the way back, the stretch is [[50, 200, 6]] again', () => {
    const hands = pickTear();
    sane(hands.view(ID).stuck[0]![0] - 50, 'what was taken');
    hands.move(1, 50 - 100);
    run(hands, 2000);
    assert.deepEqual(stuckOf(hands), [[50, 200, 6]]);
  });
});

describe('the roots', () => {
  test('a roll rooted at the piece\'s start has from 0 and cut 0 (a waiting roll saved on main\'s rule)', () => {
    const hands = make([piece({ stuck: [[60, 200, 3]] })]);
    assert.deepEqual(hands.view(ID).rolls, [{ x: 60, side: 'a', rolled: 60, live: false, from: 0, cut: 0 }]);
  });
  test('a roll rooted at the piece\'s end has from = the piece\'s width and cut 0', () => {
    const hands = make([piece({ stuck: [[0, 150, 1]] })]);
    assert.deepEqual(hands.view(ID).rolls, [{ x: 150, side: 'b', rolled: 50, live: false, from: 200, cut: 0 }]);
  });
  test('a roll rooted at a neighbor stretch\'s edge has that edge and cut 1', () => {
    const hands = make([piece({ stuck: [[0, 80, 0], [120, 200, 3]] })]);
    assert.deepEqual(hands.view(ID).rolls, [{ x: 120, side: 'a', rolled: 40, live: false, from: 80, cut: 1 }]);
  });
  test('a roll rooted where a roll fell has the drop and cut 2', () => {
    const hands = make([piece({ stuck: [[100, 200, 3]], drops: [40] })]);
    assert.deepEqual(hands.view(ID).rolls, [{ x: 100, side: 'a', rolled: 60, live: false, from: 40, cut: 2 }]);
  });
});

describe('short stretches', () => {
  test('a piece 20 wide and 20 high, picked at its start: the stretch is [[16, 20, 3]]', () => {
    const hands = make([piece({ w: 20, h: 20, stuck: [[0, 20, 0]] })]);
    assert.equal(hands.press(ID, 3, 1), 'pending');
    const events = pickUp(hands);
    assert.deepEqual(stuckOf(hands), [[16, 20, 3]]);
    assert.deepEqual(events.filter((e) => e.kind === 'change'), [{ kind: 'change', strip: 's:0' }]);
    const r = hands.view(ID).rolls;
    assert.equal(r.length, 1);
    assert.equal(r[0]!.rolled, 16);
  });
  test('[holds] a piece 4 wide is unchanged, [[0, 4, 0]], and says no change', () => {
    const hands = make([piece({ w: 4, stuck: [[0, 4, 0]] })]);
    assert.equal(hands.press(ID, 1, 1), 'pending');
    const events = pickUp(hands);
    assert.deepEqual(stuckOf(hands), [[0, 4, 0]]);
    assert.deepEqual(events.filter((e) => e.kind === 'change'), []);
  });
});

describe('unchanged', () => {
  test('[holds] a pick let go before it is up takes nothing', () => {
    const hands = make([piece()]);
    hands.press(ID, 3, 1);
    run(hands, 300);
    hands.release(1);
    hands.move(1, 100);
    run(hands, 600);
    assert.deepEqual(stuckOf(hands), [[0, 200, 0]]);
    assert.deepEqual(hands.drain(), []);
  });
  test('[holds] a hand that moves past slop before the pick is up peeks and takes nothing', () => {
    const hands = make([piece()]);
    hands.press(ID, 3, 1);
    run(hands, 200);
    hands.move(1, 3 + 9);
    hands.move(1, 40);
    run(hands, 800);
    assert.ok(hands.lifted(), 'it peeked');
    assert.deepEqual(stuckOf(hands), [[0, 200, 0]]);
    assert.deepEqual(hands.drain(), []);
  });
  test('[holds] a reader\'s press never picks', () => {
    const hands = make([piece()], { author: false });
    assert.equal(hands.press(ID, 3, 1), 'peeking');
    run(hands, 1000);
    assert.deepEqual(stuckOf(hands), [[0, 200, 0]]);
    assert.deepEqual(hands.drain(), []);
  });
  test('[holds] a held piece never picks', () => {
    const hands = make([piece({ held: true })]);
    assert.equal(hands.press(ID, 3, 1), 'peeking');
    run(hands, 1000);
    assert.deepEqual(stuckOf(hands), [[0, 200, 0]]);
    assert.deepEqual(hands.drain().filter((e) => e.kind === 'picked' || e.kind === 'change'), []);
  });
  test('[holds] the line never moves before the pick is up', () => {
    const hands = make([piece()]);
    hands.press(ID, 3, 1);
    hands.move(1, 10);
    run(hands, 420);
    assert.deepEqual(stuckOf(hands), [[0, 200, 0]]);
    assert.deepEqual(hands.drain(), []);
  });
});
