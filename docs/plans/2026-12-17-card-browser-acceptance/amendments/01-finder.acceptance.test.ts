import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { Play, Rarity } from '../../rules/cards.ts';
import type { CardFace } from './faces.ts';
import { NO_FINDER, findCards, finderFrom, finderQuery, type Findable, type Finder } from './finder.ts';

/* A face of the test's own: nothing here is any instance's card. */
function face(over: Partial<CardFace> & { readonly key: string }): CardFace {
  return {
    name: over.key, alignment: 'sweet', tag: 'Sweet', extra: 0, stack: 1, art: { color: 'c', ink: 'i' }, tagline: '', summary: '', says: '',
    rarity: 'common', play: 'cast', kind: 'Cast', ...over,
  };
}
const card = (over: Partial<CardFace> & { readonly key: string }, sale = false, inPrint = true): Findable => ({ face: face(over), onSale: sale, inPrint });
const keys = (list: readonly Findable[]) => list.map((c) => c.face.key);
const finder = (over: Partial<Finder>): Finder => ({ ...NO_FINDER, ...over });

describe('finderFrom', () => {
  test('an empty query is NO_FINDER', () => {
    assert.deepEqual(NO_FINDER, { q: '', flavors: [], plays: [], rarities: [], onSale: false, hideOutOfPrint: false });
    assert.deepEqual(finderFrom(''), NO_FINDER);
    assert.deepEqual(finderFrom('?'), NO_FINDER);
  });

  test('reads every key', () => {
    assert.deepEqual(finderFrom('q=ink&flavor=salty,sweet&kind=use,cast&rarity=rare,common&sale=1&print=1'), {
      q: 'ink', flavors: ['sweet', 'salty'], plays: ['cast', 'use'], rarities: ['common', 'rare'], onSale: true, hideOutOfPrint: true,
    });
  });

  test('reads a search as it was typed, with its spaces', () => {
    assert.equal(finderFrom('q=splat+ink').q, 'splat ink');
    assert.equal(finderFrom('q=a+%26+b').q, 'a & b');
  });

  test('allows a leading question mark', () => {
    assert.deepEqual(finderFrom('?flavor=salty&sale=1'), finder({ flavors: ['salty'], onSale: true }));
  });

  test('drops a value it does not know', () => {
    assert.deepEqual(finderFrom('flavor=salty,bogus').flavors, ['salty']);
    assert.deepEqual(finderFrom('kind=cast,nonsense').plays, ['cast']);
    assert.deepEqual(finderFrom('rarity=bogus').rarities, []);
  });

  test('keeps a repeated value once', () => {
    assert.deepEqual(finderFrom('flavor=salty,salty,sweet,sweet').flavors, ['sweet', 'salty']);
    assert.deepEqual(finderFrom('rarity=rare,rare').rarities, ['rare']);
  });

  test('puts each list in canonical order', () => {
    assert.deepEqual(finderFrom('flavor=pepperoni,salty,sweet').flavors, ['sweet', 'salty', 'pepperoni']);
    assert.deepEqual(finderFrom('kind=keep,use,set,cast').plays, ['cast', 'set', 'use', 'keep']);
    assert.deepEqual(finderFrom('rarity=legendary,rare,uncommon,common').rarities, ['common', 'uncommon', 'rare', 'legendary']);
  });

  test('sale and print are true only for 1', () => {
    assert.deepEqual(finderFrom('sale=1&print=1'), finder({ onSale: true, hideOutOfPrint: true }));
    for (const bad of ['0', 'true', 'yes', '', '2']) {
      assert.deepEqual(finderFrom(`sale=${bad}&print=${bad}`), NO_FINDER);
    }
  });

  test('ignores an unknown key', () => {
    assert.deepEqual(finderFrom('colour=red&flavor=salty'), finder({ flavors: ['salty'] }));
  });

  test('a repeated key reads its first value', () => {
    assert.deepEqual(finderFrom('flavor=salty&flavor=sweet').flavors, ['salty']);
    assert.equal(finderFrom('q=one&q=two').q, 'one');
    assert.equal(finderFrom('sale=1&sale=0').onSale, true);
  });
});

