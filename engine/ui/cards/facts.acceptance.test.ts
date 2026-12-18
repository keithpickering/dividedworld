import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { CardRules, Reach } from '../../rules/cards.ts';
import type { Settings } from '../../rules/types.ts';
import { cardFacts, factsWords, FACT_LABELS, type CardFacts, type Fact } from './facts.ts';
import type { CardKinds } from './faces.ts';
import type { CardUi } from './types.ts';

const settings = { setLasts: { unit: 'day', count: 7 }, economy: {} } as unknown as Settings;
const kinds: CardKinds = { cast: 'Move', set: 'Reversal', use: 'Gimmick' };
const ok = { ok: true as const, value: undefined };

/** Stand-in rules: a common sweet cast on a post for no limit's worth of anything; each case changes what it is about. */
const rulesOf = (over: Record<string, unknown> = {}): CardRules => ({
  key: 'stand-in', name: 'Stand-In', alignment: 'sweet', rarity: 'common', lasts: { unit: 'day', count: 7 },
  playPrice: () => 0, canApply: () => ok, validateConfig: (c: unknown) => ({ ok: true, value: c }), ...over,
}) as unknown as CardRules;
/** A card's words, with no `describe` (a later task removes it). */
const uiOf = (over: Record<string, unknown> = {}): CardUi => ({ key: 'stand-in', art: { color: '#f00', ink: '#000' }, effect: () => 'Does a thing.', ...over }) as unknown as CardUi;

const rowOf = (info: CardFacts, key: Fact['key']): Fact => {
  const row = info.rows.find((r) => r.key === key);
  assert.ok(row, `no ${key} row`);
  return row;
};
const valueOf = (rules: CardRules, key: Fact['key'], ui: CardUi = uiOf(), s: Settings = settings, k: CardKinds | undefined = kinds): string => rowOf(cardFacts(rules, ui, s, k), key).value;

describe('the labels and the eight rows', () => {
  test('FACT_LABELS says each row in sentence case', () => {
    assert.deepEqual({ ...FACT_LABELS }, { rarity: 'Rarity', alignment: 'Flavor', type: 'Type', landsOn: 'Lands on', lasts: 'Lasts', max: 'Max', faceDown: 'Face down', extra: 'Extra Aura to play' });
  });

  test('every card has all eight rows, in order, each with its label', () => {
    for (const rules of [rulesOf(), rulesOf({ play: 'set', lasts: undefined }), rulesOf({ cuts: { upTo: 'common' }, lasts: undefined })]) {
      const info = cardFacts(rules, uiOf(), settings, kinds);
      assert.deepEqual(info.rows.map((r) => r.key), ['rarity', 'alignment', 'type', 'landsOn', 'lasts', 'max', 'faceDown', 'extra']);
      for (const row of info.rows) assert.equal(row.label, FACT_LABELS[row.key]);
    }
  });

  test('the effect is the card\'s effect under the settings it was given', () => {
    const seen: Settings[] = [];
    const info = cardFacts(rulesOf(), uiOf({ effect: (s: Settings) => { seen.push(s); return 'Folds the post under a bar.'; } }), settings, kinds);
    assert.equal(info.effect, 'Folds the post under a bar.');
    assert.equal(seen[0], settings);
  });
});

describe('rarity, alignment and type', () => {
  test('the rarity row says the rarity and carries the gem, and no other row has a gem', () => {
    const info = cardFacts(rulesOf({ rarity: 'uncommon' }), uiOf(), settings, kinds);
    assert.equal(rowOf(info, 'rarity').value, 'Uncommon');
    assert.equal(rowOf(info, 'rarity').gem, '◆');
    assert.equal(cardFacts(rulesOf({ rarity: 'common' }), uiOf(), settings, kinds).rows[0]?.gem, '●');
    assert.deepEqual(info.rows.filter((r) => r.gem !== undefined).map((r) => r.key), ['rarity']);
  });

  test('the alignment row reads as a tag does', () => {
    assert.equal(valueOf(rulesOf({ alignment: 'salty' }), 'alignment'), 'Salty');
    assert.equal(valueOf(rulesOf({ alignment: 'pepperoni' }), 'alignment'), 'Pepperoni');
  });

  test('the type row is the instance\'s word for the play, or the play capitalized with none', () => {
    assert.equal(valueOf(rulesOf(), 'type'), 'Move');
    assert.equal(valueOf(rulesOf({ play: 'set' }), 'type'), 'Reversal');
    assert.equal(valueOf(rulesOf({ play: 'use', reaches: ['character'] }), 'type'), 'Gimmick');
    assert.equal(rowOf(cardFacts(rulesOf(), uiOf(), settings), 'type').value, 'Cast');
    assert.equal(rowOf(cardFacts(rulesOf({ play: 'set' }), uiOf(), settings), 'type').value, 'Set');
  });
});

