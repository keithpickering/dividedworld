/** Whoops!'s entry words that come from the settings or that the Info table shows: the surcharge, with its ceiling, and how long it lasts. */
import { describe, expect, test } from 'vitest';
import { ui } from './ui.ts';
import { defaults as settings } from '../../../settings.ts';

describe('Whoops! entry words', () => {
  test('the extra says the surcharge and its ceiling from the settings', () => {
    expect((ui.extra as (s: typeof settings) => string)(settings)).toBe('On a long post: +0.25 per 1000 characters, 1.00 at most');
  });
  test('it lasts until the author washes it', () => {
    expect(ui.lasts?.(settings)).toBe('Until the author washes it');
  });
});
