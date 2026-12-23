/**
 * Acceptance (docs/plans/2026-12-21-loser-leaves-town-plan.md, Task 12): Loser Leaves Town's words as Divided World's screens read them, and Ultra
 * Happy Heart's effect, which no longer claims that every ban counts toward the next.
 */
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { CardRules } from '../../../engine/rules/cards.ts';
import { instance } from '../index.ts';
import { cardsUi } from './cards.ts';

const KEY = 'loser-leaves-town';
type CardUi = (typeof cardsUi)[number];
const uiOf = (key: string): CardUi => {
  const found = cardsUi.find((c) => c.key === key);
  expect(found, `${key} is in cardsUi`).toBeDefined();
  return found!;
};
const effectWords = (banDays: number, restDays: number) =>
  `Matches your character with another, from the next settlement to the one after. Whichever earns less Aura in that window is banned for ${banDays} days, and a tie bans both. The ban doesn't touch the warn bar or make a later ban longer, and it can be appealed. After a match, a character can't be in another for ${restDays} days.`;
/* `utcWhen` of the two times below, written as the log writes a time. */
const STARTS = '2026-11-01T10:00:00.000Z';
const ENDS = '2026-11-02T10:00:00.000Z';
const logWords = (days: number) =>
  `From the settlement of Nov 1 · 10:00 UTC to the settlement of Nov 2 · 10:00 UTC, the two characters are matched. Whichever earns less Aura in that window is banned for ${days} days; a tie bans both.`;

/** The card's duel, retuned for one test and put back: the words are read from the rules, never restated. */
function retuned(duel: { banDays: number; restDays: number }, run: () => void): void {
  const rules = instance.cards.find((c) => c.key === KEY) as CardRules & { duel: unknown };
  const was = rules.duel;
  Object.assign(rules, { duel });
  try {
    run();
  } finally {
    Object.assign(rules, { duel: was });
  }
}

afterEach(() => {
  vi.useRealTimers();
});

describe('Loser Leaves Town\'s entry in the card list', () => {
  test('is drawn in Salty\'s colors, with its tagline and no form', () => {
    const ui = uiOf(KEY);
    expect(ui.art.color).toBe('#ff3d7f');
    expect(ui.art.ink).toBe('#14030a');
    expect(ui.art.tagline).toBe('One of you is leaving.');
    expect(ui.ConfigForm).toBeUndefined();
  });

  test('says on its face what it does', () => {
    const { summary } = uiOf(KEY);
    expect(typeof summary === 'function' ? summary(instance.settings) : summary).toBe('Two characters face each other for one settlement window. Whichever earns less Aura is banned for 3 days.');
  });

  test('says its effect, how long it lasts and how many a character takes', () => {
    const ui = uiOf(KEY);
    expect(ui.effect(instance.settings)).toBe(effectWords(3, 7));
    expect(ui.lasts?.(instance.settings)).toBe('One settlement window');
    expect(ui.max).toBe('1 at a time per character');
  });

  test('reads the numbers of its effect from the card\'s rules', () => {
    const ui = uiOf(KEY);
    retuned({ banDays: 5, restDays: 9 }, () => expect(ui.effect(instance.settings)).toBe(effectWords(5, 9)));
  });

  test('says it is matched next window before the play starts, and matched now from then', () => {
    const { status } = uiOf(KEY);
    expect(typeof status).toBe('function');
    const said = () => (status as unknown as (plays: readonly { starts: string; ends: string }[]) => string)([{ starts: STARTS, ends: ENDS }]);
    vi.useFakeTimers();
    vi.setSystemTime(Date.parse(STARTS) - 1000);
    expect(said()).toBe('Matched next window');
    vi.setSystemTime(Date.parse(STARTS));
    expect(said()).toBe('Matched now');
    vi.setSystemTime(Date.parse(STARTS) + 3_600_000);
    expect(said()).toBe('Matched now');
  });

  test('says it is matched next window with no play, or with no start', () => {
    const status = uiOf(KEY).status as unknown as (plays: readonly { starts?: string; ends?: string }[]) => string;
    expect(typeof status).toBe('function');
    for (const plays of [[], [{}], [{ ends: ENDS }]]) expect(status(plays), JSON.stringify(plays)).toBe('Matched next window');
  });

  test('writes no line in the log with either time missing', () => {
    const { logPlay } = uiOf(KEY);
    expect(typeof logPlay).toBe('function');
    for (const times of [{ starts: STARTS }, { ends: ENDS }, {}]) expect(logPlay!({}, times), JSON.stringify(times)).toBeUndefined();
  });

  test('writes the window in the log, with the ban\'s days from the card\'s rules', () => {
    const ui = uiOf(KEY);
    expect(ui.logPlay?.({}, { starts: STARTS, ends: ENDS })).toBe(logWords(3));
    retuned({ banDays: 5, restDays: 9 }, () => expect(ui.logPlay?.({}, { starts: STARTS, ends: ENDS })).toBe(logWords(5)));
  });
});

describe('Ultra Happy Heart', () => {
  test('says that a ban from a full warn bar still counts toward the next one', () => {
    expect(uiOf('ultra-happy-heart').effect(instance.settings)).toBe('Ends a character\'s ban at once. A ban from a full warn bar still counts toward the length of their next ban this season.');
  });
});
