/**
 * Acceptance tests for Task 2 of You Were Saying? in pieces (docs/plans/2026-12-24-old-voice-pieces-plan.md): the two settings, as `instanceProblems`
 * judges them and `writePiecesOf` reads them. The settings are built through casts, so the file type-checks whether or not the types hold them yet, and both are written out here,
 * so no case rests on what the test instance itself holds.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { instanceProblems, writePiecesOf } from './instance.ts';
import { testInstance } from './test-instance.ts';

type Inst = typeof testInstance;
const KEYS = ['cardWritePieceTokens', 'cardWriteQuietSeconds'] as const;
type Key = (typeof KEYS)[number];
const RANGE: Record<Key, readonly [number, number, number]> = { cardWritePieceTokens: [16, 75, 256], cardWriteQuietSeconds: [60, 300, 3600] };

const holding = (over: Record<string, unknown>): Inst => ({ ...testInstance, settings: { ...testInstance.settings, cardWritePieceTokens: 75, cardWriteQuietSeconds: 300, ...over } as unknown as Inst['settings'] });
const without = (...keys: readonly Key[]): Inst => {
  const settings = { ...holding({}).settings } as unknown as Record<string, unknown>;
  for (const key of keys) delete settings[key];
  return { ...testInstance, settings: settings as unknown as Inst['settings'] };
};
const naming = (i: Inst, key: Key): string[] => instanceProblems(i).filter((p) => p.includes(key));

for (const key of KEYS) {
  const [least, middle, most] = RANGE[key];
  test(`${key} is a whole number from ${least} to ${most}, and a problem names it for anything else`, () => {
    for (const v of [least, middle, most]) assert.deepEqual(instanceProblems(holding({ [key]: v })), [], `${key} of ${v} is no problem`);
    assert.deepEqual(instanceProblems(without(key)), [], `${key} left out, with the other there, is no problem`);
    for (const v of [least - 1, most + 1, 0, -middle, middle + 0.5, String(middle), null, true, [middle], Number.NaN]) {
      assert.notDeepEqual(naming(holding({ [key]: v }), key), [], `${key} of ${JSON.stringify(v)} is a problem that names it`);
    }
  });
}

test('both settings may be left out [holds]', () => {
  assert.deepEqual(instanceProblems(without(...KEYS)), []);
});

test('writePiecesOf answers the settings, and 75 and 300 where they are absent', () => {
  assert.deepEqual(writePiecesOf(holding({ cardWritePieceTokens: 40, cardWriteQuietSeconds: 120 }).settings), { tokens: 40, quietSeconds: 120 });
  assert.deepEqual(writePiecesOf(without(...KEYS).settings), { tokens: 75, quietSeconds: 300 });
  const tokensAlone = { ...without(...KEYS).settings, cardWritePieceTokens: 40 };
  assert.deepEqual(writePiecesOf(tokensAlone), { tokens: 40, quietSeconds: 300 });
  const quietAlone = { ...without(...KEYS).settings, cardWriteQuietSeconds: 120 };
  assert.deepEqual(writePiecesOf(quietAlone), { tokens: 75, quietSeconds: 120 });
});
