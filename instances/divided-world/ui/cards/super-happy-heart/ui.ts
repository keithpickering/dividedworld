/** Super Happy Heart's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import superHappyHeartCanvas from './art.webp?url';
import superHappyHeartCanvas324 from './art-324.webp?url';
import superHappyHeartCanvas648 from './art-648.webp?url';
import superHappyHeartMark from './mark.svg?url';
import superHappyHeartArt from './art.json';

export const ui: CardUi = {
  key: 'super-happy-heart',
  art: { color: '#2ee6ff', ink: '#03141a', canvas: superHappyHeartCanvas, canvasSet: [{ src: superHappyHeartCanvas324, width: 324 }, { src: superHappyHeartCanvas648, width: 648 }], mark: superHappyHeartMark, credit: superHappyHeartArt.credit, tagline: 'Empty a warn bar.' },
  summary: "Clears a character's warn bar.",
  status: 'Emptied a warn bar',
  /* The effect, in the owner's words: what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: () => "Clears a character's warn bar.",
};
