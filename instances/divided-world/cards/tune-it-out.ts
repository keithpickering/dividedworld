/**
 * Tune It Out (Salty, uncommon): a post's row becomes an old TV tuned to static, and each reader turns two dials to find the post
 * (docs/plans/2026-11-27-season-two-cards-design.md, section 4). A reader's station is random in their browser, their dials are kept there, and the lock releases them on
 * every device, so each reader finds the post once and then has it as written. It is the same for every reader, the post's author and the caster among them, and nothing
 * here is saved on the play: the rules are a price, a landing and the screens' numbers.
 *
 * - **Its price** is the machine's and nothing more: there is no length price and no author clear.
 * - **It lands** on a post, one to a post (the card's stack of one refuses a second).
 * - **The screens' numbers** are the set's (ui/tune-it-out/tuning.ts): how far off a dial may be before the snow is thickest and the roll fastest, how close both must be to lock,
 *   what an arrow press turns a dial, how many turns its range is, how many false channels there are, how wide each is, how long a channel plays before the signal slips, and
 *   the most the picture rolls.
 * - **A Mod Bot** plays it as it plays any Move with no choice to make.
 */
import { landsOn, ok, type CardRules } from '../../../engine/rules/cards.ts';
import type { Hundredths } from '../../../engine/rules/types.ts';
import { who } from './seen-words.ts';

export const tuneItOut: CardRules<Record<string, never>> = {
  key: 'tune-it-out',
  name: 'Tune It Out',
  alignment: 'salty',
  rarity: 'uncommon',
  stack: 1,
  /** Its effect is drawn on the post, so the play counts toward the post's limit of drawn effects (`postEffects`). */
  drawsEffect: {},
  seen: (p) => `${who(p)} tuned this post to static, ${p.ago}. A reader turns two dials to find it, and it stays tuned for them.`,
  screenReads: [
    { key: 'tuneItOut.snowWidth', min: 0.03, max: 0.5 },
    { key: 'tuneItOut.rollWidth', min: 0.03, max: 0.5 },
    { key: 'tuneItOut.tolerance', min: 0.005, max: 0.1 },
    { key: 'tuneItOut.step', min: 0.002, max: 0.03 },
    { key: 'tuneItOut.turns', min: 0.5, max: 4 },
    { key: 'tuneItOut.channels', whole: true, min: 0, max: 6 },
    { key: 'tuneItOut.channelWidth', min: 0.02, max: 0.2 },
    { key: 'tuneItOut.segmentMs', min: 3000, max: 20000 },
    { key: 'tuneItOut.mostRoll', min: 0.2, max: 6 },
  ],
  /** Nothing more than the card: no length price, and no author clear. */
  playPrice: () => 0,
  canApply: (target, effects, _config, now) => landsOn(tuneItOut, target, effects, now),
  validateConfig: () => ok({}),
};

/** What the Vending Machine sells it for, in hundredths of an orb. */
export const price: Hundredths = 150;
