/**
 * The burst an open sets off (burst.ts): read from the outcome and what the open Act says was inside, and from nothing else.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { burstOf } from './burst.ts';

const cards = [
  { key: 'sweet-one', alignment: 'sweet' },
  { key: 'salty-one', alignment: 'salty' },
  { key: 'pep-one', alignment: 'pepperoni' },
];

test('a gift that came back fizzles, whatever was inside', () => {
  for (const inside of [null, { card: 'sweet-one' }, { card: 'salty-one' }, { gear: 'band' }, { card: 'gone' }]) assert.equal(burstOf('returned', inside, cards), 'fizzle');
});

test('a gear is confetti', () => {
  assert.equal(burstOf('given', { gear: 'band' }, cards), 'confetti');
  assert.equal(burstOf('landed', { gear: 'band' }, cards), 'confetti');
});

test('a card is confetti when sweet, smoke when salty, both when pepperoni', () => {
  assert.equal(burstOf('given', { card: 'sweet-one' }, cards), 'confetti');
  assert.equal(burstOf('landed', { card: 'salty-one' }, cards), 'smoke');
  assert.equal(burstOf('given', { card: 'pep-one' }, cards), 'both');
});

test('a card renamed while the box waited is read by the card it became', () => {
  assert.equal(burstOf('given', { card: 'sweet-one', became: 'salty-one' }, cards), 'smoke');
  assert.equal(burstOf('given', { card: 'salty-one', became: 'pep-one' }, cards), 'both');
});

test('a card the instance no longer lists, and an inside that was not carried, are none', () => {
  assert.equal(burstOf('given', { card: 'left-the-game' }, cards), 'none');
  assert.equal(burstOf('given', { card: 'sweet-one', became: 'left-the-game' }, cards), 'none');
  assert.equal(burstOf('given', null, cards), 'none');
  assert.equal(burstOf('landed', null, cards), 'none');
});

test('it never answers outside its five words', () => {
  const all = new Set(['confetti', 'smoke', 'both', 'fizzle', 'none']);
  for (const did of ['landed', 'returned', 'given'] as const) for (const inside of [null, { card: 'sweet-one' }, { gear: 'x' }, { card: 'nope' }]) assert.ok(all.has(burstOf(did, inside, cards)));
});
