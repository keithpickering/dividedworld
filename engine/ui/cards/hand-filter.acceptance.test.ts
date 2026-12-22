import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { ArcCard } from './arc.ts';
import type { CardFace } from './faces.ts';
import { NO_HAND_FILTER, filterHand, filtering, firstNamed, handChips, prunedFilter, type HandFilter } from './hand-filter.ts';

/* A face of the test's own: nothing here is any instance's card. */
function face(over: Partial<CardFace> & { readonly key: string }): CardFace {
  return {
    name: over.key, alignment: 'sweet', tag: 'Sweet', extra: 0, stack: 1, art: { color: 'c', ink: 'i' }, tagline: '', summary: '', says: '',
    rarity: 'common', play: 'cast', kind: 'Move', ...over,
  };
}
/** A face with no card of its own, as faces.ts's `unknownFace` makes one: its alignment, tag, rarity and play are placeholders. */
function unknown(key: string): CardFace {
  return {
    key, name: 'A card this machine no longer has', alignment: 'sweet', tag: '', extra: 0, stack: 1, art: { color: 'c', ink: 'i' }, tagline: '', summary: '',
    says: 'A card this machine no longer has', rarity: 'common', play: 'set', kind: '', unknown: true,
  };
}
const card = (f: CardFace, group = 0, held = 1): ArcCard => ({ face: f, held, group });
const keys = (list: readonly ArcCard[]) => list.map((c) => c.face.key);
/** A filter built here, not from the module's constant, so a case reads the same whatever the constant holds. */
const filter = (over: Partial<HandFilter>): HandFilter => ({ q: '', flavors: [], plays: [], ...over });

const SWEET = (key: string, over: Partial<CardFace> = {}) => face({ key, alignment: 'sweet', tag: 'Sweet', ...over });
const SALTY = (key: string, over: Partial<CardFace> = {}) => face({ key, alignment: 'salty', tag: 'Salty', ...over });
const PEPPERONI = (key: string, over: Partial<CardFace> = {}) => face({ key, alignment: 'pepperoni', tag: 'Pepperoni', ...over });

describe('NO_HAND_FILTER and filtering', () => {
  test('NO_HAND_FILTER is empty and narrows nothing', () => {
    assert.deepEqual(NO_HAND_FILTER, { q: '', flavors: [], plays: [] });
    assert.equal(filtering(NO_HAND_FILTER), false);
  });

  test('text of only white space narrows nothing', () => {
    assert.equal(filtering(filter({ q: '   ' })), false);
    assert.equal(filtering(filter({ q: '\t \n' })), false);
  });

  test('text that is not blank narrows', () => {
    assert.equal(filtering(filter({ q: 'w' })), true);
    assert.equal(filtering(filter({ q: '  ink ' })), true);
  });

  test('any chip narrows', () => {
    assert.equal(filtering(filter({ flavors: ['salty'] })), true);
    assert.equal(filtering(filter({ plays: ['keep'] })), true);
    assert.equal(filtering(filter({ q: ' ', plays: ['cast'] })), true);
  });
});

