/**
 * Loser Leaves Town (Salty, legendary, a Move on a character): the character that plays it and the one it lands on are matched for one
 * settlement window, the first full one after the next settlement, and whichever settles lower is banned; a tie bans both
 * (docs/plans/2026-12-21-loser-leaves-town-design.md).
 *
 * - **The engine's** is everything the match does (`duel`): the window, the comparison, the ban off the warn bar's ladder, its appeal, and
 *   the rest after it. This file gives the two numbers.
 * - **Its `lasts`** is only the bound a character effect needs (`reachLasts.character` is a week); its true end is its window's, which
 *   the server writes.
 * - **One match at a time, and no match with itself,** are the server's to say, in words that name the other character and the time.
 */
import { landsOn, ok, type CardRules } from '../../../engine/rules/cards.ts';
import type { Hundredths } from '../../../engine/rules/types.ts';

export const loserLeavesTown: CardRules = {
  key: 'loser-leaves-town',
  name: 'Loser Leaves Town',
  alignment: 'salty',
  rarity: 'legendary',
  reaches: ['character'],
  duel: { banDays: 3, restDays: 7 },
  lasts: { unit: 'day', count: 2 },
  playPrice: () => 0,
  canApply: (target, effects, _config, now) => landsOn(loserLeavesTown, target, effects, now),
  validateConfig: () => ok({}),
};

/** What the Vending Machine sells it for, in hundredths of an orb. */
export const price: Hundredths = 500;
