import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pointAt, rewindConfig, rewindMoments, rewindOffered, REWIND_PICK, REWIND_IN_GRACE, REWIND_SAME, type MomentPlay, type Version } from './rewind.ts';

const MIN = 60_000;
const T0 = Date.parse('2026-11-21T12:00:00.000Z');
const at = (ms: number) => new Date(T0 + ms).toISOString();
const grace = { unit: 'minute', count: 2 } as const;
const post: Version = { id: 'post', at: at(0) };
const edit = (id: string, ms: number): Version => ({ id, at: at(ms) });
const now = new Date(T0 + 60 * MIN);

test('pointAt: the post gives its time plus the grace; an edit inside the grace gives none, an edit past it gives its own time', () => {
  assert.equal(pointAt(post, post, grace), at(2 * MIN));
  assert.equal(pointAt(post, edit('e', 2 * MIN - 1000), grace), null, 'one second inside the grace');
  assert.equal(pointAt(post, edit('e', 2 * MIN + 1000), grace), at(2 * MIN + 1000), 'one second past it');
  assert.equal(pointAt(post, post, { unit: 'minute', count: 0 } as never), at(0), 'a grace of zero');
  assert.equal(pointAt(post, edit('e', 1000), { unit: 'minute', count: 0 } as never), at(1000), 'a grace of zero leaves every edit a point');
});

test('rewindConfig: a non-empty string `to`, in the card\'s own words otherwise', () => {
  assert.deepEqual(rewindConfig({ to: 'abc' }), { ok: true, value: { to: 'abc' } });
  for (const v of [undefined, null, {}, { to: '' }, { to: 3 }, 'abc', []]) assert.deepEqual(rewindConfig(v), { ok: false, why: "pick a point from this post's History" });
});

test('pointAt: an unparsable time gives no point, for the post and for an edit', () => {
  assert.equal(pointAt({ id: 'post', at: 'garbage' }, { id: 'post', at: 'garbage' }, grace), null);
  assert.equal(pointAt(post, edit('e', 0), grace) === null, true);
  assert.equal(pointAt(post, { id: 'e', at: 'garbage' }, grace), null);
});

test('the three point sentences, in the words the server says them in', () => {
  assert.equal(REWIND_PICK, "pick a point from this post's History");
  assert.equal(REWIND_IN_GRACE, 'that version was saved in the edit grace window, so it is part of the post as first posted');
  assert.equal(REWIND_SAME, 'this post shows the same at that point as it does now');
  const none = rewindConfig({});
  assert.deepEqual(none, { ok: false, why: REWIND_PICK }, 'rewindConfig says the first');
});

const momentPlay = (id: string, ms: number, over: Partial<MomentPlay> = {}): MomentPlay => ({ id, card: 'c', at: at(ms), end: null, changed: null, eligible: true, shows: false, ...over });
const offered = (edits: readonly Version[], plays: readonly MomentPlay[]): string[] => rewindMoments(post, edits, plays, grace, now).map((m) => m.act);

test('rewindMoments: an edit at exactly the grace is no moment and is not after the first one', () => {
  assert.deepEqual(offered([edit('at-grace', 2 * MIN)], []), []);
  assert.deepEqual(offered([edit('at-grace', 2 * MIN), edit('later', 10 * MIN)], []), ['post']);
});

test('rewindMoments: an edit inside the grace is no moment, and still counts as saved after an earlier one', () => {
  assert.deepEqual(offered([edit('quick', MIN)], [momentPlay('a', MIN / 2)]), ['a']);
});

test('rewindMoments: a shown play at the first moment or inside the grace, and an edit inside it, make no moment', () => {
  assert.deepEqual(offered([], [momentPlay('a', 2 * MIN, { shows: true })]), []);
  assert.deepEqual(offered([], [momentPlay('a', MIN, { shows: true })]), []);
  assert.deepEqual(offered([edit('quick', MIN)], []), []);
});

test('rewindMoments: an edit or a shown play at exactly a moment is not after it', () => {
  assert.deepEqual(offered([edit('e', 10 * MIN)], [momentPlay('a', 10 * MIN, { shows: true })]), ['post']);
});

test('rewindMoments: a play ending at exactly now has ended, and one ending just after has not', () => {
  assert.deepEqual(offered([], [momentPlay('a', 10 * MIN, { end: now.toISOString() })]), ['a']);
  assert.deepEqual(offered([], [momentPlay('a', 10 * MIN, { end: at(60 * MIN + 1) })]), []);
});

test('rewindMoments: a change at exactly the moment is not after it', () => {
  assert.deepEqual(offered([], [momentPlay('a', 10 * MIN, { changed: at(10 * MIN) })]), []);
});

test('rewindMoments: a change after a play ended does not keep it up', () => {
  const plays = [momentPlay('a', 10 * MIN, { end: at(20 * MIN), changed: at(40 * MIN) }), momentPlay('b', 30 * MIN, { eligible: true })];
  assert.deepEqual(offered([], plays), ['a']);
});

test('rewindOffered leaves out nothing for the cap', () => {
  const plays = Array.from({ length: 101 }, (_, i) => momentPlay(`p${String(i).padStart(3, '0')}`, (3 + i * 0.25) * MIN, { end: at((3.1 + i * 0.25) * MIN) }));
  assert.equal(rewindOffered(post, [], plays, grace, now).length, 101);
  assert.equal(rewindMoments(post, [], plays, grace, now).length, 100);
});

test('rewindMoments: a post with no readable time offers nothing', () => {
  const plays = [momentPlay('a', 10 * MIN, { end: at(20 * MIN) })];
  assert.deepEqual(rewindMoments({ id: 'post', at: 'no time' }, [edit('e', 30 * MIN)], plays, grace, now), []);
});