describe('finderQuery', () => {
  test('NO_FINDER writes nothing', () => {
    assert.equal(finderQuery(NO_FINDER), '');
  });

  test('writes the keys in order, commas as commas', () => {
    assert.equal(
      finderQuery({ q: 'ink', flavors: ['sweet', 'salty'], plays: ['cast', 'use'], rarities: ['common', 'rare'], onSale: true, hideOutOfPrint: true }),
      'q=ink&flavor=sweet,salty&kind=cast,use&rarity=common,rare&sale=1&print=1',
    );
  });

  test('writes a key only where it narrows', () => {
    assert.equal(finderQuery(finder({ onSale: true })), 'sale=1');
    assert.equal(finderQuery(finder({ hideOutOfPrint: true })), 'print=1');
    assert.equal(finderQuery(finder({ flavors: ['pepperoni'] })), 'flavor=pepperoni');
    assert.equal(finderQuery(finder({ plays: ['keep'] })), 'kind=keep');
    assert.equal(finderQuery(finder({ rarities: ['legendary'] })), 'rarity=legendary');
  });

  test('leaves a search of only white space out', () => {
    assert.equal(finderQuery(finder({ q: '   ' })), '');
    assert.equal(finderQuery(finder({ q: ' ', onSale: true })), 'sale=1');
  });

  test('encodes a search as URLSearchParams does', () => {
    assert.equal(finderQuery(finder({ q: 'splat ink' })), 'q=splat+ink');
    assert.equal(finderQuery(finder({ q: 'a & b' })), 'q=a+%26+b');
  });
});

describe('round trip', () => {
  const finders: Finder[] = [
    NO_FINDER,
    finder({ q: 'whoops' }),
    finder({ q: 'splat ink', flavors: ['salty'] }),
    finder({ flavors: ['sweet', 'salty', 'pepperoni'], plays: ['cast', 'set', 'use', 'keep'], rarities: ['common', 'uncommon', 'rare', 'legendary'], onSale: true, hideOutOfPrint: true }),
    finder({ q: 'a & b = c?', plays: ['set'], hideOutOfPrint: true }),
    finder({ rarities: ['uncommon', 'legendary'], onSale: true }),
  ];
  for (const f of finders) {
    test(`finderFrom(finderQuery(f)) is f: ${finderQuery(f) || '(none)'}`, () => {
      assert.deepEqual(finderFrom(finderQuery(f)), f);
    });
  }

  for (const s of [
    '?flavor=pepperoni,sweet,sweet,bogus&kind=use,cast&rarity=rare,common,rare&sale=1&q=ink',
    'rarity=legendary&flavor=salty&q=x&print=1&junk=1',
    'sale=0&print=maybe',
    'flavor=salty&flavor=sweet&q=a+b',
  ]) {
    test(`finderQuery(finderFrom(s)) is canonical: ${s}`, () => {
      const once = finderQuery(finderFrom(s));
      assert.equal(finderQuery(finderFrom(once)), once);
      assert.deepEqual(finderFrom(once), finderFrom(s));
    });
  }
});

