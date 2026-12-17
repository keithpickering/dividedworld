import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { CardRules } from '../../rules/cards.ts';
import type { Settings } from '../../rules/types.ts';
import { faceOf, refundedFace, unknownFace, type CardKinds } from './faces.ts';
import { cardFacts, factsWords } from './facts.ts';
import type { CardUi } from './types.ts';

const settings = { setLasts: { unit: 'day', count: 7 }, economy: {} } as unknown as Settings;
const kinds: CardKinds = { cast: 'Move', set: 'Reversal', use: 'Gimmick' };
const ok = { ok: true as const, value: undefined };
const rules = { key: 'stand-in', name: 'Stand-In', alignment: 'salty', rarity: 'uncommon', lasts: { unit: 'day', count: 7 }, stack: 2, playPrice: () => 0, canApply: () => ok, validateConfig: (c: unknown) => ({ ok: true, value: c }) } as unknown as CardRules;
const setRules = { ...rules, key: 'set-in', play: 'set', lasts: undefined } as unknown as CardRules;
/** A card's words. `describe` is what a face still reads today, and the build is free to stop reading it (and to drop it from `CardUi`: the cast allows both). */
const uiOf = (over: Record<string, unknown> = {}): CardUi => ({ key: 'stand-in', art: { color: '#f00', ink: '#000', tagline: 'Short.' }, effect: () => 'Folds the post under a bar.', summary: 'One sentence.', describe: () => 'In full.', ...over }) as unknown as CardUi;

describe('a card\'s face carries its facts', () => {
  test('facts is what cardFacts says of the card, and says is that read out', () => {
    for (const [r, ui] of [[rules, uiOf()], [setRules, uiOf({ key: 'set-in' })]] as const) {
      const face = faceOf(r, ui, settings, kinds);
      const info = cardFacts(r, ui, settings, kinds);
      assert.ok(face.facts, 'the face has no facts');
      assert.deepEqual(face.facts, info);
      assert.equal(face.says, factsWords(info));
    }
  });

  test('says holds the table facts and the effect', () => {
    const face = faceOf(rules, uiOf(), settings, kinds);
    assert.ok((face.says ?? '').startsWith('Rarity: Uncommon. Flavor: Salty. Type: Move.'));
    assert.ok((face.says ?? '').endsWith('Effect: Folds the post under a bar.'));
  });

  test('the summary is the face line under the settings, from a string or from a function', () => {
    assert.equal(faceOf(rules, uiOf({ summary: 'Folds a post.' }), settings, kinds).summary, 'Folds a post.');
    const seen: Settings[] = [];
    const face = faceOf(rules, uiOf({ summary: (s: Settings) => { seen.push(s); return 'Folds a post for 7 days.'; } }), settings, kinds);
    assert.equal(face.summary, 'Folds a post for 7 days.');
    assert.equal(seen[0], settings);
  });
});

describe('a face with no card of its own', () => {
  test('an unknown card has no facts and says so plainly', () => {
    const face = unknownFace('gone', undefined);
    assert.equal(face.facts, undefined);
    assert.equal(face.says, 'A card this machine no longer has');
  });

  test('a withdrawn card has no facts and says its refund line', () => {
    const face = refundedFace('bluff', undefined, 100);
    assert.equal(face.facts, undefined);
    assert.equal(face.says, 'Withdrawn: refunded 1.00 orb.');
    assert.equal(refundedFace('bluff', undefined, 250).says, 'Withdrawn: refunded 2.50 orbs.');
  });
});

describe('describe is gone from a face', () => {
  test('no kind of face has a describe key', () => {
    for (const face of [faceOf(rules, uiOf(), settings, kinds), unknownFace('gone', undefined), refundedFace('bluff', undefined, 100)]) {
      assert.equal('describe' in face, false);
    }
  });
});