describe('where a card lands', () => {
  test('a set card lands on your own post', () => {
    assert.equal(valueOf(rulesOf({ play: 'set' }), 'landsOn'), 'Your own post');
  });

  test('a use card lands by its first reach', () => {
    assert.equal(valueOf(rulesOf({ play: 'use' }), 'landsOn'), 'Your own post');
    assert.equal(valueOf(rulesOf({ play: 'use', reaches: ['post'] }), 'landsOn'), 'Your own post');
    assert.equal(valueOf(rulesOf({ play: 'use', reaches: ['character'] }), 'landsOn'), 'Your own character');
    assert.equal(valueOf(rulesOf({ play: 'use', reaches: ['thread'] }), 'landsOn'), 'A thread your character started');
    assert.equal(valueOf(rulesOf({ play: 'use', reaches: ['character', 'thread'] }), 'landsOn'), 'Your own character');
  });

  test('a cast with one reach says it', () => {
    assert.equal(valueOf(rulesOf(), 'landsOn'), 'Any post');
    assert.equal(valueOf(rulesOf({ reaches: ['post'] }), 'landsOn'), 'Any post');
    assert.equal(valueOf(rulesOf({ reaches: ['character'] }), 'landsOn'), 'A character, from any of its posts');
    assert.equal(valueOf(rulesOf({ reaches: ['thread'] }), 'landsOn'), 'A thread, from its title');
    assert.equal(valueOf(rulesOf({ reaches: ['board'] }), 'landsOn'), 'A board');
  });

  test('a cast with several reaches joins them with "or"', () => {
    assert.equal(valueOf(rulesOf({ reaches: ['post', 'character'] as Reach[] }), 'landsOn'), 'A post or a character');
    assert.equal(valueOf(rulesOf({ reaches: ['post', 'character', 'thread'] as Reach[] }), 'landsOn'), 'A post or a character or a thread');
    assert.equal(valueOf(rulesOf({ reaches: ['thread', 'board'] as Reach[] }), 'landsOn'), 'A thread or a board');
  });

  test('the card\'s own words for it always win', () => {
    assert.equal(valueOf(rulesOf({ play: 'set' }), 'landsOn', uiOf({ landsOn: 'Wherever it likes' })), 'Wherever it likes');
    assert.equal(valueOf(rulesOf(), 'landsOn', uiOf({ landsOn: 'Wherever it likes' })), 'Wherever it likes');
  });
});

