import { expect, test } from 'vitest';
import type { CardRules, Play } from '../rules/cards.ts';
import type { Alignment } from '../rules/types.ts';
import { bigHand, cardOf, classOf } from './story.tsx';
import { buildWorld, testInstance } from './test-world.tsx';

const rules = [{ key: 'whoops', rarity: 'common' }, { key: 'stick-around', rarity: 'rare' }];
const looks = [{ key: 'whoops', face: 'w' }, { key: 'stick-around', face: 's' }];

test('cardOf returns the entry whose key matches, from a list of rules', () => {
  expect(cardOf(rules, 'stick-around')).toBe(rules[1]);
});

test('cardOf returns the entry whose key matches, from a list of looks', () => {
  expect(cardOf(looks, 'whoops')).toBe(looks[0]);
});

test('cardOf throws, naming the key, when the list has no such card', () => {
  expect(() => cardOf(rules, 'nope')).toThrow('the instance has no card "nope", which this story names');
});

test('classOf throws, naming the key, when the list has no such class', () => {
  expect(() => classOf([{ key: 'a' }], 'nope')).toThrow('the instance has no class "nope", which this story names');
});

test('bigHand signs in a player who holds the last four cards of each type and flavor, or all of a pair with fewer, one to three copies each', async () => {
  const card = (key: string, alignment: Alignment, play?: Play): CardRules => ({ ...testInstance.cards[0]!, key, alignment, ...(play ? { play } : {}) });
  const cards = [card('a', 'sweet'), card('b', 'sweet', 'set'), card('c', 'sweet'), card('d', 'salty', 'use'), card('e', 'sweet'), card('f', 'sweet'), card('g', 'sweet', 'cast'), card('h', 'pepperoni')];
  const instance = { ...testInstance, cards };
  const fake = buildWorld({}, instance);
  bigHand(fake, instance);
  const held = await fake.myCards();
  /* The five sweet Moves are `a`, `c`, `e`, `f` and `g` (a card with no play is a Move): the first of them, `a`, is left out. */
  expect(Object.fromEntries(held.map((c) => [c.card, c.held]))).toEqual({ b: 1, c: 2, d: 3, e: 1, f: 2, g: 3, h: 1 });
});
