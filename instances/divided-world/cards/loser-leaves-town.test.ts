/**
 * Loser Leaves Town's own rules: a duel that lands on a character alone, and a stack left to the database, which holds a character to
 * one duel at a time.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { CardEffect } from '../../../engine/rules/cards.ts';
import { loserLeavesTown, price } from './loser-leaves-town.ts';
import { by, post } from './test-kit.ts';

const character = { reach: 'character' as const, character: 'c1' };

test('Loser Leaves Town is listed as its file writes it, and refuses a post in the words any card on a character does', () => {
  assert.equal(by('loser-leaves-town'), loserLeavesTown);
  assert.equal(price, 500);
  assert.deepEqual(loserLeavesTown.canApply(post(10), []), by('off-day').canApply(post(10), []));
  assert.equal(loserLeavesTown.canApply(post(10), []).ok, false);
});

test('Loser Leaves Town lets the database answer for a character already in a match', () => {
  const live: CardEffect[] = [{ card: 'loser-leaves-town', act: 'd1', reach: 'character', starts: new Date(Date.now() + 3_600_000).toISOString(), ends: new Date(Date.now() + 86_400_000).toISOString() } as CardEffect];
  assert.equal(loserLeavesTown.canApply(character, live).ok, true, 'its words say with whom and until when');
});
