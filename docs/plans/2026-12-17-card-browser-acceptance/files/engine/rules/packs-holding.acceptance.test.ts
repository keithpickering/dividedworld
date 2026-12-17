import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { CardRules, Rarity } from './cards.ts';
import { packsHolding, type PackRules } from './packs.ts';

const ok = { ok: true as const, value: undefined };
/* Cards of the test's own: nothing here is any instance's card. */
const make = (key: string, rarity: Rarity, extra: Partial<CardRules> = {}): CardRules => ({
  key, name: key, alignment: 'sweet', rarity, playPrice: () => 0, canApply: () => ok, validateConfig: (c) => ({ ok: true, value: c }), ...extra,
});
const writes = {} as unknown as NonNullable<CardRules['writes']>;

const pebble = make('pebble', 'common');
const gem = make('gem', 'rare');
const crown = make('crown', 'legendary');
const old = make('old', 'common', { retired: true });
const event = make('event', 'common', { eventOnly: true });
const quill = make('quill', 'common', { writes });
const cards = [pebble, gem, crown, old, event, quill];
const voiced = { oldVoice: true };
const voiceless = { oldVoice: false };

const commons: PackRules = { key: 'commons', pulls: [{ weights: { common: 1 } }, { weights: { common: 1 } }] };
const treasure: PackRules = { key: 'treasure', pulls: [{ weights: { common: 3 } }, { weights: { rare: 1, legendary: 1 } }] };
const fixed: PackRules = { key: 'starter', contents: ['pebble', 'old', 'ghost'] };
const packs = [commons, treasure, fixed];

describe('packsHolding', () => {
  test('lists the packs that can hand the card out, in the packs\' order', () => {
    assert.deepEqual(packsHolding('pebble', packs, cards, voiced), ['commons', 'treasure', 'starter']);
    assert.deepEqual(packsHolding('pebble', [fixed, treasure, commons], cards, voiced), ['starter', 'treasure', 'commons']);
  });

  test('a pack that rolls holds a card any one of its pulls can hand out', () => {
    assert.deepEqual(packsHolding('gem', packs, cards, voiced), ['treasure']);
    assert.deepEqual(packsHolding('crown', packs, cards, voiced), ['treasure']);
  });

  test('a pack that never rolls the card\'s rarity does not hold it', () => {
    assert.deepEqual(packsHolding('gem', [commons], cards, voiced), []);
    assert.deepEqual(packsHolding('gem', [{ key: 'zero', pulls: [{ weights: { rare: 0, common: 1 } }] }], cards, voiced), []);
  });

  test('a fixed pack holds a card its contents name', () => {
    assert.deepEqual(packsHolding('pebble', [fixed], cards, voiced), ['starter']);
    assert.deepEqual(packsHolding('gem', [fixed], cards, voiced), []);
  });

  test('a fixed pack holds a card out of print that its contents name', () => {
    assert.deepEqual(packsHolding('old', [fixed], cards, voiced), ['starter']);
  });

  test('a card out of print is held by no pack that rolls', () => {
    assert.deepEqual(packsHolding('old', [commons, treasure], cards, voiced), []);
  });

  test('an event-only card is held by no pack that rolls', () => {
    assert.deepEqual(packsHolding('event', [commons, treasure], cards, voiced), []);
  });

  test('a card a pack leaves out is not held by that pack, and is by the others', () => {
    const leaving: PackRules = { key: 'leaving', pulls: [{ weights: { common: 1 } }], leaves: ['pebble'] };
    assert.deepEqual(packsHolding('pebble', [leaving, commons], cards, voiced), ['commons']);
    assert.deepEqual(packsHolding('pebble', [leaving], cards, voiced), []);
  });

  test('a card withheld from the instance is not held by a pack that rolls, and is where it is not withheld', () => {
    assert.deepEqual(packsHolding('quill', [commons], cards, voiceless), []);
    assert.deepEqual(packsHolding('quill', [commons], cards, voiced), ['commons']);
  });

  test('a key that names no card is held by no pack that rolls', () => {
    assert.deepEqual(packsHolding('ghost', [commons, treasure], cards, voiced), []);
  });

  test('a fixed pack holds a key that names no card if its contents name it', () => {
    assert.deepEqual(packsHolding('ghost', packs, cards, voiced), ['starter']);
  });

  test('returns an empty list when no pack holds it, or there are no packs', () => {
    assert.deepEqual(packsHolding('crown', [commons, fixed], cards, voiced), []);
    assert.deepEqual(packsHolding('pebble', [], cards, voiced), []);
  });
});
