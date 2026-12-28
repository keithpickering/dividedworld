/** Publicity Tour's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import { publicityTour } from '../../../cards/publicity-tour.ts';
import publicityTourCanvas from './art.webp?url';
import publicityTourCanvas324 from './art-324.webp?url';
import publicityTourCanvas648 from './art-648.webp?url';
import publicityTourMark from './mark.svg?url';
import publicityTourArt from './art.json';
import { earnWords, spanWords, FIRST_REACTORS } from '../words.ts';

export const ui: CardUi = {
  key: 'publicity-tour',
  art: { color: '#2ee6ff', ink: '#03141a', canvas: publicityTourCanvas, canvasSet: [{ src: publicityTourCanvas324, width: 324 }, { src: publicityTourCanvas648, width: 648 }], mark: publicityTourMark, credit: publicityTourArt.credit, tagline: 'Earn more from positive votes.' },
  summary: () => `For ${spanWords(publicityTour.lasts!)}, each positive vote on the character's posts earns ${earnWords(publicityTour)}.`,
  status: 'Earns more from positive votes',
  /* The effect, in the owner's words: what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: () => `Each positive vote on your character's posts earns ${earnWords(publicityTour)}, whatever its class thinks of it. ${FIRST_REACTORS}`,
  logPlay: () => `Each positive vote on that character's posts pays up to ${earnWords(publicityTour)} until it ends.`,
};
