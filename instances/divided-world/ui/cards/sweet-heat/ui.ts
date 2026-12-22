/** Sweet Heat's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import { sweetHeat } from '../../../cards/sweet-heat.ts';
import sweetHeatCanvas from './art.webp?url';
import sweetHeatCanvas324 from './art-324.webp?url';
import sweetHeatCanvas648 from './art-648.webp?url';
import sweetHeatMark from './mark.svg?url';
import sweetHeatArt from './art.json';
import { earnWords, spanWords, FIRST_REACTORS } from '../words.ts';

export const ui: CardUi = {
  key: 'sweet-heat',
  art: { color: '#d24a2c', ink: '#0d0301', canvas: sweetHeatCanvas, canvasSet: [{ src: sweetHeatCanvas324, width: 324 }, { src: sweetHeatCanvas648, width: 648 }], mark: sweetHeatMark, credit: sweetHeatArt.credit, tagline: 'Earn more from excited votes.' },
  summary: () => `For ${spanWords(sweetHeat.lasts!)}, each excited vote on the character's posts earns ${earnWords(sweetHeat)}.`,
  status: 'Paid more for excited votes',
  /* The effect, in the owner's words: what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: () => `Each excited vote on your character's posts, positive or negative, earns ${earnWords(sweetHeat)}, whatever its class thinks of it. ${FIRST_REACTORS}`,
  logPlay: () => `Each excited vote on that character's posts, positive or negative, pays up to ${earnWords(sweetHeat)} until it ends.`,
};
