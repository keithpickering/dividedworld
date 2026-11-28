/** AdFlock Minus's rules in plain words: true to the card's numbers, American English, and the player-copy test (specs/player-copy.md): what a player plans around, how it ends, no numbers a settlement owns. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaults as settings } from '../../settings.ts';
import { describeWords } from './words.ts';

test('the description says what it does to a post, how it ends, and that the close buttons cannot all be trusted', () => {
  const words = describeWords(settings);
  assert.match(words, /^A Salty card, rare\./u);
  assert.match(words, /pop-up ads/u);
  assert.match(words, /title bar/u);
  assert.match(words, /next time the page loads/u);
  assert.match(words, /not every close button/u);
  assert.match(words, /One fits on a post/u);
});

test('it names no number the settings own, and no British spelling', () => {
  const words = describeWords(settings);
  assert.doesNotMatch(words, /\d/u);
  assert.doesNotMatch(words, /colour|grey|favour|behaviour/u);
});
