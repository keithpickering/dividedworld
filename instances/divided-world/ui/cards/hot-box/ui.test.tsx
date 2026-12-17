/** Hot Box's entry words that the Info table shows: how long it lasts. */
import { describe, expect, test } from 'vitest';
import { ui } from './ui.ts';
import { defaults as settings } from '../../../settings.ts';

describe('Hot Box entry words', () => {
  test('it lasts until the author airs it out', () => {
    expect(ui.lasts?.(settings)).toBe('Until the author airs it out');
  });
});
