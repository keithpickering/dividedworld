/**
 * Acceptance tests for catching (Task 9): the game's states by `catchGame`, `hit`, `miss`, `tick`, `left` and `again`, where the
 * target shows (`nextHole`), what the pointer crosses (`crossing`), and the holes' numbers.
 * Boundary: instances/divided-world/ui/adflock/toys/catch/model.ts.
 *
 * The model is pure: each call returns the next game and leaves the one it was given as it was.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DOWN_MS, HOLES, UP_MS, again, catchGame, crossing, hit, left, miss, nextHole, tick } from './model.ts';

const TOY = { kind: 'catch', motion: 'whack', sprite: '🤖', hits: 3, seconds: 15, hit: 'POW!', miss: 'MISSED!', timeout: "TIME'S UP!", prize: 'P' } as const;
type Game = ReturnType<typeof catchGame>;
const view = (c: Game) => ({ phase: c.phase, hits: c.hits, misses: c.misses });

test('a new game is ready with no hits and no misses, and has all its seconds left at any time', () => {
  const c = catchGame(TOY);
  assert.deepEqual(view(c), { phase: 'ready', hits: 0, misses: 0 });
  assert.equal(left(c, 0), 15);
  assert.equal(left(c, 123456), 15);
});

test('the first hit starts the game: playing, one hit', () => {
  const g = catchGame(TOY);
  const c = hit(g, 1000);
  assert.deepEqual(view(c), { phase: 'playing', hits: 1, misses: 0 });
});

test('hit, miss, tick and again leave the game they are given as it was', () => {
  const g = catchGame(TOY);
  const before = structuredClone(g);
  const h = hit(g, 1000);
  miss(g, 1000);
  tick(g, 99999);
  again(g);
  assert.deepEqual(g, before);
  assert.deepEqual(view(g), { phase: 'ready', hits: 0, misses: 0 });
  const playing = structuredClone(h);
  hit(h, 1100);
  miss(h, 1100);
  tick(h, 99999);
  assert.deepEqual(h, playing);
});

test('the first miss starts the game too: playing, one miss', () => {
  const g = catchGame(TOY);
  const c = miss(g, 1000);
  assert.deepEqual(view(c), { phase: 'playing', hits: 0, misses: 1 });
});

test('the third hit wins; after a win hits, misses and ticks change nothing', () => {
  let c = catchGame(TOY);
  for (const t of [1000, 1100, 1200]) c = hit(c, t);
  assert.deepEqual(view(c), { phase: 'won', hits: 3, misses: 0 });
  c = hit(c, 1300);
  c = miss(c, 1400);
  c = tick(c, 99999);
  assert.deepEqual(view(c), { phase: 'won', hits: 3, misses: 0 });
});

test('a game still playing 14,999 ms after its start goes on, and at 15,000 ms it times out', () => {
  let c = catchGame(TOY);
  c = hit(c, 1000);
  c = tick(c, 1000 + 14999);
  assert.equal(c.phase, 'playing');
  c = tick(c, 1000 + 15000);
  assert.equal(c.phase, 'timeout');
});

test('after a timeout hits, misses and ticks change nothing', () => {
  let c = catchGame(TOY);
  c = hit(c, 1000);
  c = tick(c, 1000 + 15000);
  const before = view(c);
  assert.equal(before.phase, 'timeout');
  c = hit(c, 17000);
  c = miss(c, 17100);
  c = tick(c, 99999);
  assert.deepEqual(view(c), before);
});

test('left counts whole seconds up from the start: 1 at 14,001 ms in, 15 at 1 ms in', () => {
  let c = catchGame(TOY);
  c = hit(c, 1000);
  assert.equal(left(c, 1000 + 14001), 1);
  assert.equal(left(c, 1000 + 1), 15);
});

test('a game with no seconds has none left and no tick times it out', () => {
  let c = catchGame({ ...TOY, seconds: null });
  assert.equal(left(c, 5000), null);
  c = miss(c, 1000);
  assert.equal(left(c, 999999), null);
  c = tick(c, 1000 + 10_000_000);
  assert.equal(c.phase, 'playing');
});

test('again from a win or a timeout is ready, with no hits and no misses', () => {
  let won = catchGame(TOY);
  for (const t of [1000, 1100, 1200]) won = hit(won, t);
  won = miss(won, 1300);
  assert.equal(won.phase, 'won');
  assert.deepEqual(view(again(won)), { phase: 'ready', hits: 0, misses: 0 });
  let out = catchGame(TOY);
  out = hit(out, 1000);
  out = tick(out, 16000);
  assert.equal(out.phase, 'timeout');
  assert.deepEqual(view(again(out)), { phase: 'ready', hits: 0, misses: 0 });
});

test('nextHole starts at hole 0 with r at 0, never repeats the hole before, and is always one of the six', () => {
  assert.equal(nextHole(null, () => 0), 0);
  for (let prev = 0; prev < 6; prev++) {
    for (let i = 0; i < 1000; i++) {
      const h = nextHole(prev, () => i / 1000);
      assert.notEqual(h, prev, `after ${prev} at r ${i / 1000}`);
      assert.ok(Number.isInteger(h) && h >= 0 && h <= 5, `hole ${h}`);
    }
  }
  for (let i = 0; i < 1000; i++) {
    const h = nextHole(null, () => i / 1000);
    assert.ok(Number.isInteger(h) && h >= 0 && h <= 5, `hole ${h}`);
  }
});

test('crossing: a point inside or on an edge of the rectangle crosses it, one outside does not', () => {
  const rect = { x: 10, y: 10, w: 20, h: 20 };
  assert.equal(crossing(rect, { x: 20, y: 20 }), true);
  assert.equal(crossing(rect, { x: 10, y: 30 }), true);
  assert.equal(crossing(rect, { x: 31, y: 20 }), false);
});

test('the holes: 6, up for 900 ms, down for 400 ms', () => {
  assert.equal(HOLES, 6);
  assert.equal(UP_MS, 900);
  assert.equal(DOWN_MS, 400);
});
