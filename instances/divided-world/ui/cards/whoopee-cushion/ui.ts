/** Whoopee Cushion's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import { whoopeeCushion } from '../../../cards/whoopee-cushion.ts';
import { cushionShare, cushionVote } from '../words.ts';
import whoopeeCushionCanvas from './art.webp?url';
import whoopeeCushionCanvas324 from './art-324.webp?url';
import whoopeeCushionCanvas648 from './art-648.webp?url';
import whoopeeCushionMark from './mark.svg?url';
import whoopeeCushionArt from './art.json';

/*
 * Whoopee Cushion (docs/plans/2026-11-20-whoopee-cushion-plan.md, task 6): Pepperoni's face colors, as THIS's and Whodunnit's. A common
 * Reversal that rides any common cast, whatever its flavor, so its words say the flavor, rarity and share from its rules.
 */
export const ui: CardUi = {
  key: 'whoopee-cushion',
  art: { color: '#d24a2c', ink: '#0d0301', canvas: whoopeeCushionCanvas, canvasSet: [{ src: whoopeeCushionCanvas324, width: 324 }, { src: whoopeeCushionCanvas648, width: 648 }], mark: whoopeeCushionMark, credit: whoopeeCushionArt.credit, tagline: 'Get paid when a common card lands.' },
  summary: () => `Set face down. The first ${whoopeeCushion.rarity} card played here lands, and each vote it draws earns the card's player ${cushionVote()}.`,
  /* As every Reversal's: the same words, so none can be told from another. */
  status: 'Set, face down to everyone else',
  /* The effect, in the owner's words: what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: () => `The first ${whoopeeCushion.rarity} card played on your post springs it. That card still lands, but every vote it draws from then on earns you ${cushionShare()}. Pays nothing if one of your own characters played it.`,
};
