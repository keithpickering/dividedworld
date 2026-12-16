/**
 * Divided World's reaction set, exactly as docs/plans/2026-12-15-reaction-grid-design.md settled it: the keys, the
 * emoji by code point (so an editor cannot swap in a look-alike), the quadrants, and the reading order within each.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { QUADRANTS } from '../../engine/rules/types.ts';
import { offeredReactions } from '../../engine/rules/instance.ts';
import { reactions } from './reactions.ts';

const SET = [
  ['laughing', '\u{1F602}', 'excitedPositive', false],
  ['fire', '\u{1F525}', 'excitedPositive', false],
  ['hundred-points', '\u{1F4AF}', 'excitedPositive', false],
  ['heart', '\u{2764}\u{FE0F}', 'excitedPositive', false],
  ['cursing', '\u{1F92C}', 'excitedNegative', false],
  ['tomato', '\u{1F345}', 'excitedNegative', false],
  ['vomiting', '\u{1F92E}', 'excitedNegative', false],
  ['red-flag', '\u{1F6A9}', 'excitedNegative', false],
  ['thumbs-up', '\u{1F44D}', 'calmPositive', false],
  ['folded-hands', '\u{1F64F}', 'calmPositive', false],
  ['light-bulb', '\u{1F4A1}', 'calmPositive', false],
  ['salute', '\u{1FAE1}', 'calmPositive', false],
  ['facepalm', '\u{1F926}', 'boredNegative', false],
  ['thumbs-down', '\u{1F44E}', 'boredNegative', false],
  ['yawn', '\u{1F971}', 'boredNegative', false],
  ['eye-roll', '\u{1F644}', 'boredNegative', false],
  ['crickets', '\u{1F997}', 'boredNegative', true],
];

test('the set is the design\'s seventeen, by key, code point, quadrant and retirement, in reading order', () => {
  assert.deepEqual(reactions.map((r) => [r.key, r.emoji, r.quadrant, r.retired === true]), SET);
});

test('each quadrant offers four', () => {
  const offered = offeredReactions({ reactions });
  for (const q of QUADRANTS) assert.equal(offered.filter((r) => r.quadrant === q).length, 4, q);
});

test('no emoji repeats', () => {
  assert.equal(new Set(reactions.map((r) => r.emoji)).size, reactions.length);
});
