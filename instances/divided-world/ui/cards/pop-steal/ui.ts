/** Pop Steal's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import { alignmentTag } from '../../../../../engine/ui/cards/faces.ts';
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import { popSteal } from '../../../cards/pop-steal.ts';
import popStealCanvas from './art.webp?url';
import popStealCanvas324 from './art-324.webp?url';
import popStealCanvas648 from './art-648.webp?url';
import popStealMark from './mark.svg?url';
import popStealArt from './art.json';

/*
 * Pop Steal (docs/plans/2026-11-20-class-balance-design.md, section 4): Salty's pink, as Card Collector's, and Rope Break's mirror. A common
 * Reversal, set face down; it catches by flavor and rarity (`trap.match`), so its words say the flavor and rarity from its rules.
 */
export const ui: CardUi = {
  key: 'pop-steal',
  art: { color: '#ff3d7f', ink: '#14030a', canvas: popStealCanvas, canvasSet: [{ src: popStealCanvas324, width: 324 }, { src: popStealCanvas648, width: 648 }], mark: popStealMark, credit: popStealArt.credit, tagline: 'Steal a Sweet Move.' },
  summary: () => `Set face down. The first ${popSteal.trap!.match!.upTo} ${alignmentTag(popSteal.trap!.match!.flavors![0]!)} Move played here goes to the card's player's hand instead of landing.`,
  /* As every Reversal's: the same words, so none can be told from another. */
  status: 'Set, face down to everyone else',
  /* The effect, in the owner's words: what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: () => `The first ${popSteal.trap!.match!.upTo} ${alignmentTag(popSteal.trap!.match!.flavors![0]!)} Move played on your post goes into your hand instead of landing.`,
};
