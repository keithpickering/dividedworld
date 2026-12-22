import { expect, test } from 'vitest';
import { BIG_HAND, bigHand, cardOf, classOf } from './story.tsx';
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

const cards = BIG_HAND.map((key) => ({ ...testInstance.cards[0]!, key }));

test('bigHand signs in a player who holds each of its cards, one to three copies, with two masks, a wallet and no tip still to see', async () => {
  const instance = { ...testInstance, cards: [...cards, { ...testInstance.cards[0]!, key: 'another' }] };
  const fake = buildWorld({}, instance);
  bigHand(fake, instance);
  const held = Object.fromEntries((await fake.myCards()).map((c) => [c.card, c.held]));
  expect(Object.keys(held).sort()).toEqual([...BIG_HAND].sort());
  expect(BIG_HAND.slice(0, 4).map((key) => held[key])).toEqual([1, 2, 3, 1]);
  expect((await fake.myCharacters()).map((c) => [c.name, c.class])).toEqual([['Mrs. Hooligan', 'heel'], ['Pipewrench', 'face']]);
  expect((await fake.wallet()).balance).toBe(240);
  expect((await fake.preferences()).tipsSeen.length).toBeGreaterThan(0);
});

test('bigHand throws, naming the key, when the instance has dropped one of its cards', () => {
  const instance = { ...testInstance, cards: cards.slice(1) };
  expect(() => bigHand(buildWorld({}, instance), instance)).toThrow(`the instance has no card "${BIG_HAND[0]}"`);
});
