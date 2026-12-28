/** Heat Magnet's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import { heatMagnet } from '../../../cards/heat-magnet.ts';
import heatMagnetCanvas from './art.webp?url';
import heatMagnetCanvas324 from './art-324.webp?url';
import heatMagnetCanvas648 from './art-648.webp?url';
import heatMagnetMark from './mark.svg?url';
import heatMagnetArt from './art.json';
import { earnWords, spanWords, FIRST_REACTORS } from '../words.ts';

export const ui: CardUi = {
  key: 'heat-magnet',
  art: { color: '#ff3d7f', ink: '#14030a', canvas: heatMagnetCanvas, canvasSet: [{ src: heatMagnetCanvas324, width: 324 }, { src: heatMagnetCanvas648, width: 648 }], mark: heatMagnetMark, credit: heatMagnetArt.credit, tagline: 'Earn more from negative votes.' },
  summary: () => `For ${spanWords(heatMagnet.lasts!)}, each negative vote on the character's posts earns ${earnWords(heatMagnet)}.`,
  status: 'Earns more from negative votes',
  /* The effect, in the owner's words: what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: () => `Each negative vote on your character's posts earns ${earnWords(heatMagnet)}, whatever its class thinks of it. ${FIRST_REACTORS}`,
  logPlay: () => `Each negative vote on that character's posts pays up to ${earnWords(heatMagnet)} until it ends.`,
};
