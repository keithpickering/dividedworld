/**
 * Acceptance: Divided World's sixteen reactions, in reading order, with 🦗 retired (docs/plans/2026-12-15-reaction-grid-plan.md,
 * Task 5). Written from the plan's Spec before the code; laid in unchanged by the build.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reactions } from './reactions.ts';
import { offeredReactions } from '../../engine/rules/instance.ts';

const QUADS = ['excitedPositive', 'excitedNegative', 'calmPositive', 'boredNegative'];
const keysIn = (q: string) => offeredReactions({ reactions }).filter((r) => r.quadrant === q).map((r) => r.key);

const ROWS = [
  ['laughing', '😂', 'excitedPositive', false], ['fire', '🔥', 'excitedPositive', false],
  ['hundred-points', '💯', 'excitedPositive', false], ['heart', '\u2764\uFE0F', 'excitedPositive', false],
  ['cursing', '🤬', 'excitedNegative', false], ['tomato', '🍅', 'excitedNegative', false],
  ['vomiting', '🤮', 'excitedNegative', false], ['red-flag', '🚩', 'excitedNegative', false],
  ['thumbs-up', '👍', 'calmPositive', false], ['folded-hands', '🙏', 'calmPositive', false],
  ['light-bulb', '💡', 'calmPositive', false], ['salute', '🫡', 'calmPositive', false],
  ['facepalm', '🤦', 'boredNegative', false], ['thumbs-down', '👎', 'boredNegative', false],
  ['yawn', '🥱', 'boredNegative', false], ['eye-roll', '🙄', 'boredNegative', false],
  ['crickets', '🦗', 'boredNegative', true],
];

test('the list is exactly the seventeen rows, in order, with only 🦗 retired', () => {
  assert.deepEqual(reactions.map((r) => [r.key, r.emoji, r.quadrant, r.retired === true]), ROWS);
});

test('the offered list has four in each of the four quadrants [holds]', () => {
  assert.equal(offeredReactions({ reactions }).length, 16);
  for (const q of QUADS) assert.equal(keysIn(q).length, 4, q);
});

test('boredNegative reads facepalm, thumbs-down, yawn, eye-roll', () => {
  assert.deepEqual(keysIn('boredNegative'), ['facepalm', 'thumbs-down', 'yawn', 'eye-roll']);
});

test('excitedNegative reads cursing, tomato, vomiting, red-flag', () => {
  assert.deepEqual(keysIn('excitedNegative'), ['cursing', 'tomato', 'vomiting', 'red-flag']);
});

test('crickets is retired', () => {
  assert.equal(reactions.some((r) => r.key === 'crickets' && r.retired === true), true);
});
