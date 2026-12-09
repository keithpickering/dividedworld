import { test, expect } from 'vitest';
import { isAdult } from './age.ts';

test('isAdult: the boundary is 18, inclusive', () => {
  expect(isAdult(17)).toBe(false);
  expect(isAdult(18)).toBe(true);
  expect(isAdult(30)).toBe(true);
});
