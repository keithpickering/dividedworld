/**
 * Acceptance: the seed sends a reaction kind's retired flag (docs/plans/2026-12-15-reaction-grid-plan.md, Task 2, "the
 * seed"). Written from the plan's Spec before the code; laid in unchanged by the build.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { instanceSeed } from './seed.ts';
import { instance } from '../../../instances/divided-world/index.ts';

test('a retired kind rides in the seed with retired: true, and an offered kind carries no retired key', () => {
  const A = { key: 'up', emoji: '⬆️', quadrant: 'excitedPositive' } as const;
  const R = { key: 'old-hat', emoji: '🎩', quadrant: 'boredNegative', retired: true } as const;
  const { reactions } = instanceSeed({ ...instance, reactions: [A, R] }, { version: 1, sections: [] });
  assert.deepEqual(reactions, [
    { key: 'up', emoji: '⬆️', quadrant: 'excitedPositive' },
    { key: 'old-hat', emoji: '🎩', quadrant: 'boredNegative', retired: true },
  ]);
  assert.equal('retired' in reactions[0]!, false);
});
