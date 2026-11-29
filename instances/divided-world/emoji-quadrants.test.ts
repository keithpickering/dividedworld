/**
 * The quadrant map for plain emoji (docs/plans/2026-11-29-secret-emoji-design.md, section 5): every key is a base,
 * none is one of the instance's own reactions, every value is a real quadrant, and the emoji people use both ways are absent.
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
    assert.equal(emojiQuadrants[emojiBase(typed)], q, typed);
  }
});

test('every value is a quadrant', () => {
  for (const k of keys) assert.ok(QUADRANTS.includes(emojiQuadrants[k]!), `${k} maps to ${emojiQuadrants[k]}`);
});

test('😎 is not a negative quadrant', () => {
  assert.notEqual(emojiQuadrants['😎'], 'excitedNegative');
  assert.notEqual(emojiQuadrants['😎'], 'boredNegative');
});

test('emoji people use both ways are left out', () => {
  for (const e of ['🤔', '😐', '😑', '😶', '🙃', '😏', '🫠', '💀', '👀', '🤷', '😉', '😜', '😇', '🖕', '😢', '💔', '😟', '🤗', '🤒', '😅', '😭']) assert.equal(emojiQuadrants[emojiBase(e)], undefined, `${e} is mapped`);
});

test('every quadrant is used', () => {
  for (const q of QUADRANTS) assert.ok(keys.some((k) => emojiQuadrants[k] === q), `${q} is empty`);
});
