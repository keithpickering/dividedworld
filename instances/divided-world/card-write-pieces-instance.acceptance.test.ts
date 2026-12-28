/**
 * Acceptance test for Task 2 of You Were Saying? in pieces, as Divided World answers it. The fields are read loosely, so the file type-checks whether or
 * not the types hold them yet.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { instance } from './index.ts';
import { instanceProblems } from '../../engine/rules/instance.ts';

test('Divided World asks for 75 tokens a piece and gives up after 300 seconds with no new words', () => {
  const settings = instance.settings as unknown as { cardWritePieceTokens?: unknown; cardWriteQuietSeconds?: unknown };
  assert.equal(settings.cardWritePieceTokens, 75);
  assert.equal(settings.cardWriteQuietSeconds, 300);
  assert.deepEqual(instanceProblems(instance), []);
});
