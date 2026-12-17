/** Toll's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import { toll } from '../../../cards/toll.ts';
import type { Settings } from '../../../../../engine/rules/types.ts';
import tollCanvas from './art.webp?url';
import tollMark from './mark.svg?url';
import tollArt from './art.json';
import { spanWords, tollShare } from '../words.ts';

export const ui: CardUi = {
  key: 'toll',
  art: { color: '#d24a2c', ink: '#0d0301', canvas: tollCanvas, mark: tollMark, credit: tollArt.credit, tagline: 'Get paid when a Move lands here.' },
  summary: `Used on one of its player's own posts. For ${spanWords(toll.lasts!)}, every reaction to a Move another player casts there pays the card's player too.`,
  status: 'Charging a toll on Moves',
  /* The effect, in the owner's words: what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: () => `Each vote on a Move another player plays on your post earns you ${tollShare()}, and costs that player nothing.`,
  describe: (settings: Settings) =>
    `A Pepperoni card, ${toll.rarity}, used on one of your own posts. For ${spanWords(toll.lasts!)}, each vote on a Move another player casts on that post pays you ${tollShare()}, on top of everything its caster earns: the caster loses nothing. A Move cast by one of your own characters pays you nothing. It costs nothing more to use.`,
  logPlay: () => `Until it ends, each vote on a Move another player casts on that post pays you ${tollShare()}.`,
};
