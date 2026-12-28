/** Ultra Happy Heart's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import ultraHappyHeartCanvas from './art.webp?url';
import ultraHappyHeartCanvas324 from './art-324.webp?url';
import ultraHappyHeartCanvas648 from './art-648.webp?url';
import ultraHappyHeartMark from './mark.svg?url';
import ultraHappyHeartArt from './art.json';

export const ui: CardUi = {
  key: 'ultra-happy-heart',
  art: { color: '#2ee6ff', ink: '#03141a', canvas: ultraHappyHeartCanvas, canvasSet: [{ src: ultraHappyHeartCanvas324, width: 324 }, { src: ultraHappyHeartCanvas648, width: 648 }], mark: ultraHappyHeartMark, credit: ultraHappyHeartArt.credit, tagline: 'End a ban on the spot.' },
  summary: "Ends a banned character's ban at once.",
  status: 'Ended a ban',
  /* The effect, in the owner's words: what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: () => "Ends a character's ban at once. A ban from a full warn bar still counts toward the length of their next ban this season.",
  landsOn: 'A banned character, from any of its posts',
};
