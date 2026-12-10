import { test, expect } from 'vitest';
import { isAdult } from './age.ts';

test('isAdult: far from the boundary', () => {
  expect(isAdult(30)).toBe(true);
  expect(isAdult(5)).toBe(false);
});
