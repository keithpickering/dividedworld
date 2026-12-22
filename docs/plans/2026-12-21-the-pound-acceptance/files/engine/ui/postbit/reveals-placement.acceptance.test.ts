/**
 * Acceptance (docs/plans/2026-12-21-the-pound-plan.md, Task 14): an adoption clears the class a character had revealed.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { reveals } from './reveals.ts';
import type { ClassReveal } from '../data/api.ts';

const day = (n: number) => `2026-11-0${n}T12:00:00.000Z`;
const reveal = (character: string, at: string) => ({ character, class: 'heel', at }) as unknown as ClassReveal;

describe('reveals and placements', () => {
  test('a reveal before a placement leaves no entry', () => {
    const out = reveals([reveal('m', day(1))], [], [{ character: 'm', at: day(2) }]);
    assert.equal(out.has('m'), false);
  });

  test('one of several placements after the latest reveal is enough', () => {
    const out = reveals([reveal('m', day(3))], [], [{ character: 'm', at: day(1) }, { character: 'm', at: day(5) }]);
    assert.equal(out.has('m'), false);
  });

  test('a reveal after the placement has an entry, beside a character whose reveal came before its own', () => {
    const out = reveals([reveal('m', day(1)), reveal('n', day(1)), reveal('n', day(4))], [], [{ character: 'm', at: day(2) }, { character: 'n', at: day(2) }]);
    assert.deepEqual([...out], [['n', { revealed: { class: 'heel', at: day(4) } }]]);
  });

  test('[holds] a placement at the reveal\'s exact time, one of another character, and none at all change nothing', () => {
    const want = [['m', { revealed: { class: 'heel', at: day(2) } }]];
    const revealed = [reveal('m', day(2))];
    assert.deepEqual([...reveals(revealed, [], [{ character: 'm', at: day(2) }])], want);
    assert.deepEqual([...reveals(revealed, [], [{ character: 'other', at: day(3) }])], want);
    assert.deepEqual([...reveals(revealed, [], [])], want);
    assert.deepEqual([...reveals(revealed, [])], want);
  });
});
