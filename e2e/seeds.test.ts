// @vitest-environment node
/** e2e/seeds.ts: how a test's seed list is put in a page's address. */
import { describe, expect, test } from 'vitest';
import { seedList, withSeeds } from './seeds.ts';

describe('seedList', () => {
  test('repeats the whole list, in order, until it holds at least 32 values', () => {
    const one = seedList([7]).split(',').map(Number);
    expect(one).toHaveLength(32);
    expect(new Set(one)).toEqual(new Set([7]));
    const three = seedList([1, 2, 3]).split(',').map(Number);
    expect(three).toHaveLength(33);
    expect(three.slice(0, 6)).toEqual([1, 2, 3, 1, 2, 3]);
  });
  test('an empty list is refused', () => {
    expect(() => seedList([])).toThrow(/at least one seed/);
  });
});

describe('withSeeds', () => {
  test('adds the parameter with ? or &, as the path needs', () => {
    expect(withSeeds('/x', [5])).toBe(`/x?seeds=${seedList([5])}`);
    expect(withSeeds('/x?story=a', [5])).toBe(`/x?story=a&seeds=${seedList([5])}`);
  });
});
