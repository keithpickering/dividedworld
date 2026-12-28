/**
 * Acceptance tests for Task 3 of the old voice in pieces: the frame that lets the voice go straight on from its own words
 * (docs/plans/2026-12-24-old-voice-pieces-plan.md). Written from the Spec before the code; laid in unchanged by the build.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { WriteFrameInput } from '../../../../engine/rules/cards.ts';
import { testInstance } from '../../../../engine/rules/test-instance.ts';
import { youWereSayingFrame } from './frame.ts';

/* A token is a character here, so a budget is a length. */
const input = (over: Partial<WriteFrameInput> = {}): WriteFrameInput => ({
  post: { name: 'Ana', text: 'the second castle drags on and i think' },
  before: [{ name: 'Bo', text: 'The new level pack is out.' }],
  title: 'Level pack', tails: [' it was a trap.'], settings: testInstance.settings, budget: 10_000, count: (t) => t.length, sofar: '', ...over,
});
const prompt = (over: Partial<WriteFrameInput>): string => youWereSayingFrame(input(over)).prompt;

test('onward: the prompt ends where the words so far end, with nothing after them', () => {
  const p = prompt({ sofar: ' the reason is that the devel', onward: true });
  assert.ok(p.endsWith('and i think it was a trap. the reason is that the devel'), JSON.stringify(p.slice(-80)));
});

test('onward: line breaks in the words so far are spaces', () => {
  const p = prompt({ sofar: ' first line\nsecond line\n\nthird par', onward: true });
  assert.ok(p.endsWith(' first line second line third par'), JSON.stringify(p.slice(-80)));
});

test('[holds] with onward false or absent, words so far are followed by a paragraph break', () => {
  for (const over of [{}, { onward: false }]) {
    const p = prompt({ sofar: ' the reason is this.', ...over });
    assert.ok(p.endsWith(' the reason is this.\n\n'), JSON.stringify(p.slice(-80)));
  }
});

test('[holds] with no words so far, onward changes nothing', () => {
  const without = youWereSayingFrame(input());
  assert.deepEqual(youWereSayingFrame(input({ onward: true })), without);
  assert.deepEqual(youWereSayingFrame(input({ onward: false })), without);
});

test('onward, over budget: the prompt fits and still ends with the end of the words so far', () => {
  const sofar = Array.from({ length: 200 }, (_, i) => ` word${i}`).join('');
  const budget = prompt({}).length + 60;
  const p = prompt({ sofar, onward: true, budget });
  assert.ok(p.length <= budget, `${p.length} characters in a budget of ${budget}`);
  assert.ok(p.endsWith(' word197 word198 word199'), JSON.stringify(p.slice(-80)));
});