describe('handChips', () => {
  test('one play chip for each play held, in the order cast, set, use, keep, named by the first card with it', () => {
    const cards = [
      card(SWEET('g', { play: 'use', kind: 'Gimmick' }), 2),
      card(SWEET('m', { play: 'cast', kind: 'Move' })),
      card(SWEET('k', { play: 'keep', kind: 'Keeper' }), 3),
      card(SWEET('r', { play: 'set', kind: 'Reversal' }), 1),
      card(SWEET('m2', { play: 'cast', kind: 'Other Move' })),
    ];
    assert.deepEqual(handChips(cards).plays, [
      { value: 'cast', name: 'Move' },
      { value: 'set', name: 'Reversal' },
      { value: 'use', name: 'Gimmick' },
      { value: 'keep', name: 'Keeper' },
    ]);
  });

  test('one flavor chip for each alignment held, in ALIGNMENTS\' order, named by the card\'s tag', () => {
    const cards = [
      card(PEPPERONI('p', { tag: 'Pep' })),
      card(SWEET('s', { tag: 'Sugar' })),
      card(SALTY('a', { tag: 'Brine' })),
      card(SWEET('s2', { tag: 'Sugar' })),
    ];
    assert.deepEqual(handChips(cards).flavors, [
      { value: 'sweet', name: 'Sugar' },
      { value: 'salty', name: 'Brine' },
      { value: 'pepperoni', name: 'Pep' },
    ]);
  });

  test('a face with unknown gives no chip', () => {
    const cards = [
      card(SWEET('s', { play: 'cast', kind: 'Move' })),
      card(SALTY('a', { play: 'use', kind: 'Gimmick' }), 1),
      card({ ...unknown('gone'), alignment: 'pepperoni', play: 'set' }, 2),
    ];
    const chips = handChips(cards);
    assert.deepEqual(chips.plays, [{ value: 'cast', name: 'Move' }, { value: 'use', name: 'Gimmick' }]);
    assert.deepEqual(chips.flavors, [{ value: 'sweet', name: 'Sweet' }, { value: 'salty', name: 'Salty' }]);
  });

  test('a group with fewer than two chips is []: cards all Moves give no play chips', () => {
    const cards = [card(SWEET('a')), card(SALTY('b')), card(SWEET('c'))];
    const chips = handChips(cards);
    assert.deepEqual(chips.plays, []);
    assert.deepEqual(chips.flavors, [{ value: 'sweet', name: 'Sweet' }, { value: 'salty', name: 'Salty' }]);
  });

  test('one flavor held gives no flavor chips', () => {
    const cards = [card(SALTY('a', { play: 'cast', kind: 'Move' })), card(SALTY('b', { play: 'set', kind: 'Reversal' }), 1)];
    const chips = handChips(cards);
    assert.deepEqual(chips.flavors, []);
    assert.deepEqual(chips.plays, [{ value: 'cast', name: 'Move' }, { value: 'set', name: 'Reversal' }]);
  });

  test('a lone unknown face beside one real play is not a second chip', () => {
    const cards = [card(SWEET('a')), card(unknown('gone'), 1)];
    assert.deepEqual(handChips(cards), { plays: [], flavors: [] });
  });

  test('an empty hand has no chips', () => {
    assert.deepEqual(handChips([]), { plays: [], flavors: [] });
  });
});

