/* A `.tsx` file though it holds no JSX: `test:engine` runs every `.test.ts` under plain node, and the other tests of the screens words run here, under Vitest. */
/** The words the cards' EFFECT entries share (docs/plans/2026-12-17-card-info-plan.md, Task 2): numbers read, never typed. */
import { describe, expect, test } from 'vitest';
import { instance } from '../../index.ts';
import { afterHours, classWords, cushionVote, hoursWords, FIRST_REACTORS, spanUnit, warnPoints } from './words.ts';

describe('spanUnit', () => {
  test('is the span without its article, a week for seven days', () => {
    expect(spanUnit({ unit: 'day', count: 7 })).toBe('week');
    expect(spanUnit({ unit: 'week', count: 1 })).toBe('week');
    expect(spanUnit({ unit: 'hour', count: 1 })).toBe('hour');
    expect(spanUnit({ unit: 'day', count: 3 })).toBe('3 days');
  });
});

describe('afterHours', () => {
  test('opens a sentence about the author with the wait, or without it where there is none', () => {
    expect(afterHours(24)).toBe('After 24 hours, the');
    expect(afterHours(1)).toBe('After 1 hour, the');
    expect(afterHours(0)).toBe('The');
    expect(afterHours(undefined)).toBe('The');
  });
});

describe('warnPoints', () => {
  test('is the lightest breach in points, singular for one', () => {
    const bands = instance.settings.warnBar.bands;
    const lightest = Math.min(...Object.values(bands));
    expect(warnPoints(instance.settings)).toBe(`${lightest} warn point${lightest === 1 ? '' : 's'}`);
    expect(warnPoints({ ...instance.settings, warnBar: { ...instance.settings.warnBar, bands: { minor: 1, moderate: 2, severe: 3 } } })).toBe('1 warn point');
    expect(warnPoints({ ...instance.settings, warnBar: { ...instance.settings.warnBar, bands: { minor: 2, moderate: 3, severe: 4 } } })).toBe('2 warn points');
  });
});

describe('FIRST_REACTORS', () => {
  test('is the standard sentence of every earn card', () => {
    expect(FIRST_REACTORS).toBe('Only counts players who first react to the post while this card is active.');
  });
});

describe('hoursWords and cushionVote', () => {
  test('say an hour count, and Whoopee Cushion\'s share as a short line', () => {
    expect(hoursWords(24)).toBe('24 hours');
    expect(hoursWords(1)).toBe('1 hour');
    expect(cushionVote()).toBe('a quarter vote');
  });
});

describe('classWords', () => {
  test('names the class a play named after its article, and nothing where it names none the instance has', () => {
    expect(classWords({ class: 'heel' })).toBe('a Heel');
    expect(classWords({ class: 'never-a-class' })).toBeUndefined();
    expect(classWords(undefined)).toBeUndefined();
  });
});
