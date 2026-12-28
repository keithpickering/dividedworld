/**
 * Acceptance tests for Task 5 of the Aura multiplier: the Strategy Guide's paragraph. Written from the Spec before the words
 * were added. The paragraph is the owner's and is compared word for word.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { instance } from '../index.ts';

const PARAGRAPH = 'The settlement also sets an Aura multiplier for each received Reaction based on the last week of board activity. A light week will make each Reaction worth more, and a crowded week will make each one worth less. This applies to Aura both gained and lost. You can always find the current multiplier in your log.';

test('the paragraph is the last of "The settlement", before "Your log"', () => {
  const guide = readFileSync(new URL('./strategy-guide.md', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const from = guide.indexOf('\n### The settlement\n');
  const to = guide.indexOf('\n### Your log\n');
  assert.ok(from >= 0 && to > from, 'the guide has "The settlement" and then "Your log"');
  const paragraphs = guide.slice(from, to).trim().split(/\n\s*\n/);
  assert.equal(paragraphs.at(-1), PARAGRAPH);
});

test('"the last week" is what Divided World averages: 7 days [holds]', () => {
  const settings = instance.settings as unknown as { auraMultiplier?: { days?: unknown } };
  assert.equal(settings.auraMultiplier?.days, 7);
});
