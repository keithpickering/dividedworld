import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { WriteFrameInput } from '../../../../engine/rules/cards.ts';
import { testInstance } from '../../../../engine/rules/test-instance.ts';
import { youWereSayingFrame } from './frame.ts';

/* A token is a character here. */
const input: WriteFrameInput = {
  post: { name: 'Ana', text: 'i think' }, before: [], title: 'Level pack', tails: [], settings: testInstance.settings, budget: 10_000, count: (t) => t.length, sofar: '', onward: true,
};

test('onward: words so far that stop inside a word, or on a space, end the prompt as they are', () => {
  assert.ok(youWereSayingFrame({ ...input, sofar: ' the devel' }).prompt.endsWith('\ni think the devel'));
  assert.ok(youWereSayingFrame({ ...input, sofar: ' the ' }).prompt.endsWith('\ni think the '));
});