describe('filterHand', () => {
  const hand = [
    card(SWEET('stick', { name: 'Stick Around', play: 'cast', kind: 'Move' }), 0, 2),
    card(SALTY('whoops', { name: 'Whoops!', play: 'cast', kind: 'Move', facts: { rows: [], effect: 'Spills ink on a post.' } }), 0, 5),
    card(SALTY('duck', { name: 'Rubber Duck', play: 'set', kind: 'Reversal' }), 1),
    card(PEPPERONI('slice', { name: 'Slice', play: 'use', kind: 'Gimmick' }), 2, 3),
  ];

  test('a filter that narrows nothing gives back the same array', () => {
    assert.equal(filterHand(hand, filter({}), null), hand);
    assert.equal(filterHand(hand, filter({ q: '   ' }), null), hand);
    assert.equal(filterHand(hand, filter({}), 'duck'), hand);
  });

  test('flavors keep the cards whose alignment is among them', () => {
    assert.deepEqual(keys(filterHand(hand, filter({ flavors: ['salty'] }), null)), ['whoops', 'duck']);
    assert.deepEqual(keys(filterHand(hand, filter({ flavors: ['sweet', 'pepperoni'] }), null)), ['stick', 'slice']);
  });

  test('plays keep the cards whose play is among them', () => {
    assert.deepEqual(keys(filterHand(hand, filter({ plays: ['cast'] }), null)), ['stick', 'whoops']);
    assert.deepEqual(keys(filterHand(hand, filter({ plays: ['set', 'use'] }), null)), ['duck', 'slice']);
  });

  test('flavors, plays and text all narrow together', () => {
    assert.deepEqual(keys(filterHand(hand, filter({ flavors: ['salty'], plays: ['cast'] }), null)), ['whoops']);
    assert.deepEqual(keys(filterHand(hand, filter({ flavors: ['salty'], plays: ['use'] }), null)), []);
    assert.deepEqual(keys(filterHand(hand, filter({ q: 'rubber', plays: ['cast'] }), null)), []);
    assert.deepEqual(keys(filterHand(hand, filter({ q: 'rubber', flavors: ['salty'] }), null)), ['duck']);
  });

  test('text matches each field the finder searches: name, tag, kind, rarity, tagline, summary and effect', () => {
    const fields: [string, Partial<CardFace>][] = [
      ['name', { name: 'Zebra' }],
      ['tag', { tag: 'Zebra' }],
      ['kind', { kind: 'Zebra' }],
      ['tagline', { tagline: 'A zebra of a card' }],
      ['summary', { summary: 'Draws a zebra.' }],
      ['effect', { facts: { rows: [], effect: 'A zebra crosses the post.' } }],
    ];
    for (const [field, over] of fields) {
      const cards = [card(SWEET('plain', { name: 'Plain' })), card(SWEET('it', over))];
      assert.deepEqual(keys(filterHand(cards, filter({ q: 'zebra' }), null)), ['it'], field);
    }
    const rare = [card(SWEET('plain', { name: 'Plain' })), card(SWEET('it', { rarity: 'legendary' }))];
    assert.deepEqual(keys(filterHand(rare, filter({ q: 'legendary' }), null)), ['it'], 'rarity');
  });

  test('text in no searched field leaves the card, even where its plain words (says) hold it', () => {
    const cards = [card(SWEET('it', { name: 'Plain', says: 'A zebra, in plain words.' }))];
    assert.deepEqual(keys(filterHand(cards, filter({ q: 'zebra' }), null)), []);
  });

  test('text is case-blind and punctuation-blind', () => {
    assert.deepEqual(keys(filterHand(hand, filter({ q: 'WHOOPS' }), null)), ['whoops']);
    assert.deepEqual(keys(filterHand(hand, filter({ q: 'whoops!!' }), null)), ['whoops']);
    const cards = [card(SWEET('rock', { name: "Rock'n Roll" })), card(SWEET('plain', { name: 'Plain' }))];
    assert.deepEqual(keys(filterHand(cards, filter({ q: 'rockn' }), null)), ['rock']);
  });

  test('every word of the text must be found, in any of the fields', () => {
    assert.deepEqual(keys(filterHand(hand, filter({ q: 'ink whoops' }), null)), ['whoops']);
    assert.deepEqual(keys(filterHand(hand, filter({ q: 'salty reversal' }), null)), ['duck']);
    assert.deepEqual(keys(filterHand(hand, filter({ q: 'ink duck' }), null)), []);
  });

  test('the armed card stays though the filter would leave it', () => {
    assert.deepEqual(keys(filterHand(hand, filter({ flavors: ['salty'] }), 'stick')), ['stick', 'whoops', 'duck']);
    assert.deepEqual(keys(filterHand(hand, filter({ q: 'nothing here' }), 'slice')), ['slice']);
  });

  test('a face with unknown leaves, unless it is armed', () => {
    const cards = [card(SWEET('a', { name: 'A card' })), card(unknown('gone'), 1)];
    assert.deepEqual(keys(filterHand(cards, filter({ q: 'card' }), null)), ['a']);
    assert.deepEqual(keys(filterHand(cards, filter({ flavors: ['sweet'] }), null)), ['a']);
    assert.deepEqual(keys(filterHand(cards, filter({ plays: ['set'] }), null)), []);
    assert.deepEqual(keys(filterHand(cards, filter({ q: 'card' }), 'gone')), ['a', 'gone']);
  });

  test('the order given is kept, never sorted by name, and a name match does not stand before a words match', () => {
    const cards = [
      card(SWEET('z', { name: 'Zed', summary: 'Spills ink.' })),
      card(SWEET('i', { name: 'Ink Pot' })),
      card(SWEET('a', { name: 'Alpha Ink' })),
    ];
    assert.deepEqual(keys(filterHand(cards, filter({ q: 'ink' }), null)), ['z', 'i', 'a']);
    assert.deepEqual(keys(filterHand(cards, filter({ flavors: ['sweet'], q: ' ' }), null)), ['z', 'i', 'a']);
  });

  test('group is renumbered from 0 over the groups that remain', () => {
    const cards = [
      card(SWEET('a', { play: 'cast' }), 0),
      card(SALTY('b', { play: 'cast' }), 0),
      card(SALTY('c', { play: 'set' }), 1),
      card(SWEET('d', { play: 'use' }), 2),
      card(SWEET('e', { play: 'use' }), 2),
    ];
    const sweet = filterHand(cards, filter({ flavors: ['sweet'] }), null);
    assert.deepEqual(sweet.map((c) => [c.face.key, c.group]), [['a', 0], ['d', 1], ['e', 1]]);
    const salty = filterHand(cards, filter({ flavors: ['salty'] }), null);
    assert.deepEqual(salty.map((c) => [c.face.key, c.group]), [['b', 0], ['c', 1]]);
    const sets = filterHand(cards, filter({ plays: ['set'] }), null);
    assert.deepEqual(sets.map((c) => [c.face.key, c.group]), [['c', 0]]);
    const uses = filterHand(cards, filter({ plays: ['use'] }), null);
    assert.deepEqual(uses.map((c) => [c.face.key, c.group]), [['d', 0], ['e', 0]]);
  });

  test('held and face are unchanged', () => {
    const out = filterHand(hand, filter({ flavors: ['salty', 'pepperoni'] }), null);
    assert.deepEqual(out.map((c) => c.held), [5, 1, 3]);
    assert.equal(out[0]!.face, hand[1]!.face);
    assert.equal(out[1]!.face, hand[2]!.face);
    assert.equal(out[2]!.face, hand[3]!.face);
  });
});

