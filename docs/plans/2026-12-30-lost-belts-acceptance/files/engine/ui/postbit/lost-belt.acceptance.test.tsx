/**
 * A lost belt looks lost (docs/plans/2026-12-30-lost-belts-plan.md, Task 2, spec 7 and 8: `postbitTrophies`).
 */
import { describe, expect, test } from 'vitest';
import type { ShownTrophy } from '../data/api.ts';
import { postbitTrophies } from './Trophy.tsx';

const trophy = (award: string, over: Partial<ShownTrophy> = {}): ShownTrophy => ({ award, trophy: award, name: award, art: null, belt: false, held: false, sprite: null, ...over });
const three = [trophy('one'), trophy('two'), trophy('three')];
const ids = (list: readonly ShownTrophy[]) => list.map((t) => t.award);

describe('the trophies of a postbit', () => {
  test('a belt not held is left out and uses no place', () => {
    expect(ids(postbitTrophies([trophy('lost', { belt: true, held: false }), ...three], 3))).toEqual(['one', 'two', 'three']);
  });

  test('[holds] a held belt is kept beside three trophies and uses no place', () => {
    expect(ids(postbitTrophies([trophy('held', { belt: true, held: true }), ...three], 3))).toEqual(['held', 'one', 'two', 'three']);
  });
});
