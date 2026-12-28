import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { handOrder, type ArcCard } from './arc.ts';
import type { CardFace } from './faces.ts';
import { NO_FINDER, findCards } from './finder.ts';
import { filterHand, firstNamed, handChips, type HandFilter } from './hand-filter.ts';

/* Faces of the test's own: nothing here is any instance's card. */
function face(over: Partial<CardFace> & { readonly key: string }): CardFace {
  return {
    name: over.key, alignment: 'sweet', tag: 'Sweet', extra: 0, stack: 1, art: { color: 'c', ink: 'i' }, tagline: '', summary: '', says: '',
    rarity: 'common', play: 'cast', kind: 'Move', ...over,
  };
}
const keys = (list: readonly ArcCard[]) => list.map((c) => c.face.key);
const filter = (over: Partial<HandFilter>): HandFilter => ({ q: '', flavors: [], plays: [], ...over });

const faces: readonly CardFace[] = [
  face({ key: 'keep', name: 'Lucky Coin', play: 'keep', kind: 'Keeper', alignment: 'pepperoni', tag: 'Pepperoni' }),
  face({ key: 'use', name: 'Mop', play: 'use', kind: 'Gimmick', alignment: 'salty', tag: 'Salty', summary: 'Mops up ink.' }),
  face({ key: 'cast', name: 'Ink Bomb', rarity: 'rare' }),
  face({ key: 'set', name: 'Mirror', play: 'set', kind: 'Reversal', alignment: 'salty', tag: 'Salty', facts: { rows: [], effect: "Turns the ink bomb's ink back." } }),
  face({ key: 'gone', name: 'Ink', unknown: true }),
  face({ key: 'none', name: 'Ink Well' }),
];
const hand = handOrder([...['keep', 'use', 'cast', 'set', 'gone'].map((card) => ({ card, held: 2 })), { card: 'none', held: 0 }], faces);

describe('a hand made by handOrder', () => {
  test('is narrowed in the hand\'s order, its groups closed up', () => {
    assert.deepEqual(hand.map((c) => [c.face.key, c.group]), [['cast', 0], ['set', 1], ['use', 2], ['keep', 3], ['gone', 3]]);
    const out = filterHand(hand, filter({ q: 'ink', flavors: ['salty'] }), null);
    assert.deepEqual(out.map((c) => [c.face.key, c.group, c.held]), [['set', 0, 2], ['use', 1, 2]]);
  });

  test('a card kept only because it is armed counts as a group in the renumbering', () => {
    const out = filterHand(hand, filter({ plays: ['use'] }), 'set');
    assert.deepEqual(out.map((c) => [c.face.key, c.group]), [['set', 0], ['use', 1]]);
  });

  test('an armed key the hand does not hold changes nothing', () => {
    const f = filter({ flavors: ['salty'] });
    assert.deepEqual(filterHand(hand, f, 'none'), filterHand(hand, f, null));
    assert.deepEqual(filterHand(hand, f, 'zebra'), filterHand(hand, f, null));
  });

  test('keeps the cards the card browser would show for the same search', () => {
    const filters = [
      filter({ q: 'ink' }), filter({ q: 'INK bomb\'s' }), filter({ q: 'rare' }), filter({ q: '!!' }), filter({ q: 'zebra' }),
      filter({ flavors: ['salty', 'pepperoni'] }), filter({ q: 'ink', plays: ['cast', 'set'] }),
    ];
    for (const f of filters) {
      const found = findCards(hand.map((c) => ({ face: c.face, onSale: false, inPrint: true })), { ...NO_FINDER, ...f });
      assert.deepEqual(new Set(keys(filterHand(hand, f, null))), new Set(found.map((c) => c.face.key)), JSON.stringify(f));
    }
  });

  test('neither the cards nor the filter are changed', () => {
    const cards = structuredClone(hand);
    const f = filter({ q: ' ink ', flavors: ['salty'] });
    filterHand(cards, f, 'keep');
    assert.deepEqual(cards, hand);
    assert.deepEqual(f, filter({ q: ' ink ', flavors: ['salty'] }));
  });
});

describe('text of punctuation alone', () => {
  test('holds no word: it names no card, and the hand keeps every known card in order', () => {
    assert.equal(firstNamed(hand, '!!'), null);
    assert.deepEqual(keys(filterHand(hand, filter({ q: '!!' }), null)), ['cast', 'set', 'use', 'keep']);
  });
});

describe('cards alike', () => {
  test('two cards sharing a name are both kept', () => {
    const twins = [face({ key: 'a', name: 'Twin' }), face({ key: 'b', name: 'Twin' }), face({ key: 'c', name: 'Other' })]
      .map((f): ArcCard => ({ face: f, held: 1, group: 0 }));
    assert.deepEqual(keys(filterHand(twins, filter({ q: 'twin' }), null)), ['a', 'b']);
    assert.equal(firstNamed(twins, 'twin'), 'a');
  });

  test('a flavor chip is named by the first card in the order given, not the first face', () => {
    const cards = [face({ key: 'b', tag: 'Second' }), face({ key: 'a', tag: 'First' }), face({ key: 's', alignment: 'salty', tag: 'Salty' })]
      .map((f): ArcCard => ({ face: f, held: 1, group: 0 }));
    assert.equal(handChips(cards).flavors[0]!.name, 'Second');
    assert.equal(handChips([...cards].reverse()).flavors[0]!.name, 'First');
  });
});
