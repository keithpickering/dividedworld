/**
 * Acceptance (the move band titles plan, Task 1): each move kind in the catalog carries a short title, the band's headline, beside
 * its long label; `moveTitle` reads it, and says `Move made` for a kind the catalog lacks. The long label is unchanged.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MOVE_KINDS, moveKind } from './moves.ts';
import { moveLabel, moveTitle } from '../ui/board/move-words.ts';

const TITLES: readonly (readonly [string, string])[] = [
  ['renameBoard', 'Board renamed'],
  ['nameSuccessor', 'Successor named'],
  ['setRule', 'Rule set'],
  ['conferGroup', 'Member moved'],
  ['pullSlot', 'Card pulled'],
  ['repriceSlot', 'Slot repriced'],
  ['flashSale', 'Flash sale'],
  ['createBoard', 'Board created'],
  ['moveThread', 'Thread moved'],
  ['mergeBoard', 'Board merged'],
  ['awardTrophy', 'Trophy awarded'],
];

test('the catalog holds a title for each kind, as the spec lists', () => {
  for (const [key, title] of TITLES) assert.equal(moveKind(key)!.title, title, key);
});

test('moveTitle says the catalog\'s title for each kind', () => {
  for (const [key, title] of TITLES) assert.equal(moveTitle(key), title, key);
});

test('moveTitle says "Move made" for a kind the catalog lacks', () => {
  assert.equal(moveTitle('noSuchMoveKind'), 'Move made');
  assert.equal(moveTitle(''), 'Move made');
});

test('[holds] the spec lists every kind the catalog holds', () => {
  assert.deepEqual([...MOVE_KINDS.map((k) => k.key)].sort(), TITLES.map(([k]) => k).sort());
});

test('every title is non-empty, at most three words and 20 characters, with no braces, a capital first and no capital after', () => {
  for (const k of MOVE_KINDS) {
    const t = k.title;
    assert.equal(typeof t, 'string', k.key);
    assert.ok(t!.length > 0, `${k.key}: empty`);
    assert.ok(t!.length <= 20, `${k.key}: ${t!.length} characters`);
    const words = t!.split(' ');
    assert.ok(words.length <= 3, `${k.key}: ${words.length} words`);
    assert.ok(!/[{}]/u.test(t!), `${k.key}: braces`);
    assert.match(t!, /^\p{Lu}/u, `${k.key}: first letter`);
    for (const w of words.slice(1)) assert.doesNotMatch(w, /^\p{Lu}/u, `${k.key}: "${w}" is capitalized`);
  }
});

test('[holds] the long label of each kind is as it was', () => {
  const labels: readonly (readonly [string, string])[] = [
    ['renameBoard', '{role} renamed this board'],
    ['nameSuccessor', '{role} named its successor'],
    ['setRule', 'Set a rule'],
    ['conferGroup', '{role} moved a member'],
    ['pullSlot', '{role} pulled a card from the machine'],
    ['repriceSlot', '{role} repriced a slot at the machine'],
    ['flashSale', '{role} opened a flash sale at the machine'],
    ['createBoard', 'Created a board'],
    ['moveThread', 'Moved a thread'],
    ['mergeBoard', 'Merged a board'],
    ['awardTrophy', '{role} gave out a trophy'],
  ];
  for (const [key, label] of labels) assert.equal(moveKind(key)!.label, label, key);
  assert.equal(moveLabel('renameBoard', 'The Boss'), 'The Boss renamed this board');
  assert.equal(moveLabel('moveThread', 'The Boss'), 'Moved a thread');
});