describe('findCards', () => {
  const ember = card({ key: 'ember', name: 'Ember', alignment: 'salty', tag: 'Salty', rarity: 'rare', play: 'cast', kind: 'Cast' }, true);
  const frost = card({ key: 'frost', name: 'Frost', alignment: 'sweet', tag: 'Sweet', rarity: 'common', play: 'use', kind: 'Use' }, true);
  const gloom = card({ key: 'gloom', name: 'Gloom', alignment: 'pepperoni', tag: 'Pepperoni', rarity: 'legendary', play: 'set', kind: 'Set' }, false, false);
  const drift = card({ key: 'drift', name: 'Drift', alignment: 'sweet', tag: 'Sweet', rarity: 'uncommon', play: 'set', kind: 'Set' });
  const all = [gloom, frost, ember, drift];

  test('shows every card, by name, when it narrows by nothing', () => {
    assert.deepEqual(keys(findCards(all, NO_FINDER)), ['drift', 'ember', 'frost', 'gloom']);
  });

  test('returns the very objects it was given', () => {
    const out = findCards(all, NO_FINDER);
    for (const c of out) assert.ok(all.includes(c));
    assert.equal(out.find((c) => c.face.key === 'ember'), ember);
  });

  test('leaves out an unknown face, whatever the finder', () => {
    const lost = card({ key: 'lost', name: 'A card this machine no longer has', unknown: true });
    assert.deepEqual(keys(findCards([lost, ember], NO_FINDER)), ['ember']);
    assert.deepEqual(keys(findCards([lost, ember], finder({ q: 'machine' }))), []);
  });

  test('a flavor narrows to the cards of any chosen flavor', () => {
    assert.deepEqual(keys(findCards(all, finder({ flavors: ['salty'] }))), ['ember']);
    assert.deepEqual(keys(findCards(all, finder({ flavors: ['sweet', 'pepperoni'] }))), ['drift', 'frost', 'gloom']);
  });

  test('a play narrows by the face\'s play, not its kind word', () => {
    const word = card({ key: 'moved', name: 'Moved', play: 'cast', kind: 'Reversal' });
    assert.deepEqual(keys(findCards([word, frost], finder({ plays: ['cast'] }))), ['moved']);
    assert.deepEqual(keys(findCards(all, finder({ plays: ['set'] }))), ['drift', 'gloom']);
  });

  test('a rarity narrows to the cards of any chosen rarity', () => {
    assert.deepEqual(keys(findCards(all, finder({ rarities: ['common', 'legendary'] }))), ['frost', 'gloom']);
  });

  test('groups narrow together', () => {
    assert.deepEqual(keys(findCards(all, finder({ flavors: ['sweet'], plays: ['set'] }))), ['drift']);
    assert.deepEqual(keys(findCards(all, finder({ flavors: ['sweet'], plays: ['set'], rarities: ['rare'] }))), []);
  });

  test('on sale keeps the cards on sale', () => {
    assert.deepEqual(keys(findCards(all, finder({ onSale: true }))), ['ember', 'frost']);
  });

  test('hiding out of print keeps the cards in print', () => {
    assert.deepEqual(keys(findCards(all, finder({ hideOutOfPrint: true }))), ['drift', 'ember', 'frost']);
    assert.deepEqual(keys(findCards(all, finder({ hideOutOfPrint: true, onSale: true }))), ['ember', 'frost']);
  });

  test('without those switches a card on sale or out of print is still shown', () => {
    assert.ok((keys(findCards(all, finder({ onSale: false, hideOutOfPrint: false })))).includes('gloom'));
  });

  test('orders by name without regard to case', () => {
    const list = [card({ key: 'b', name: 'banana' }), card({ key: 'a', name: 'Apple' }), card({ key: 'c', name: 'Cherry' })];
    assert.deepEqual(keys(findCards(list, NO_FINDER)), ['a', 'b', 'c']);
  });

  describe('the search', () => {
    test('ignores punctuation in the search and in the cards', () => {
      const w = card({ key: 'w', name: 'Whoops!', facts: { rows: [], effect: "Don't look." } });
      const other = card({ key: 'o', name: 'Other' });
      assert.deepEqual(keys(findCards([w, other], finder({ q: 'WHOOPS' }))), ['w']);
      assert.deepEqual(keys(findCards([w, other], finder({ q: 'dont' }))), ['w']);
      assert.deepEqual(keys(findCards([w, other], finder({ q: "don't" }))), ['w']);
      assert.deepEqual(keys(findCards([w, other], finder({ q: 'whoops!' }))), ['w']);
    });

    test('a search of only punctuation or white space narrows nothing', () => {
      assert.deepEqual(keys(findCards(all, finder({ q: '  !?  ' }))), ['drift', 'ember', 'frost', 'gloom']);
      assert.deepEqual(keys(findCards(all, finder({ q: '' }))), ['drift', 'ember', 'frost', 'gloom']);
    });

    test('a word matches as a substring', () => {
      assert.deepEqual(keys(findCards(all, finder({ q: 'mbe' }))), ['ember']);
    });

    test('every word must be found, in any of the card\'s words', () => {
      const splat = card({ key: 'splat', name: 'Splat', summary: 'Covers a post in ink.' });
      const ink = card({ key: 'inkwell', name: 'Inkwell', facts: { rows: [], effect: 'Only ink.' } });
      assert.deepEqual(keys(findCards([splat, ink], finder({ q: 'splat ink' }))), ['splat']);
      assert.deepEqual(keys(findCards([splat, ink], finder({ q: 'ink splat' }))), ['splat']);
      assert.deepEqual(keys(findCards([splat, ink], finder({ q: 'ink' }))), ['inkwell', 'splat']);
    });

    for (const [field, over, q] of [
      ['name', { name: 'Zorblax' }, 'zorblax'],
      ['tag', { tag: 'Flavorzzz' }, 'flavorzzz'],
      ['kind', { kind: 'Gimmickzzz' }, 'gimmickzzz'],
      ['rarity', { rarity: 'legendary' as Rarity }, 'legend'],
      ['tagline', { tagline: 'Quibbleword here.' }, 'quibbleword'],
      ['summary', { summary: 'Snorkelword here.' }, 'snorkelword'],
      ['effect', { facts: { rows: [], effect: 'Wobbleword here.' } }, 'wobbleword'],
    ] as const) {
      test(`reads the card's ${field}`, () => {
        const target = card({ key: 'target', ...over });
        const bystander = card({ key: 'bystander', name: 'Bystander' });
        assert.deepEqual(keys(findCards([bystander, target], finder({ q }))), ['target']);
      });
    }

    test('words are not joined across the card\'s fields', () => {
      const split = card({ key: 'split', name: 'Alpha', tagline: 'beta' });
      assert.deepEqual(keys(findCards([split], finder({ q: 'alphabeta' }))), []);
    });

    test('a search narrows together with the chips', () => {
      const a = card({ key: 'a', name: 'Inky', alignment: 'salty', tag: 'Salty' });
      const b = card({ key: 'b', name: 'Inkier', alignment: 'sweet', tag: 'Sweet' });
      assert.deepEqual(keys(findCards([a, b], finder({ q: 'ink', flavors: ['sweet'] }))), ['b']);
    });

    test('with a search, the cards whose name holds every word come first, then the rest, each by name', () => {
      const list = [
        card({ key: 'zeta', name: 'Zeta Ink' }),
        card({ key: 'alpha', name: 'Alpha', facts: { rows: [], effect: 'Spills ink.' } }),
        card({ key: 'mid', name: 'Mid Ink' }),
        card({ key: 'beta', name: 'Beta', summary: 'ink again' }),
        card({ key: 'nope', name: 'Nope' }),
      ];
      assert.deepEqual(keys(findCards(list, finder({ q: 'ink' }))), ['mid', 'zeta', 'alpha', 'beta']);
    });

    test('a name that holds only some of the words does not lead', () => {
      const list = [
        card({ key: 'a', name: 'Alpha Splat', facts: { rows: [], effect: 'ink' } }),
        card({ key: 'b', name: 'Beta Splat Ink' }),
        card({ key: 'c', name: 'Gamma', tagline: 'splat ink' }),
      ];
      assert.deepEqual(keys(findCards(list, finder({ q: 'splat ink' }))), ['b', 'a', 'c']);
    });

    test('the name\'s punctuation is stripped when it is matched first', () => {
      const list = [card({ key: 'z', name: 'Zed' , facts: { rows: [], effect: 'dont' }}), card({ key: 'a', name: "Don't Stop" })];
      assert.deepEqual(keys(findCards(list, finder({ q: 'dont' }))), ['a', 'z']);
    });
  });

  test('every type of alignment and play the types allow is kept apart', () => {
    const flavors: CardFace['alignment'][] = ['sweet', 'salty', 'pepperoni'];
    const plays: Play[] = ['cast', 'set', 'use', 'keep'];
    const grid = flavors.flatMap((a) => plays.map((p) => card({ key: `${a}-${p}`, name: `${a}-${p}`, alignment: a, play: p })));
    assert.equal((findCards(grid, finder({ flavors: ['pepperoni'], plays: ['keep'] }))).length, 1);
  });
});
