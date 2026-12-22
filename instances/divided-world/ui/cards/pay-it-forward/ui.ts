/** Pay It Forward's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import { alignmentTag } from '../../../../../engine/ui/cards/faces.ts';
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import { payItForward } from '../../../cards/pay-it-forward.ts';
import payItForwardCanvas from './art.webp?url';
import payItForwardCanvas324 from './art-324.webp?url';
import payItForwardCanvas648 from './art-648.webp?url';
import payItForwardMark from './mark.svg?url';
import payItForwardArt from './art.json';

/*
 * Pay It Forward (docs/plans/2026-11-20-refund-outcome-plan.md, task 8): Sweet's cyan, as Rope Break and the other Sweet cards. A face-down
 * Reversal that springs on a Sweet cast up to a rarity and hands the cast's card back to its caster, so its words say the flavor and the rarity
 * from its rules. It has no effect and no form: a face-down card is drawn as the engine's card back.
 */
/* Read when the words are said, not when this module loads, so they follow the rules. */
const match = () => payItForward.trap!.match!;
const flavor = () => alignmentTag(match().flavors![0]!);

export const ui: CardUi = {
  key: 'pay-it-forward',
  art: { color: '#2ee6ff', ink: '#03141a', canvas: payItForwardCanvas, canvasSet: [{ src: payItForwardCanvas324, width: 324 }, { src: payItForwardCanvas648, width: 648 }], mark: payItForwardMark, credit: payItForwardArt.credit, tagline: `Give a ${flavor()} Move back to its player.` },
  summary: () => `Set face down. The first ${flavor()} Move played here (${match().upTo} or lower) lands, then goes back to its player's hand.`,
  /* As every Reversal's: the same words, so none can be told from another. */
  status: 'Set, face down to everyone else',
  /* The effect, in the owner's words: what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: () => `The first ${flavor()} Move, ${match().upTo} or lower, played on your post still lands, then goes back to its player's hand.`,
};
