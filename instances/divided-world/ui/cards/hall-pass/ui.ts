/** Hall Pass's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import hallPassCanvas from './art.webp?url';
import hallPassCanvas324 from './art-324.webp?url';
import hallPassCanvas648 from './art-648.webp?url';
import hallPassMark from './mark.svg?url';
import hallPassArt from './art.json';

/*
 * Hall Pass (docs/plans/2026-11-07-face-down-moves-design.md, section 4): Sweet's cyan, as Force Field is. A Gimmick, set face down
 * like Card Collector; what it springs on is a Mod Bot's visit, so it names no card.
 */
export const ui: CardUi = {
  key: 'hall-pass',
  art: { color: '#2ee6ff', ink: '#03141a', canvas: hallPassCanvas, canvasSet: [{ src: hallPassCanvas324, width: 324 }, { src: hallPassCanvas648, width: 648 }], mark: hallPassMark, credit: hallPassArt.credit, tagline: "Wave a Mod Bot's visit away." },
  summary: 'Set face down. Ends the next Mod Bot visit to the post the moment it starts.',
  /* As Card Collector's: the same words, so none can be told from another. */
  status: 'Set, face down to everyone else',
  /* The effect, in the owner's words: what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: () => 'The next Mod Bot visit to your post ends the moment it starts, before the Mod Bot does anything.',
};