describe('how long a card lasts', () => {
  test('a set card springs or comes back, in the settings\' words', () => {
    const set = rulesOf({ play: 'set', lasts: undefined });
    assert.equal(valueOf(set, 'lasts'), 'Until it springs, or 7 days (then back to your hand)');
    assert.equal(valueOf(set, 'lasts', uiOf(), { ...settings, setLasts: { unit: 'day', count: 1 } } as Settings), 'Until it springs, or a day (then back to your hand)');
    assert.equal(valueOf(set, 'lasts', uiOf(), { ...settings, setLasts: { unit: 'hour', count: 1 } } as Settings), 'Until it springs, or an hour (then back to your hand)');
    assert.equal(valueOf(set, 'lasts', uiOf(), { ...settings, setLasts: { unit: 'week', count: 1 } } as Settings), 'Until it springs, or a week (then back to your hand)');
  });

  test('an instant card is instant, and the rules\' own span is said capitalized', () => {
    assert.equal(valueOf(rulesOf({ cuts: { upTo: 'common' }, lasts: undefined }), 'lasts'), 'Instant');
    assert.equal(valueOf(rulesOf({ discipline: { kind: 'unban' }, lasts: undefined }), 'lasts'), 'Instant');
    assert.equal(valueOf(rulesOf({ lasts: { unit: 'day', count: 7 } }), 'lasts'), 'A week');
    assert.equal(valueOf(rulesOf({ lasts: { unit: 'week', count: 1 } }), 'lasts'), 'A week');
    assert.equal(valueOf(rulesOf({ lasts: { unit: 'day', count: 1 } }), 'lasts'), 'A day');
    assert.equal(valueOf(rulesOf({ lasts: { unit: 'hour', count: 1 } }), 'lasts'), 'An hour');
    assert.equal(valueOf(rulesOf({ lasts: { unit: 'day', count: 3 } }), 'lasts'), '3 days');
    assert.equal(valueOf(rulesOf({ lasts: { unit: 'week', count: 2 } }), 'lasts'), '2 weeks');
  });

  test('the card\'s own words for it win, and are given the settings', () => {
    const seen: Settings[] = [];
    const lasts = (s: Settings): string => { seen.push(s); return 'No limit'; };
    assert.equal(valueOf(rulesOf({ lasts: undefined }), 'lasts', uiOf({ lasts })), 'No limit');
    assert.equal(seen[0], settings);
    assert.equal(valueOf(rulesOf({ play: 'set', lasts: undefined }), 'lasts', uiOf({ lasts: () => 'Until the author peels it' })), 'Until the author peels it');
    assert.equal(valueOf(rulesOf({ lasts: { unit: 'day', count: 3 } }), 'lasts', uiOf({ lasts: () => 'One settlement window' })), 'One settlement window');
    assert.equal(valueOf(rulesOf({ cuts: { upTo: 'common' }, lasts: undefined }), 'lasts', uiOf({ lasts: () => 'Your next Move, within 3 days' })), 'Your next Move, within 3 days');
  });

  test('a card with no span, no words for one and no set or instant play is refused by name', () => {
    assert.throws(() => cardFacts(rulesOf({ key: 'lost-card', lasts: undefined }), uiOf({ key: 'lost-card' }), settings, kinds), (e: unknown) => e instanceof Error && e.message.includes('lost-card'));
  });
});

describe('how many of a card one reach takes', () => {
  test('the stack, per what each reach holds', () => {
    assert.equal(valueOf(rulesOf(), 'max'), '1 per post');
    assert.equal(valueOf(rulesOf({ stack: 3 }), 'max'), '3 per post');
    assert.equal(valueOf(rulesOf({ play: 'set', stack: 2 }), 'max'), '2 per post');
    assert.equal(valueOf(rulesOf({ reaches: ['character'] }), 'max'), '1 per character');
    assert.equal(valueOf(rulesOf({ reaches: ['thread'] }), 'max'), '1 per thread');
    assert.equal(valueOf(rulesOf({ reaches: ['board'] }), 'max'), '1 per board');
    assert.equal(valueOf(rulesOf({ reaches: ['post', 'character'] as Reach[], stack: 2 }), 'max'), '2 per post or character');
    assert.equal(valueOf(rulesOf({ play: 'use', reaches: ['character'] }), 'max'), '1 per character');
  });

  test('an instant card has none, and the card\'s own words win', () => {
    assert.equal(valueOf(rulesOf({ cuts: { upTo: 'common' }, lasts: undefined }), 'max'), '—');
    assert.equal(valueOf(rulesOf(), 'max', uiOf({ max: 'Once per Mod Bot visit' })), 'Once per Mod Bot visit');
    assert.equal(valueOf(rulesOf({ cuts: { upTo: 'common' }, lasts: undefined }), 'max', uiOf({ max: 'One at a time' })), 'One at a time');
  });
});

