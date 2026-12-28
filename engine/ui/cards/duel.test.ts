import { test } from 'node:test';
import assert from 'node:assert/strict';
import { duelNote } from './duel.ts';

// The builder's edges of `duelNote`, beside the acceptance test: a time that is no time says nothing, and the ban's days are the card's own.

test('a time that cannot be read says nothing', () => {
  assert.equal(duelNote({ banDays: 3, restDays: 7 }, { starts: 'soon', ends: '2026-11-02T10:00:00.000Z' }, { caster: 'Ash', target: 'Birch' }, 0), null);
  assert.equal(duelNote({ banDays: 3, restDays: 7 }, { starts: '2026-11-01T10:00:00.000Z', ends: 'soon' }, { caster: 'Ash', target: 'Birch' }, 0), null);
});

test('the days are the card\'s own', () => {
  const note = duelNote({ banDays: 5, restDays: 7 }, { starts: '2026-11-01T10:00:00.000Z', ends: '2026-11-02T10:00:00.000Z' }, { caster: 'Ash', target: 'Birch' }, 0);
  assert.match(note ?? '', /is banned for 5 days\. A tie bans both\.$/u);
});
