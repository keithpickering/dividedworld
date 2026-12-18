import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { CardFace } from './faces.ts';
import { NO_FINDER, findCards, finderFrom, finderQuery, type Findable, type Finder } from './finder.ts';

function face(over: Partial<CardFace> & { readonly key: string }): CardFace {
  return {
    name: over.key, alignment: 'sweet', tag: 'Sweet', extra: 0, stack: 1, art: { color: 'c', ink: 'i' }, tagline: '', summary: '', says: '',
    rarity: 'common', play: 'cast', kind: 'Cast', ...over,
  };
}
const card = (over: Partial<CardFace> & { readonly key: string }, sale = true, inPrint = true): Findable => ({ face: face(over), onSale: sale, inPrint });
const keys = (list: readonly Findable[]) => list.map((c) => c.face.key);
const finder = (over: Partial<Finder>): Finder => ({ ...NO_FINDER, ...over });

describe('finderFrom', () => {
  test('lists are filtered to known values, deduplicated and put in canonical order', () => {
    assert.deepEqual(finderFrom('flavor=pepperoni,bogus,sweet,sweet').flavors, ['sweet', 'pepperoni']);
    assert.deepEqual(finderFrom('kind=keep,use,set,cast,nope').plays, ['cast', 'set', 'use', 'keep']);
    assert.deepEqual(finderFrom('rarity=legendary,common,legendary').rarities, ['common', 'legendary']);
    assert.deepEqual(finderFrom('flavor=,').flavors, []);
  });
  test('a leading ? is allowed, the first of a repeated key wins, unknown keys are ignored', () => {
    assert.deepEqual(finderFrom('?flavor=salty&flavor=sweet&zzz=1').flavors, ['salty']);
    assert.deepEqual(finderFrom('?q=a&q=b'), finder({ q: 'a' }));
  });
  test('sale and print are true only for 1', () => {
    for (const v of ['0', 'true', '', '2', '1 ']) assert.deepEqual(finderFrom(`sale=${v}&print=${v}`), NO_FINDER, v);
    assert.deepEqual(finderFrom('sale=1'), finder({ onSale: true }));
    assert.deepEqual(finderFrom('print=1'), finder({ hideOutOfPrint: true }));
  });
  test('q is kept untrimmed and decoded, both + and %20', () => {
    assert.equal(finderFrom('q=+a%2Cb+').q, ' a,b ');
    assert.equal(finderFrom('q=%20x').q, ' x');
  });
});

describe('finderQuery', () => {
  test('writes keys in the table order with commas bare', () => {
    const f = finder({ q: 'ink', flavors: ['sweet', 'salty'], plays: ['cast', 'use'], rarities: ['rare'], onSale: true, hideOutOfPrint: true });
    assert.equal(finderQuery(f), 'q=ink&flavor=sweet,salty&kind=cast,use&rarity=rare&sale=1&print=1');
    assert.equal(finderQuery(NO_FINDER), '');
  });
  test('each key only when it narrows', () => {
    assert.equal(finderQuery(finder({ onSale: true })), 'sale=1');
    assert.equal(finderQuery(finder({ hideOutOfPrint: true })), 'print=1');
    assert.equal(finderQuery(finder({ q: '   ' })), '');
    assert.equal(finderQuery(finder({ plays: ['keep'], rarities: ['legendary'] })), 'kind=keep&rarity=legendary');
  });
  test('q is trimmed and encoded like URLSearchParams, its commas as %2C', () => {
    assert.equal(finderQuery(finder({ q: '  a,b c&d ' })), 'q=a%2Cb+c%26d');
    assert.equal(finderQuery(finder({ q: 'x', flavors: ['salty'] })), 'q=x&flavor=salty');
  });
  test('writes lists in canonical order even when given out of order', () => {
    assert.equal(finderQuery(finder({ plays: ['keep', 'cast', 'use', 'set'] })), 'kind=cast,set,use,keep');
    assert.equal(finderQuery(finder({ flavors: ['pepperoni', 'sweet'], rarities: ['rare', 'common'] })), 'flavor=sweet,pepperoni&rarity=common,rare');
  });
  test('finderQuery of finderFrom is canonical', () => {
    assert.equal(finderQuery(finderFrom('print=1&kind=keep,cast&q=%20hi%20&junk=2')), 'q=hi&kind=cast,keep&print=1');
  });
});

