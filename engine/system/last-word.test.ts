/** The last word, at the edges its acceptance file leaves: a database that answers no overtime, a pace of nothing, and whose counts are read. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lastWord } from './last-word.ts';
import type { AwakeSession, PlannedTurn } from './turns.ts';

const MIN = 60_000;
const NOW = Date.parse('2026-12-29T12:00:00.000Z');
const turn: PlannedTurn = { staff: 'a', session: 1, thread: 't', quoting: 'r', answers: ['r'] };
const rules = { waitHours: 48, perThread: 2, perSession: 4 };
const session = (o: Partial<AwakeSession> = {}): AwakeSession =>
  ({ staff: 'a', session: 1, spent: 0, spentByThread: {}, startsAt: new Date(NOW - 20 * MIN).toISOString(), endsAt: new Date(NOW + 30 * MIN).toISOString(), overtimeLeft: 30, ...o });

test('a session that says nothing of overtime is never taken to be out of it', () => {
  const { overtimeLeft: _none, ...without } = session({ endsAt: new Date(NOW + MIN).toISOString() });
  assert.equal(lastWord(turn, without as AwakeSession, 0, rules, { least: 1, most: 4 }, NOW), null);
});

test('one minute of overtime left is still overtime left', () => {
  assert.equal(lastWord(turn, session({ overtimeLeft: 1, endsAt: new Date(NOW + MIN).toISOString() }), 0, rules, { least: 1, most: 4 }, NOW), null);
});

test('the persona\'s own slowest pace is what the end is measured against', () => {
  const at = session({ overtimeLeft: 0, endsAt: new Date(NOW + 8 * MIN).toISOString() });
  assert.equal(lastWord(turn, at, 0, rules, { least: 3, most: 8 }, NOW), 'visit');
  assert.equal(lastWord(turn, at, 0, rules, { least: 0, most: 7 }, NOW), null);
});

test('past the thread\'s limit is still the thread\'s last', () => {
  assert.equal(lastWord(turn, session({ spentByThread: { t: 3 } }), 0, rules, { least: 1, most: 4 }, NOW), 'thread');
});
