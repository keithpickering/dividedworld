/** Rope Break's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import { alignmentTag } from '../../../../../engine/ui/cards/faces.ts';
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import { ropeBreak } from '../../../cards/rope-break.ts';
import ropeBreakCanvas from './art.webp?url';
import ropeBreakCanvas324 from './art-324.webp?url';
import ropeBreakCanvas648 from './art-648.webp?url';
import ropeBreakMark from './mark.svg?url';
import ropeBreakArt from './art.json';

/*
 * Rope Break (docs/plans/2026-11-15-rope-break-plan.md, task 3): Sweet's cyan, as Hall Pass is. A common Reversal, set face down; it catches
 * by flavor and rarity (`trap.match`), so its words say the flavor and rarity from its rules.
 */
export const ui: CardUi = {
  key: 'rope-break',
  art: { color: '#2ee6ff', ink: '#03141a', canvas: ropeBreakCanvas, canvasSet: [{ src: ropeBreakCanvas324, width: 324 }, { src: ropeBreakCanvas648, width: 648 }], mark: ropeBreakMark, credit: ropeBreakArt.credit, tagline: 'Catch a Salty Move.' },
  summary: () => `Set face down. The first ${ropeBreak.trap!.match!.upTo} ${alignmentTag(ropeBreak.trap!.match!.flavors![0]!)} Move played here goes to the card's player's hand instead of landing.`,
  /* As every Reversal's: the same words, so none can be told from another. */
  status: 'Set, face down to everyone else',
  /* The effect, in the owner's words: what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: () => `The first ${ropeBreak.trap!.match!.upTo} ${alignmentTag(ropeBreak.trap!.match!.flavors![0]!)} Move played on your post goes into your hand instead of landing.`,
};
