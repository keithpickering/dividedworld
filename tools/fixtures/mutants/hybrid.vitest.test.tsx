import { test, expect } from 'vitest';
import { sz } from './hybrid.ts';

test('sz adds one', () => {
  expect(sz(1)).toBe(2);
});
