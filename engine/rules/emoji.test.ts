import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { SecretEmoji } from './types.ts';
import { LOCAL_PREFIX, codeword, codewordHash, emojiBase, emojiOfKey, localKey, localReaction, quadrantsFor, singleEmoji } from './emoji.ts';

const set = [{ emoji: '👍' }, { emoji: '❤️' }];
const samples = {
  skull: '💀',
  heart: '❤️',
  flag: '🇺🇸',
  keycap: '1️⃣',
  family: '👨‍👩‍👧‍👦',
  tonedHand: '👍🏽',
};

test('one emoji of every shape is accepted and round-trips through its key', () => {
  for (const [name, e] of Object.entries(samples)) {
    assert.equal(singleEmoji(e), e, name);
    assert.equal(singleEmoji(`  ${e}\n`), e, `${name} trimmed`);
    const key = localKey(e);
    assert.match(key, /^[a-z][a-z0-9-]*$/, `${name} key fits the key pattern`);
    assert.equal(key.startsWith(LOCAL_PREFIX), true, name);
    assert.equal(emojiOfKey(key), e, `${name} round-trips`);
  }
  assert.equal(localKey('💀'), 'x-1f480');
});

test('what is not exactly one emoji is refused, with its words', () => {
  for (const bad of ['ab', '💀💀', '️', '', '   ', 7, null, undefined, {}]) {
    assert.equal(singleEmoji(bad), null, String(bad));
  }
  assert.deepEqual(localReaction({ quadrant: 'excitedPositive' }, set), { ok: false, why: 'choose one emoji' });
  assert.deepEqual(localReaction({ emoji: 'ab', quadrant: 'excitedPositive' }, set), { ok: false, why: 'choose one emoji' });
  assert.deepEqual(localReaction({ emoji: '️', quadrant: 'excitedPositive' }, set), { ok: false, why: 'choose one emoji' });
  assert.deepEqual(localReaction('💀', set), { ok: false, why: 'choose one emoji' });
  assert.deepEqual(localReaction({ emoji: 7, quadrant: 'excitedPositive' }, set), { ok: false, why: 'choose one emoji' });
  assert.deepEqual(localReaction({ emoji: '💀💀', quadrant: 'excitedPositive' }, set), { ok: false, why: 'that is more than one emoji' });
});

test('a base that the instance already has is refused, however it is toned or presented', () => {
  assert.equal(emojiBase('❤'), emojiBase('❤️'));
  assert.equal(emojiBase('👍🏽'), '👍');
  assert.deepEqual(localReaction({ emoji: '👍🏽', quadrant: 'calmPositive' }, set), { ok: false, why: 'this forum already has that reaction' });
  assert.deepEqual(localReaction({ emoji: '❤️', quadrant: 'calmPositive' }, [{ emoji: '❤' }]), { ok: false, why: 'this forum already has that reaction' });
});

test('the quadrant must be one of the four, and a good configuration is returned checked', () => {
  assert.deepEqual(localReaction({ emoji: '💀' }, set), { ok: false, why: 'choose the quadrant it scores in' });
  assert.deepEqual(localReaction({ emoji: '💀', quadrant: 'nope' }, set), { ok: false, why: 'choose the quadrant it scores in' });
  assert.deepEqual(localReaction({ emoji: ' 💀 ', quadrant: 'boredNegative' }, set), { ok: true, value: { emoji: '💀', quadrant: 'boredNegative' } });
});

test('only a local key turns back into an emoji', () => {
  for (const k of ['like', 'x-', 'x-zz', 'x-1f480-', 'X-1f480', 'x-110000', 'x-d83d-de00', 'x-0023-fe0f-20e3', '']) assert.equal(emojiOfKey(k), null, k);
});

test('a codeword is folded and bounded', () => {
  assert.equal(codeword(' :Example: '), ':example:');
  for (const bad of [':a:', ':fifteen_chars_x:', ':ex ample:', 'example', ':exa-mple:', 42]) assert.equal(codeword(bad), null, String(bad));
});

test('the codeword hash is pinned', () => {
  assert.equal(codewordHash(':example:'), '9ffda9e65b87f14b');
  assert.equal(codewordHash(':other_1:'), '4f101da9b1e6714b');
});

test('a codeword has one key, and only a folded codeword decodes', () => {
  assert.equal(localKey(':example:'), 'x-3a-65-78-61-6d-70-6c-65-3a');
  assert.equal(emojiOfKey('x-3a-65-78-61-6d-70-6c-65-3a'), ':example:');
  assert.equal(emojiOfKey(localKey(':Example:')), null);
  assert.equal(emojiOfKey(localKey('example')), null);
});

