/**
 * The music board (docs/plans/2026-12-19-adflock-toys-plan.md, Task 6), beyond the acceptance test's cases: what a removal tells, what a repeated
 * subscription does, and that the one page board is shared and starts empty.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMusicBoard, musicBoard } from './music.ts';

const on = { open: true, inView: true };

test('removing an id the board never held, or one that was not playing, tells no one', () => {
  const b = createMusicBoard();
  let calls = 0;
  b.subscribe(() => { calls++; });
  b.remove(9);
  assert.equal(calls, 0);
  b.set(1, { arrived: 1, ...on });
  b.set(2, { arrived: 2, ...on });
  assert.equal(calls, 2);
  b.remove(1);
  assert.equal(calls, 2);
  assert.equal(b.playing(), 2);
});

test('removing the playing id tells once, and hands the music to the next newest, then to no one', () => {
  const b = createMusicBoard();
  b.set(1, { arrived: 1, ...on });
  b.set(2, { arrived: 2, ...on });
  b.set(3, { arrived: 3, open: true, inView: false });
  let calls = 0;
  b.subscribe(() => { calls++; });
  b.remove(2);
  assert.equal(calls, 1);
  assert.equal(b.playing(), 1);
  b.remove(1);
  assert.equal(calls, 2);
  assert.equal(b.playing(), null);
});

test('an older arrival that comes into view does not take the music from a newer one', () => {
  const b = createMusicBoard();
  b.set(1, { arrived: 1, open: true, inView: false });
  b.set(2, { arrived: 2, ...on });
  b.set(1, { arrived: 1, ...on });
  assert.equal(b.playing(), 2);
});

test('every subscriber hears a change, and one that unsubscribes leaves the others', () => {
  const b = createMusicBoard();
  const heard: string[] = [];
  const stopA = b.subscribe(() => { heard.push('a'); });
  b.subscribe(() => { heard.push('b'); });
  b.set(1, { arrived: 1, ...on });
  stopA();
  stopA();
  b.set(2, { arrived: 2, ...on });
  assert.deepEqual(heard, ['a', 'b', 'b']);
});

test('a subscriber that unsubscribes while it is told does not keep the others from hearing', () => {
  const b = createMusicBoard();
  const heard: string[] = [];
  const stop = b.subscribe(() => { heard.push('a'); stop(); });
  b.subscribe(() => { heard.push('b'); });
  b.set(1, { arrived: 1, ...on });
  assert.deepEqual(heard, ['a', 'b']);
});

test('the page board starts empty', () => {
  assert.equal(musicBoard.playing(), null);
});
