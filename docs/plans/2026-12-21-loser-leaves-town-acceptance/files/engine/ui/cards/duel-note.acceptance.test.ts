import { test } from 'node:test';
import assert from 'node:assert/strict';
import { duelNote } from './duel.ts';

// The note on a duel play (docs/plans/2026-12-21-loser-leaves-town-plan.md, Task 10): `duelNote`, before its window, in it and after it.
// `homesOf` is held in engine/ui/log/duel-lines.acceptance.test.tsx: plays.ts loads a .tsx file, which `node --test` cannot.

const STARTS = '2026-11-01T10:00:00.000Z';
const ENDS = '2026-11-02T10:00:00.000Z';
const at = (iso: string): number => Date.parse(iso);
/** `dayAndTime`, as the Spec has the times said. */
const when = (iso: string): string => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const duel = { banDays: 3, restDays: 7 };
const names = { caster: 'Ash', target: 'Birch' };
const play = { starts: STARTS, ends: ENDS };

const before = (days: string): string => `Ash against Birch, from the settlement of ${when(STARTS)} to the settlement of ${when(ENDS)}. Whichever earns less Aura in that window is banned for ${days}. A tie bans both.`;
const during = (days: string): string => `Ash against Birch, until the settlement of ${when(ENDS)}. Whichever earns less Aura in this window is banned for ${days}. A tie bans both.`;

test('before the window opens, the note names both and says both settlements', () => {
  assert.equal(duelNote(duel, play, names, at(STARTS) - 86_400_000), before('3 days'));
  assert.equal(duelNote(duel, play, names, at(STARTS) - 1), before('3 days'));
});

test('from the window\'s opening until its close, the note says until when', () => {
  assert.equal(duelNote(duel, play, names, at(STARTS)), during('3 days'));
  assert.equal(duelNote(duel, play, names, at(ENDS) - 1), during('3 days'));
});

test('a ban of 1 day is said in the singular', () => {
  assert.equal(duelNote({ banDays: 1, restDays: 7 }, play, names, at(STARTS) - 1), before('1 day'));
  assert.equal(duelNote({ banDays: 1, restDays: 7 }, play, names, at(STARTS)), during('1 day'));
});

test('from the window\'s close there is no note', () => {
  assert.equal(duelNote(duel, play, names, at(ENDS)), null);
  assert.equal(duelNote(duel, play, names, at(ENDS) + 86_400_000), null);
});

test('with a time missing there is no note', () => {
  for (const missing of [{ starts: STARTS }, { ends: ENDS }, {}]) assert.equal(duelNote(duel, missing, names, at(STARTS)), null, JSON.stringify(missing));
  assert.equal(duelNote(duel, { starts: STARTS }, names, at(STARTS) - 1), null);
});
