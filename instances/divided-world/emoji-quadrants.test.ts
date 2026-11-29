/**
 * The quadrant map for plain emoji (docs/plans/2026-11-29-secret-emoji-design.md, section 5): every key is a base,
 * none is one of the instance's own reactions, every value is a list of quadrants (in picker order, no repeats, never all four), and the emoji people use every way are absent.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { QUADRANTS } from '../../engine/rules/types.ts';
import { emojiBase, singleEmoji } from '../../engine/rules/emoji.ts';
import { reactions } from './reactions.ts';
import { emojiQuadrants } from './emoji-quadrants.ts';

const keys = Object.keys(emojiQuadrants);

test('every key is one emoji and already its own base', () => {
  assert.ok(keys.length > 0);
  for (const k of keys) {
    // A base that drops U+FE0F (`❤`) is no RGI emoji until the selector is back, so the check is on the key as a player types it.
    assert.ok(singleEmoji(k) !== null || singleEmoji(k + '\u{FE0F}') !== null, `${k} (${[...k].map((c) => c.codePointAt(0)!.toString(16))}) is not one emoji`);
    assert.equal(emojiBase(k), k, `${k} is not its own base`);
  }
});

test('no key is the base of one of the instance reactions', () => {
  const own = new Set(reactions.map((r) => emojiBase(r.emoji)));
  for (const k of keys) assert.ok(!own.has(k), `${k} is a reaction of the instance`);
  for (const r of reactions) assert.equal(emojiQuadrants[emojiBase(r.emoji)], undefined, `${r.emoji} is mapped`);
});

test('an emoji is found however it is typed: with its selector or a skin tone', () => {
  for (const [typed, q] of [['✌️', 'excitedPositive'], ['✌🏽', 'excitedPositive'], ['🤘🏿', 'excitedPositive'], ['☺️', 'calmPositive'], ['🤝🏽', 'calmPositive'], ['☹️', 'boredNegative']] as const) {
    assert.deepEqual(emojiQuadrants[emojiBase(typed)], [q], typed);
  }
  assert.deepEqual(emojiQuadrants[emojiBase('👌🏽')], ['excitedPositive', 'calmPositive']);
});

test('every value is a non-empty list of quadrants in the picker\'s order, with no repeats, and never all four', () => {
  for (const k of keys) {
    const list = emojiQuadrants[k]!;
    assert.ok(Array.isArray(list) && list.length > 0, `${k} has no quadrant`);
    for (const q of list) assert.ok(QUADRANTS.includes(q), `${k} maps to ${q}`);
    assert.deepEqual(list, QUADRANTS.filter((q) => list.includes(q)), `${k} is not in QUADRANTS order, or repeats a quadrant`);
    assert.ok(list.length < QUADRANTS.length, `${k} allows every quadrant, so it should be left out`);
  }
});

test('😎 may be Hype or Calm, and neither negative quadrant', () => {
  assert.deepEqual(emojiQuadrants['😎'], ['excitedPositive', 'calmPositive']);
  assert.ok(!emojiQuadrants['😎']!.includes('excitedNegative'));
  assert.ok(!emojiQuadrants['😎']!.includes('boredNegative'));
});

test('emoji people use every way are left out', () => {
  for (const e of ['🤔', '😐', '😑', '😶', '🙃', '😏', '🫠', '💀', '👀', '🤷', '🙂', '😳', '🥺', '🤡', '😈', '🖤']) assert.equal(emojiQuadrants[emojiBase(e)], undefined, `${e} is mapped`);
});

test('emoji that read two ways list the two', () => {
  assert.deepEqual(emojiQuadrants['😢'], ['calmPositive', 'boredNegative']);
  assert.deepEqual(emojiQuadrants['😱'], ['excitedPositive', 'excitedNegative']);
  assert.deepEqual(emojiQuadrants['😭'], ['excitedPositive', 'boredNegative']);
  assert.deepEqual(emojiQuadrants['😬'], ['excitedNegative', 'boredNegative']);
});

test('every quadrant is used', () => {
  for (const q of QUADRANTS) assert.ok(keys.some((k) => emojiQuadrants[k]!.includes(q)), `${q} is empty`);
});
