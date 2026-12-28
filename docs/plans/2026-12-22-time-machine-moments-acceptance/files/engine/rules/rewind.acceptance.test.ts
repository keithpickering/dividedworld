/**
 * Acceptance, Task 2: `rewindMoments` offers what the server's `rewind_points` offers, in its order and under its cap
 * (docs/plans/2026-12-22-time-machine-moments-plan.md). `shows` stands for test 2, and `eligible`, `end` and `changed` for tests 3 and 4.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MOMENTS_MOST, rewindMoments, type Moment, type MomentPlay, type Version } from './rewind.ts';

const grace = { unit: 'minute', count: 2 } as const;
const T0 = Date.UTC(2026, 9, 29, 12);
/** `m` minutes after the post was written. */
const at = (m: number): string => new Date(T0 + m * 60_000).toISOString();
const NOW = new Date(at(1000));
const post: Version = { id: 'post', at: at(0) };
const play = (id: string, m: number, over: Partial<MomentPlay> = {}): MomentPlay => ({ id, card: `card-${id}`, at: at(m), end: null, changed: null, eligible: true, shows: true, ...over });
/** A play that has ended and shows no longer. */
const ended = (id: string, m: number, end: number, over: Partial<MomentPlay> = {}): MomentPlay => play(id, m, { end: at(end), shows: false, ...over });
const moments = (edits: readonly Version[], plays: readonly MomentPlay[], now: Date = NOW): readonly Moment[] => rewindMoments(post, edits, plays, grace, now);
const acts = (list: readonly Moment[]): string[] => list.map((m) => m.act);

test('the cap is 100 moments besides the first', () => {
  const plays = Array.from({ length: 101 }, (_, i) => ended(`p${String(i).padStart(3, '0')}`, 10 + i * 2, 11 + i * 2));
  const got = moments([{ id: 'last-edit', at: at(900) }], plays);
  assert.equal(MOMENTS_MOST, 100);
  assert.equal(got.length, 101);
  assert.deepEqual(acts(got), ['post', ...plays.slice(1).map((p) => p.id)]);
});

test('100 moments besides the first are all offered', () => {
  const plays = Array.from({ length: 100 }, (_, i) => ended(`p${String(i).padStart(3, '0')}`, 10 + i * 2, 11 + i * 2));
  const got = moments([{ id: 'last-edit', at: at(900) }], plays);
  assert.deepEqual(acts(got), ['post', ...plays.map((p) => p.id)]);
});

test('where the first is not offered, the cap keeps the newest 100', () => {
  const plays = Array.from({ length: 102 }, (_, i) => ended(`p${String(i).padStart(3, '0')}`, 10 + i * 2, 11 + i * 2));
  assert.deepEqual(acts(moments([], plays)), plays.slice(2).map((p) => p.id));
});

test('each moment names its Act, its time, its kind and a play’s card: the post at its time plus the grace, an edit and a play at their own', () => {
  const got = moments([{ id: 'e1', at: at(5) }], [play('a', 3), play('b', 7)]);
  assert.deepEqual(got, [
    { act: 'post', at: at(2), kind: 'first', card: null },
    { act: 'a', at: at(3), kind: 'play', card: 'card-a' },
    { act: 'e1', at: at(5), kind: 'edit', card: null },
  ]);
});

test('an edit saved inside the grace is no moment', () => {
  const got = moments([{ id: 'quick', at: at(1) }, { id: 'e1', at: at(5) }, { id: 'e2', at: at(9) }], []);
  assert.deepEqual(acts(got), ['post', 'e1']);
});

test('moments are oldest first by time, then by act', () => {
  /* A play inside the grace is older than the post as first posted; two plays at one time are told apart by their ids. */
  const got = moments([{ id: 'e1', at: at(20) }], [play('zz', 6), play('aa', 6), play('early', 1)]);
  assert.deepEqual(acts(got), ['early', 'post', 'aa', 'zz']);
});

test('a play after a moment that still shows makes it one, eligible or not; a play that does not show makes none', () => {
  assert.deepEqual(acts(moments([], [play('clock', 10, { eligible: false })])), ['post']);
  /* The same post and a later play that shows no longer: `a` shows still and was played after the first moment, and nothing was after `a` itself. */
  assert.deepEqual(acts(moments([], [play('a', 5), play('gone', 10, { eligible: false, shows: false })])), ['post']);
});

test('a moment with an eligible play up at it that has ended by now is offered, and one whose end is to come is not', () => {
  const got = moments([], [ended('done', 10, 20), play('coming', 30, { end: at(2000) })]);
  /* `done` is its own moment (it has ended since); `coming` shows still, so it makes the first and `done` differ from now, and is no moment itself. */
  assert.deepEqual(acts(got), ['post', 'done']);
});

test('a play is up at a moment only where its end is after it', () => {
  /* At `later`’s time `first` has just ended: nothing that was up then has ended since. */
  assert.deepEqual(acts(moments([], [ended('first', 10, 30), play('later', 30, { shows: false })])), ['first']);
  /* A minute before its end it was still up. */
  assert.deepEqual(acts(moments([], [ended('first', 10, 31), play('later', 30, { shows: false })])), ['first', 'later']);
});

test('a moment with an eligible play up at it whose drawing changed after it is offered', () => {
  const quiet = { shows: false } as const;
  /* `a` changed at 15: that is after `a`’s own moment and after nothing later. `b` (at 20) has `a` up, unchanged since 20. */
  assert.deepEqual(acts(moments([], [play('a', 10, { ...quiet, changed: at(15) }), play('b', 20, quiet)])), ['a']);
  /* A change after `b` was played makes `b`’s moment one too. */
  assert.deepEqual(acts(moments([], [play('a', 10, { ...quiet, changed: at(25) }), play('b', 20, quiet)])), ['a', 'b']);
});

test('a play that is not eligible is never a moment, ended or changed or followed', () => {
  const got = moments([{ id: 'e1', at: at(50) }], [
    ended('caught', 10, 11, { eligible: false }), play('rewind', 20, { eligible: false, changed: at(30), shows: false }), play('real', 25),
  ]);
  assert.deepEqual(acts(got), ['post', 'real']);
});

test('a moment later than now is not offered, and one at now is', () => {
  const edits = [{ id: 'e1', at: at(10) }, { id: 'e2', at: at(20) }];
  assert.deepEqual(acts(moments(edits, [], new Date(at(10)))), ['post', 'e1']);
  assert.deepEqual(acts(moments(edits, [], new Date(at(9)))), ['post']);
});

test('a post nothing happened to has no moment, and one edit past the grace gives the first', () => {
  assert.deepEqual(acts(moments([], [])), []);
  assert.deepEqual(acts(moments([{ id: 'e1', at: at(10) }], [])), ['post']);
});