describe('prunedFilter', () => {
  const cards = [
    card(SWEET('a', { play: 'cast', kind: 'Move' })),
    card(SALTY('b', { play: 'set', kind: 'Reversal' }), 1),
    card(SALTY('c', { play: 'use', kind: 'Gimmick' }), 2),
  ];

  test('takes out a flavor the hand draws no chip for', () => {
    assert.deepEqual(prunedFilter(filter({ flavors: ['sweet', 'pepperoni'] }), cards), filter({ flavors: ['sweet'] }));
  });

  test('takes out a play the hand draws no chip for', () => {
    assert.deepEqual(prunedFilter(filter({ plays: ['cast', 'keep'] }), cards), filter({ plays: ['cast'] }));
  });

  test('a group drawn as [] keeps none, though the value is held', () => {
    const allMoves = [card(SWEET('a')), card(SALTY('b'))];
    assert.deepEqual(prunedFilter(filter({ plays: ['cast'], flavors: ['salty'] }), allMoves), filter({ flavors: ['salty'] }));
    const allSalty = [card(SALTY('a', { play: 'cast' })), card(SALTY('b', { play: 'set' }), 1)];
    assert.deepEqual(prunedFilter(filter({ flavors: ['salty'], plays: ['set'] }), allSalty), filter({ plays: ['set'] }));
  });

  test('q is kept as given, white space and all', () => {
    assert.equal(prunedFilter(filter({ q: '  Whoops ', flavors: ['pepperoni'] }), cards).q, '  Whoops ');
    assert.equal(prunedFilter(filter({ q: 'x' }), []).q, 'x');
  });

  test('a filter with nothing to take out comes back equal', () => {
    const f = filter({ q: 'ink', flavors: ['sweet', 'salty'], plays: ['cast', 'set', 'use'] });
    assert.deepEqual(prunedFilter(f, cards), f);
    assert.deepEqual(prunedFilter(filter({}), cards), filter({}));
  });

  test('an empty hand keeps no chip', () => {
    assert.deepEqual(prunedFilter(filter({ flavors: ['sweet'], plays: ['cast'] }), []), filter({}));
  });
});

describe('firstNamed', () => {
  const cards = [
    card(SWEET('blot', { name: 'Ink Blot', facts: { rows: [], effect: 'Leaves a whoops of ink.' } })),
    card(SALTY('whoops', { name: 'Whoops!' })),
    card(SALTY('whoops2', { name: 'Whoops Again' })),
    card(SWEET('stick', { name: 'Stick Around' })),
  ];

  test('a blank q is null', () => {
    assert.equal(firstNamed(cards, ''), null);
    assert.equal(firstNamed(cards, '   '), null);
  });

  test('the first card in the order given whose name holds every word, passing over a match by words alone', () => {
    assert.equal(firstNamed(cards, 'whoops'), 'whoops');
    assert.equal(firstNamed(cards, 'again whoops'), 'whoops2');
    assert.equal(firstNamed(cards, 'around stick'), 'stick');
  });

  test('case-blind and punctuation-blind, as filterHand splits words', () => {
    assert.equal(firstNamed(cards, 'WHOOPS!'), 'whoops');
    assert.equal(firstNamed([card(SWEET('rock', { name: "Rock'n Roll" }))], 'rockn'), 'rock');
  });

  test('the name alone: a word only in other fields is no match', () => {
    assert.equal(firstNamed(cards, 'sweet'), null);
    assert.equal(firstNamed(cards, 'leaves'), null);
    assert.equal(firstNamed(cards, 'ink whoops'), null);
  });

  test('none is null', () => {
    assert.equal(firstNamed(cards, 'zebra'), null);
    assert.equal(firstNamed([], 'whoops'), null);
  });

  test('a face with unknown never matches', () => {
    const withGone = [card(unknown('gone')), card(SWEET('a', { name: 'A Card' }))];
    assert.equal(firstNamed(withGone, 'card'), 'a');
    assert.equal(firstNamed([card(unknown('gone'))], 'machine'), null);
  });
});
