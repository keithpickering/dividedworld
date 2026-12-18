/**
 * The info rows on stand-in rules (facts.ts `cardFacts`): this file uses stand-in rules and names no real card.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { CardRules, Reach } from '../../rules/cards.ts';
import type { Settings } from '../../rules/types.ts';
import { cardFacts, factsWords, FACT_LABELS, type CardFacts, type Fact, type FactKey } from './facts.ts';
import type { CardKinds } from './faces.ts';
import type { CardUi } from './types.ts';

const settings = { setLasts: { unit: 'day', count: 7 } } as unknown as Settings;
const kinds: CardKinds = { cast: 'Move', set: 'Reversal', use: 'Gimmick' };
const rulesOf = (over: Record<string, unknown> = {}): CardRules => ({ key: 'stand-in', alignment: 'sweet', rarity: 'uncommon', lasts: { unit: 'week', count: 1 }, ...over }) as unknown as CardRules;
const uiOf = (over: Record<string, unknown> = {}): CardUi => ({ key: 'stand-in', effect: () => 'Does a thing.', ...over }) as unknown as CardUi;
const rowOf = (rules: CardRules, key: FactKey, ui: CardUi = uiOf(), s: Settings = settings): Fact => {
  const row = cardFacts(rules, ui, s, kinds).rows.find((r) => r.key === key);
  assert.ok(row, `no ${key} row`);
  return row;
};
const value = (rules: CardRules, key: FactKey, ui: CardUi = uiOf(), s: Settings = settings): string => rowOf(rules, key, ui, s).value;

describe('every row on a stand-in card', () => {
  test('a plain cast', () => {
    const info = cardFacts(rulesOf(), uiOf(), settings, kinds);
    assert.deepEqual(info.rows.map((r) => [r.key, r.value]), [['rarity', 'Uncommon'], ['alignment', 'Sweet'], ['type', 'Move'], ['landsOn', 'Any post'], ['lasts', 'A week'], ['max', '1 per post'], ['faceDown', 'Can set'], ['extra', 'None']]);
    assert.equal(info.rows.find((r) => r.key === 'rarity')?.gem, '◆');
    assert.equal(FACT_LABELS.extra, 'Extra Aura to play');
    assert.equal(info.effect, 'Does a thing.');
  });
  test('a set card', () => {
    const set = rulesOf({ play: 'set', lasts: undefined });
    assert.equal(value(set, 'landsOn'), 'Your own post');
    assert.equal(value(set, 'lasts'), 'Until it springs, or 7 days (then back to your hand)');
    assert.equal(value(set, 'faceDown'), 'Set only');
    assert.equal(value(set, 'max'), '1 per post');
  });
  test('a use card and an instant card', () => {
    assert.equal(value(rulesOf({ play: 'use', reaches: ['thread'] }), 'landsOn'), 'A thread your character started');
    assert.equal(value(rulesOf({ play: 'use', reaches: ['thread'] }), 'faceDown'), 'No');
    const instant = rulesOf({ cuts: {}, lasts: undefined });
    assert.equal(value(instant, 'lasts'), 'Instant');
    assert.equal(value(instant, 'max'), '\u2014');
  });
  test('reaches', () => {
    assert.equal(value(rulesOf({ reaches: ['board'] }), 'landsOn'), 'A board');
    assert.equal(value(rulesOf({ reaches: ['post', 'thread'] as Reach[], stack: 2 }), 'landsOn'), 'A post or a thread');
    assert.equal(value(rulesOf({ reaches: ['post', 'thread'] as Reach[], stack: 2 }), 'max'), '2 per post or thread');
  });
  test('spans', () => {
    assert.equal(value(rulesOf({ lasts: { unit: 'day', count: 7 } }), 'lasts'), 'A week');
    assert.equal(value(rulesOf({ lasts: { unit: 'hour', count: 1 } }), 'lasts'), 'An hour');
    assert.equal(value(rulesOf({ lasts: { unit: 'week', count: 2 } }), 'lasts'), '2 weeks');
  });
  test('a card with no way to say how long throws, naming it', () => {
    assert.throws(() => cardFacts(rulesOf({ key: 'k-1', lasts: undefined }), uiOf(), settings), /k-1/);
  });
  test('a card with no effect throws, naming it', () => {
    assert.throws(() => cardFacts(rulesOf({ key: 'k-2' }), uiOf({ effect: undefined }), settings), /k-2/);
  });
});

describe('more rows, across reaches', () => {
  const cases: ReadonlyArray<readonly [string, Record<string, unknown>, FactKey, string]> = [
    ['landsOn, a character cast', { reaches: ['character'] }, 'landsOn', 'A character, from any of its posts'],
    ['landsOn, a thread cast', { reaches: ['thread'] }, 'landsOn', 'A thread, from its title'],
    ['landsOn, a use card on a post', { play: 'use', reaches: ['post'] }, 'landsOn', 'Your own post'],
    ['landsOn, a use card on a character', { play: 'use', reaches: ['character'] }, 'landsOn', 'Your own character'],
    ['max, a board-only card', { reaches: ['board'] }, 'max', '1 per board'],
    ['faceDown, a face-up-only cast card', { cuts: {}, lasts: undefined }, 'faceDown', 'No'],
    ['lasts, a day', { lasts: { unit: 'day', count: 1 } }, 'lasts', 'A day'],
    ['lasts, 3 days', { lasts: { unit: 'day', count: 3 } }, 'lasts', '3 days'],
    ['lasts, a week as 1 week', { lasts: { unit: 'week', count: 1 } }, 'lasts', 'A week'],
  ];
  for (const [name, over, key, expected] of cases) test(name, () => assert.equal(value(rulesOf(over), key), expected));
  test('type with kinds omitted reads Cast', () => assert.equal(cardFacts(rulesOf(), uiOf(), settings).rows.find((r) => r.key === 'type')?.value, 'Cast'));
  test('a set card lasts as long as setLasts says', () => {
    const set = rulesOf({ play: 'set', lasts: undefined });
    assert.equal(value(set, 'lasts', uiOf(), { setLasts: { unit: 'day', count: 1 } } as unknown as Settings), 'Until it springs, or a day (then back to your hand)');
    assert.equal(value(set, 'lasts', uiOf(), { setLasts: { unit: 'week', count: 1 } } as unknown as Settings), 'Until it springs, or a week (then back to your hand)');
  });
  test('each where branch of the Can set explanation', () => {
    for (const [reaches, where] of [[['post'], 'the quoting post'], [['character'], 'the quoting post\'s character'], [['thread'], 'the quoting post\'s thread']] as const) {
      assert.match(rowOf(rulesOf({ reaches }), 'faceDown').explain ?? '', new RegExp(`lands on ${where} at no extra cost`));
    }
  });
  test('the eight labels, in order, with the plan\'s words', () => {
    const rows = cardFacts(rulesOf(), uiOf(), settings, kinds).rows;
    assert.deepEqual(rows.map((r) => [r.key, r.label]), [['rarity', 'Rarity'], ['alignment', 'Flavor'], ['type', 'Type'], ['landsOn', 'Lands on'], ['lasts', 'Lasts'], ['max', 'Max'], ['faceDown', 'Face down'], ['extra', 'Extra Aura to play']]);
    for (const r of rows) assert.equal(r.label, FACT_LABELS[r.key]);
    assert.equal(Object.keys(FACT_LABELS).length, 8);
  });
});

describe('a landing it cannot word is refused, naming the card', () => {
  test('a use card whose first reach has no use words', () => {
    assert.throws(() => cardFacts(rulesOf({ key: 'k-3', play: 'use', reaches: ['board'] }), uiOf(), settings), /k-3/);
  });
  test('a card with no reaches', () => {
    assert.throws(() => cardFacts(rulesOf({ key: 'k-4', reaches: [] }), uiOf(), settings), /k-4/);
    assert.throws(() => cardFacts(rulesOf({ key: 'k-5', play: 'use', reaches: [] }), uiOf(), settings), /k-5/);
  });
  test('unless the card words those rows itself', () => {
    assert.equal(value(rulesOf({ key: 'k-6', play: 'use', reaches: ['board'] }), 'landsOn', uiOf({ landsOn: 'Here', max: 'Two' })), 'Here');
    assert.equal(value(rulesOf({ key: 'k-7', reaches: [] }), 'max', uiOf({ landsOn: 'Here', max: 'Two' })), 'Two');
  });
});

describe('a card\'s own words win', () => {
  test('on each row it can word', () => {
    const ui = uiOf({ landsOn: 'Here', lasts: () => 'Forever', max: 'Two', extra: () => '+1' });
    for (const rules of [rulesOf(), rulesOf({ play: 'set', lasts: undefined }), rulesOf({ cuts: {}, lasts: undefined })]) {
      assert.deepEqual((['landsOn', 'lasts', 'max', 'extra'] as const).map((k) => value(rules, k, ui)), ['Here', 'Forever', 'Two', '+1']);
    }
  });
});

describe('face-down explanation and factsWords', () => {
  test('can set, with a note and where it lands', () => {
    const row = rowOf(rulesOf({ reaches: ['character'] }), 'faceDown', uiOf({ setNote: 'Note.' }));
    assert.equal(row.explain, 'Set it face down on your own post instead. It springs on the next quote of that post and lands on the quoting post\'s character at no extra cost, using up the card. Note. If nobody quotes it within 7 days, it comes back to your hand.');
  });
  test('set only and no', () => {
    assert.match(rowOf(rulesOf({ play: 'set', lasts: undefined }), 'faceDown').explain ?? '', /^Everyone sees a card back/);
    assert.equal(rowOf(rulesOf({ play: 'use' }), 'faceDown').explain, undefined);
  });
  test('factsWords with and without an explanation, and the period rule', () => {
    const info: CardFacts = { rows: [{ key: 'max', label: 'Max', value: 'Wow!' }, { key: 'faceDown', label: 'Face down', value: 'Can set', explain: 'Why.' }, { key: 'extra', label: 'Extra Aura to play', value: 'None' }], effect: 'Does it.' };
    assert.equal(factsWords(info), 'Max: Wow! Face down: Can set. Why. Extra Aura to play: None. Effect: Does it.');
  });
});