describe('findCards', () => {
  test('the searched fields are separate words: a query never runs one field into the next', () => {
    const two = [card({ key: 'n', name: 'Ink', tag: 'Sweet', tagline: 'Wash', summary: 'Dries' })];
    assert.deepEqual(keys(findCards(two, finder({ q: 'ink sweet' }))), ['n']);
    assert.deepEqual(keys(findCards(two, finder({ q: 'inksweet' }))), []);
    assert.deepEqual(keys(findCards(two, finder({ q: 'sweetcast' }))), []);
    assert.deepEqual(keys(findCards(two, finder({ q: 'washdries' }))), []);
  });
  const cards = [
    card({ key: 'z', name: 'Zed', alignment: 'salty', tag: 'Salty', rarity: 'rare', play: 'use', kind: 'Use', tagline: 'last', facts: { rows: [], effect: 'splat the ink' } }, false),
    card({ key: 'a', name: 'alpha', summary: 'ink and splat' }),
    card({ key: 'b', name: 'Beta', facts: { rows: [], effect: "don't" } }, true, false),
    card({ key: 'u', name: 'Aaa', unknown: true }),
    card({ key: 'w', name: 'Whoops!', tagline: 'oh' }),
  ];
  test('no finder shows every known card by name, unknown ones left out, same objects', () => {
    const out = findCards(cards, NO_FINDER);
    assert.deepEqual(keys(out), ['a', 'b', 'w', 'z']);
    assert.equal(out[0], cards[1]);
  });
  test('does not reorder or mutate its input', () => {
    const copy = [...cards];
    findCards(cards, NO_FINDER);
    assert.deepEqual(cards, copy);
  });
  test('groups narrow together; empty groups narrow nothing', () => {
    assert.deepEqual(keys(findCards(cards, finder({ flavors: ['salty'] }))), ['z']);
    assert.deepEqual(keys(findCards(cards, finder({ plays: ['use', 'cast'] }))), ['a', 'b', 'w', 'z']);
    assert.deepEqual(keys(findCards(cards, finder({ rarities: ['rare'] }))), ['z']);
    assert.deepEqual(keys(findCards(cards, finder({ flavors: ['salty'], rarities: ['common'] }))), []);
  });
  test('on sale and out of print flags', () => {
    assert.deepEqual(keys(findCards(cards, finder({ onSale: true }))), ['a', 'b', 'w']);
    assert.deepEqual(keys(findCards(cards, finder({ hideOutOfPrint: true }))), ['a', 'w', 'z']);
  });
  test('search ignores case and punctuation, and needs every word', () => {
    assert.deepEqual(keys(findCards(cards, finder({ q: 'DONT' }))), ['b']);
    assert.deepEqual(keys(findCards(cards, finder({ q: 'WHOOPS' }))), ['w']);
    assert.deepEqual(keys(findCards(cards, finder({ q: 'splat  ink' }))), ['a', 'z']);
    assert.deepEqual(keys(findCards(cards, finder({ q: 'splat nothing' }))), []);
    assert.deepEqual(keys(findCards(cards, finder({ q: '!!! ?' }))), ['a', 'b', 'w', 'z']);
  });
  test('search reads name, tag, kind, rarity, tagline, summary and describe', () => {
    assert.deepEqual(keys(findCards(cards, finder({ q: 'salty' }))), ['z']);
    assert.deepEqual(keys(findCards(cards, finder({ q: 'use' }))), ['z']);
    assert.deepEqual(keys(findCards(cards, finder({ q: 'rare' }))), ['z']);
    assert.deepEqual(keys(findCards(cards, finder({ q: 'last' }))), ['z']);
    assert.deepEqual(keys(findCards(cards, finder({ q: 'oh' }))), ['w']);
  });
  test('cards whose name holds every word come first, then the rest, each by name', () => {
    const list = [
      card({ key: '1', name: 'Zebra', facts: { rows: [], effect: 'ink' } }),
      card({ key: '2', name: 'Inky', facts: { rows: [], effect: 'x' } }),
      card({ key: '3', name: 'Ape', facts: { rows: [], effect: 'ink' } }),
      card({ key: '4', name: 'Binky' }),
    ];
    assert.deepEqual(keys(findCards(list, finder({ q: 'ink' }))), ['4', '2', '3', '1']);
  });
  test('names sort in English, case-insensitively', () => {
    const list = [card({ key: '1', name: 'b' }), card({ key: '2', name: 'A' }), card({ key: '3', name: 'C' })];
    assert.deepEqual(keys(findCards(list, NO_FINDER)), ['2', '1', '3']);
  });
  test('names equal but for case or accent keep the order they came in', () => {
    const list = [card({ key: '1', name: 'Zed' }), card({ key: '2', name: 'zed' }), card({ key: '3', name: 'résumé' }), card({ key: '4', name: 'resume' })];
    assert.deepEqual(keys(findCards(list, NO_FINDER)), ['3', '4', '1', '2']);
  });
  test('search keeps letters beyond ASCII and digits, and drops a word of punctuation alone', () => {
    const list = [card({ key: 'c', name: 'Caféine', facts: { rows: [], effect: 'x' } }), card({ key: 'r', name: 'R2D2', facts: { rows: [], effect: 'x' } })];
    assert.deepEqual(keys(findCards(list, finder({ q: 'fine' }))), []);
    assert.deepEqual(keys(findCards(list, finder({ q: 'caféine' }))), ['c']);
    assert.deepEqual(keys(findCards(list, finder({ q: 'rd' }))), []);
    assert.deepEqual(keys(findCards(list, finder({ q: 'r2 ?! d2' }))), ['r']);
  });
});
