/** Front Row's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import { frontRow } from '../../../cards/front-row.ts';
import frontRowCanvas from './art.webp?url';
import frontRowCanvas324 from './art-324.webp?url';
import frontRowCanvas648 from './art-648.webp?url';
import frontRowMark from './mark.svg?url';
import frontRowArt from './art.json';
import { earnWords, spanWords } from '../words.ts';

export const ui: CardUi = {
  key: 'front-row',
  art: { color: '#d24a2c', ink: '#0d0301', canvas: frontRowCanvas, canvasSet: [{ src: frontRowCanvas324, width: 324 }, { src: frontRowCanvas648, width: 648 }], mark: frontRowMark, credit: frontRowArt.credit, tagline: "Earn more from your cards' votes." },
  summary: () => `For ${spanWords(frontRow.lasts!)}, each vote on a card the character plays earns ${earnWords(frontRow)}.`,
  status: "Earns more from its cards' votes",
  /* The effect, in the owner's words: what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: () => `Every vote on a card your character plays earns ${earnWords(frontRow)}: its Moves, its Gimmicks, and its traps when they spring. Votes on its posts are counted normally. Only counts players who first react to that card while this one is active.`,
  logPlay: () => `Each vote on a card that character plays pays up to ${earnWords(frontRow)} until it ends.`,
};
