/** Autocorrect's summary says its hold from the settings, and says nothing of one where the settings hold nothing back. */
import { describe, expect, test } from 'vitest';
import { ui } from './ui.ts';
import { defaults as settings } from '../../../settings.ts';

const summaryWith = (hold: number | undefined) => {
  const { 'autocorrect.holdHours': _held, ...rest } = settings.economy;
  return (ui.summary as (s: typeof settings) => string)({ ...settings, economy: hold === undefined ? rest : { ...rest, 'autocorrect.holdHours': hold } });
};

describe('Autocorrect summary', () => {
  test('names the hold in hours', () => {
    expect(summaryWith(24)).toBe('Tapes new words over a phrase all through a post. Anyone can peek under; after 24 hours the author can peel it.');
  });
  test('says no wait where the hold is 0 or absent', () => {
    const none = 'Tapes new words over a phrase all through a post. Anyone can peek under; the author can peel it.';
    expect(summaryWith(0)).toBe(none);
    expect(summaryWith(undefined)).toBe(none);
  });
});

describe('Autocorrect extra and lasts', () => {
  test('say the surcharge from the settings, its ceiling included, and how long it lasts', () => {
    expect((ui.extra as (s: typeof settings) => string)(settings)).toBe('+0.25 per 100 characters it covers, 1.00 at most');
    expect(ui.lasts?.(settings)).toBe('Until the author peels it');
  });
});