const pool: SecretEmoji[] = [{ hash: codewordHash(':example:'), name: 'a grinning face', quadrant: 'calmPositive' }];

test('a codeword in the pool takes the pool quadrant; any other is refused as before', () => {
  const want = { ok: true, value: { emoji: ':example:', quadrant: 'calmPositive' } };
  assert.deepEqual(localReaction({ emoji: ':example:', quadrant: 'boredNegative' }, set, { secret: pool }), want);
  assert.deepEqual(localReaction({ emoji: ':example:' }, set, { secret: pool }), want);
  assert.deepEqual(localReaction({ emoji: ':other_1:', quadrant: 'boredNegative' }, set, { secret: pool }), { ok: false, why: 'choose one emoji' });
  assert.deepEqual(localReaction({ emoji: ':example:', quadrant: 'boredNegative' }, set), { ok: false, why: 'choose one emoji' });
});

test('a mapped emoji with one quadrant scores there, by its base, whatever is sent, and returns as typed', () => {
  const quadrants = { '😂': ['excitedPositive'], '👍': ['calmPositive'] } as const;
  assert.deepEqual(localReaction({ emoji: '😂', quadrant: 'boredNegative' }, [], { quadrants }), { ok: true, value: { emoji: '😂', quadrant: 'excitedPositive' } });
  assert.deepEqual(localReaction({ emoji: '😂' }, [], { quadrants }), { ok: true, value: { emoji: '😂', quadrant: 'excitedPositive' } });
  assert.deepEqual(localReaction({ emoji: '👍🏽' }, [], { quadrants }), { ok: true, value: { emoji: '👍🏽', quadrant: 'calmPositive' } });
  assert.deepEqual(localReaction({ emoji: '🦆' }, [], { quadrants }), { ok: false, why: 'choose the quadrant it scores in' });
});

test('a mapped emoji with several quadrants scores in the one sent when it is on the list, and is refused otherwise', () => {
  const quadrants = { '😎': ['excitedPositive', 'calmPositive'] } as const;
  assert.deepEqual(localReaction({ emoji: '😎', quadrant: 'calmPositive' }, [], { quadrants }), { ok: true, value: { emoji: '😎', quadrant: 'calmPositive' } });
  assert.deepEqual(localReaction({ emoji: '😎', quadrant: 'excitedPositive' }, [], { quadrants }), { ok: true, value: { emoji: '😎', quadrant: 'excitedPositive' } });
  assert.deepEqual(localReaction({ emoji: '😎', quadrant: 'boredNegative' }, [], { quadrants }), { ok: false, why: 'choose the quadrant it scores in' });
  assert.deepEqual(localReaction({ emoji: '😎', quadrant: 'nope' }, [], { quadrants }), { ok: false, why: 'choose the quadrant it scores in' });
  assert.deepEqual(localReaction({ emoji: '😎' }, [], { quadrants }), { ok: false, why: 'choose the quadrant it scores in' });
});

test('quadrantsFor gives the list by base, the pool\'s one quadrant for a codeword, and null for anything free', () => {
  const quadrants = { '👍': ['calmPositive'], '😎': ['excitedPositive', 'calmPositive'] } as const;
  const secret = [{ hash: codewordHash(':example:'), name: 'a grinning face', quadrant: 'boredNegative' as const }];
  assert.deepEqual(quadrantsFor('😎', { quadrants }), ['excitedPositive', 'calmPositive']);
  assert.deepEqual(quadrantsFor(' 👍🏽 ', { quadrants }), ['calmPositive']);
  assert.deepEqual(quadrantsFor(':Example:', { secret, quadrants }), ['boredNegative']);
  assert.equal(quadrantsFor(':other_1:', { secret, quadrants }), null);
  assert.equal(quadrantsFor('🦆', { quadrants }), null);
  assert.equal(quadrantsFor('😎😎', { quadrants }), null);
  assert.equal(quadrantsFor(7, { quadrants }), null);
  assert.equal(quadrantsFor('😎'), null);
});

test('a padded, mixed-case codeword comes back folded, and the map never lets a forum reaction back in', () => {
  const secret = [{ hash: codewordHash(':example:'), name: 'a grinning face', quadrant: 'calmPositive' as const }];
  assert.deepEqual(localReaction({ emoji: ' :Example: ' }, [], { secret }), { ok: true, value: { emoji: ':example:', quadrant: 'calmPositive' } });
  assert.deepEqual(localReaction({ emoji: '😂' }, [{ emoji: '😂' }], { quadrants: { '😂': ['excitedPositive'] } }), { ok: false, why: 'this forum already has that reaction' });
});
