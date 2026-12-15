import { test, expect } from 'vitest';
import { SIZES } from './sizes.ts';

test('SIZES: reads the table', () => {
  expect(SIZES.length).toBe(2);
});
