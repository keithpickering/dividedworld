import { test, expect } from 'vitest';
import { twice } from './other.ts';

test('twice doubles', () => {
  expect(twice(3)).toBe(6);
});