describe('face down', () => {
  test('a set card is set only, a use card or one that must be face up says no, and any other can set', () => {
    assert.equal(valueOf(rulesOf({ play: 'set' }), 'faceDown'), 'Set only');
    assert.equal(valueOf(rulesOf({ play: 'use', reaches: ['character'] }), 'faceDown'), 'No');
    assert.equal(valueOf(rulesOf({ replies: true }), 'faceDown'), 'No');
    assert.equal(valueOf(rulesOf({ cuts: { upTo: 'common' }, lasts: undefined }), 'faceDown'), 'No');
    assert.equal(valueOf(rulesOf(), 'faceDown'), 'Can set');
  });

  test('a card that can be set explains it, in the place it lands and the span it waits', () => {
    const tail = ' If nobody quotes it within 7 days, it comes back to your hand.';
    const head = (where: string): string => `Set it face down on your own post instead. It springs on the next quote of that post and lands on ${where} at no extra cost, using up the card.`;
    const explain = (rules: CardRules, ui: CardUi = uiOf(), s: Settings = settings): string | undefined => rowOf(cardFacts(rules, ui, s, kinds), 'faceDown').explain;
    assert.equal(explain(rulesOf()), `${head('the quoting post')}${tail}`);
    assert.equal(explain(rulesOf({ reaches: ['post', 'character'] as Reach[] })), `${head('the quoting post')}${tail}`);
    assert.equal(explain(rulesOf({ reaches: ['character'] })), `${head('the quoting post\'s character')}${tail}`);
    assert.equal(explain(rulesOf({ reaches: ['thread'] })), `${head('the quoting post\'s thread')}${tail}`);
    assert.equal(explain(rulesOf(), uiOf({ setNote: 'A set one waits for a quote whose own words hold its phrase.' })), `${head('the quoting post')} A set one waits for a quote whose own words hold its phrase.${tail}`);
    assert.equal(explain(rulesOf(), uiOf(), { ...settings, setLasts: { unit: 'hour', count: 1 } } as Settings), `${head('the quoting post')} If nobody quotes it within an hour, it comes back to your hand.`);
  });

  test('a set-only card explains what a card back does, and a card that cannot be set explains nothing', () => {
    assert.equal(rowOf(cardFacts(rulesOf({ play: 'set' }), uiOf(), settings, kinds), 'faceDown').explain, 'Everyone sees a card back on your post. It springs once, the first time what EFFECT names happens.');
    assert.equal(rowOf(cardFacts(rulesOf({ play: 'use', reaches: ['character'] }), uiOf(), settings, kinds), 'faceDown').explain, undefined);
    assert.equal(rowOf(cardFacts(rulesOf({ replies: true }), uiOf(), settings, kinds), 'faceDown').explain, undefined);
    assert.equal(cardFacts(rulesOf(), uiOf(), settings, kinds).rows.filter((r) => r.key !== 'faceDown').some((r) => r.explain !== undefined), false);
  });
});

describe('the extra Aura to play', () => {
  test('none, unless the card says otherwise, in the settings it was given', () => {
    assert.equal(valueOf(rulesOf(), 'extra'), 'None');
    const seen: Settings[] = [];
    assert.equal(valueOf(rulesOf(), 'extra', uiOf({ extra: (s: Settings) => { seen.push(s); return '+0.25 per 50 characters it covers, 2.00 at most'; } })), '+0.25 per 50 characters it covers, 2.00 at most');
    assert.equal(seen[0], settings);
  });
});

describe('what a screen reader is told', () => {
  const info: CardFacts = {
    rows: [
      { key: 'rarity', label: 'Rarity', value: 'Common', gem: '●' },
      { key: 'alignment', label: 'Flavor', value: 'Salty' },
      { key: 'max', label: 'Max', value: 'Lots!' },
      { key: 'faceDown', label: 'Face down', value: 'Can set', explain: 'Set it face down. It comes back to your hand.' },
      { key: 'extra', label: 'Extra Aura to play', value: 'None' },
    ],
    effect: 'Folds the post under a bar.',
  };

  test('each row is "label: value." with its explanation after it, then the effect, joined by single spaces', () => {
    assert.equal(factsWords(info), 'Rarity: Common. Flavor: Salty. Max: Lots! Face down: Can set. Set it face down. It comes back to your hand. Extra Aura to play: None. Effect: Folds the post under a bar.');
  });

  test('a value that ends in a period or a question mark takes no second one', () => {
    const words = factsWords({ rows: [{ key: 'lasts', label: 'Lasts', value: 'As long as it takes.' }, { key: 'max', label: 'Max', value: 'Who knows?' }], effect: 'Does it.' });
    assert.equal(words, 'Lasts: As long as it takes. Max: Who knows? Effect: Does it.');
  });

  test('a whole card reads in the order of its screen', () => {
    const words = factsWords(cardFacts(rulesOf({ alignment: 'salty' }), uiOf({ effect: () => 'Folds the post under a bar.' }), settings, kinds));
    assert.equal(words, `Rarity: Common. Flavor: Salty. Type: Move. Lands on: Any post. Lasts: A week. Max: 1 per post. Face down: Can set. ${'Set it face down on your own post instead. It springs on the next quote of that post and lands on the quoting post at no extra cost, using up the card. If nobody quotes it within 7 days, it comes back to your hand.'} Extra Aura to play: None. Effect: Folds the post under a bar.`);
  });
});
