/**
 * Present For You (Pepperoni, uncommon, a Move on a post, one box to a post): the caster leaves a wrapped box on a post with a second Move from their hand inside it, and only the
 * post's author can open it (docs/plans/2026-11-27-season-two-cards-design.md, sections 1.4 and 6). Opening lands the gift on the post as the giver's own play, tried then through every
 * landing check a cast would meet; a gift that cannot land goes back to the giver's hand, and so does a gift in a box an admin ends.
 *
 * A box holds one of three things (docs/plans/2026-11-28-gear-in-the-giftbox-design.md): a Move to spring (landed on the post when the box is opened, as above), a card to give (into the opener's
 * hand, any card but one out of print, a present included), or a piece of gear to give (into the opener's wardrobe). A given card or gear lands nowhere, so it meets no landing check, and costs
 * the giver nothing but the box; if an admin ends the box first it goes back to the giver. Once a box is opened, its open Act names what was inside, for every reader.
 *
 * Its rules are its place and what it carries. The box is configured with its wrapping alone (`present-wrapping.ts`): a paper and a ribbon the giver picks, which say nothing of what is
 * inside and change no price. The gift is the wrapper's second argument (`CardRules.wraps`), kept in a table the giver alone reads, so
 * nothing the box's Act, its payload or its price says hints at what is inside. The box costs nothing more to play than the 1.50 it sold for. What the gift costs to play on the post
 * (a long post's surcharge, a writing card's words) is charged at the wrap beside it, from the gift's own rules, and never given back for a box left unopened or ended (#1274).
 *
 * No Mod Bot gives one: a box takes a second card choice no persona's fixed list covers, so it has no `staffConfigs` and `staffOffers` is false.
 */
import { landsOn, ok, type CardRules, type Verdict } from '../../../engine/rules/cards.ts';
import type { Hundredths } from '../../../engine/rules/types.ts';
import { DEFAULT_WRAP, PAPERS, RIBBONS, type Wrapping } from './present-wrapping.ts';
import { who } from './seen-words.ts';

/** An absent paper or ribbon takes the default; a present one must be a key its list holds, and anything else in the object is dropped. */
const wrapping = (config: unknown): Verdict<Wrapping> => {
  const given = typeof config === 'object' && config !== null ? (config as Record<string, unknown>) : {};
  const pick = (name: 'paper' | 'ribbon', list: typeof PAPERS, what: string): Verdict<string> => {
    const value = given[name];
    if (value === undefined) return ok(DEFAULT_WRAP[name]);
    const key = String(value);
    return list.some((w) => w.key === key) ? ok(key) : { ok: false, why: `no ${what} "${key}" in the wrapping` };
  };
  const paper = pick('paper', PAPERS, 'paper');
  if (!paper.ok) return paper;
  const ribbon = pick('ribbon', RIBBONS, 'ribbon');
  if (!ribbon.ok) return ribbon;
  return ok({ paper: paper.value, ribbon: ribbon.value });
};

export const presentForYou: CardRules<Wrapping> = {
  key: 'present-for-you',
  /** Its box is drawn on the post, so each play counts toward the post's limit of drawn effects (`postEffects`) while it waits. */
  drawsEffect: {},
  name: 'Present For You',
  alignment: 'pepperoni',
  rarity: 'uncommon',
  stack: 1,
  reaches: ['post'],
  wraps: true,
  /** What a reader of the board sees of one play: that a present was left, never the card inside it. */
  seen: (p) => `${who(p)} left a present on this post, ${p.ago}: only its author can open it.`,
  playPrice: () => 0,
  canApply: (target, effects, _config, now) => landsOn(presentForYou, target, effects, now),
  validateConfig: wrapping,
};

/** What the Vending Machine sells it for, in hundredths of an orb. */
export const price: Hundredths = 150;
