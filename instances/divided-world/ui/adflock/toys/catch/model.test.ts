/**
 * The catching model's own tests (docs/plans/2026-12-19-adflock-toys-plan.md, Task 9), beside the acceptance pack's: the edges the pack
 * leaves out (an exact last second, a one-hit game, a miss before the clock, every hole after every other, the crossing's edges).
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { again, catchGame, crossing, hit, left, miss, nextHole, tick } from './model.ts';

const WHACK = { kind: 'catch', motion: 'whack', sprite: '🤖', hits: 3, seconds: 15, hit: 'POW!', miss: 'MISSED!', timeout: "TIME'S UP!", prize: 'P' } as const;
const FLY = { ...WHACK, motion: 'fly', hits: 1, seconds: null } as const;

test('a game is ready and untouched by a tick before its first press', () => {
  const c = catchGame(WHACK);
  assert.equal(tick(c, 10 ** 9).phase, 'ready');
  assert.equal(left(tick(c, 10 ** 9), 10 ** 9), 15);
});

test('misses are counted and do not win', () => {
  let c = catchGame(WHACK);
  for (const t of [1000, 1010, 1020, 1030]) c = miss(c, t);
  assert.deepEqual([c.phase, c.hits, c.misses], ['playing', 0, 4]);
});

test('the first press sets the start and a later one does not move it', () => {
  let c = hit(catchGame(WHACK), 1000);
  c = miss(c, 9000);
  assert.equal(left(c, 1000 + 14001), 1);
  assert.equal(tick(c, 16000).phase, 'timeout');
});

test('left is 0 at the last moment, never negative, and is 1 at a whole second left', () => {
  const c = hit(catchGame(WHACK), 0);
  assert.equal(left(c, 14000), 1);
  assert.equal(left(c, 15000), 0);
  assert.equal(left(c, 99999), 0);
});

test('a one-hit game is won by its first hit', () => {
  assert.equal(hit(catchGame(FLY), 5).phase, 'won');
});

test('a hit that wins on the last millisecond still wins, and one after the limit times out', () => {
  let c = hit(catchGame(WHACK), 0);
  c = hit(c, 14000);
  assert.equal(hit(c, 14999).phase, 'won');
  assert.equal(hit(c, 15000).phase, 'timeout');
  assert.equal(hit(c, 15000).hits, 2);
});

test('again keeps the toy: the next game has the same limit', () => {
  const c = again(tick(hit(catchGame(WHACK), 0), 20000));
  assert.equal(left(c, 0), 15);
  assert.equal(hit(c, 50).phase, 'playing');
});

test('nextHole reaches every other hole and honors r just below 1', () => {
  for (let prev = 0; prev < 6; prev++) {
    const seen = new Set<number>();
    for (let i = 0; i < 1000; i++) seen.add(nextHole(prev, () => i / 1000));
    assert.equal(seen.size, 5);
    assert.equal(seen.has(prev), false);
  }
  assert.equal(nextHole(5, () => 0.9999999), 4);
  assert.equal(nextHole(null, () => 0.9999999), 5);
});

test('crossing holds on every edge and fails one pixel outside each', () => {
  const r = { x: 10, y: 10, w: 20, h: 20 };
  for (const p of [{ x: 10, y: 10 }, { x: 30, y: 30 }, { x: 30, y: 10 }, { x: 10, y: 30 }]) assert.equal(crossing(r, p), true);
  for (const p of [{ x: 9, y: 20 }, { x: 31, y: 20 }, { x: 20, y: 9 }, { x: 20, y: 31 }]) assert.equal(crossing(r, p), false);
});
