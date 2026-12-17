/** Front Row's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import { frontRow } from '../../../cards/front-row.ts';
import type { Settings } from '../../../../../engine/rules/types.ts';
import frontRowCanvas from './art.webp?url';
import frontRowMark from './mark.svg?url';
import frontRowArt from './art.json';
import { earnWords, spanWords } from '../words.ts';

export const ui: CardUi = {
  key: 'front-row',
  art: { color: '#d24a2c', ink: '#0d0301', canvas: frontRowCanvas, mark: frontRowMark, credit: frontRowArt.credit, tagline: "Earn more from your cards' votes." },
  summary: `Used on one of its player's own characters. For ${spanWords(frontRow.lasts!)}, each vote on a card that character plays pays ${earnWords(frontRow)}.`,
  status: "Earns more from its cards' votes",
  /* The effect, in the owner's words: what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: () => `Every vote on a card your character plays earns ${earnWords(frontRow)}: its Moves, its Gimmicks, and its traps when they spring. Votes on its posts are counted normally. Only counts players who first react to that card while this one is active.`,
  describe: (settings: Settings) =>
    `A Pepperoni card, ${frontRow.rarity}, used on your own character, the one playing it. For ${spanWords(frontRow.lasts!)}, each vote on a card that character plays, whatever the reaction, pays ${earnWords(frontRow)}, and then it stops by itself. A card it plays is a Move it casts, a Gimmick it uses, or a card of its own when it springs. Votes on its posts are not counted. It counts votes from players who first react to the card while it is up. It costs nothing more to use.`,
  logPlay: () => `Each vote on a card that character plays pays up to ${earnWords(frontRow)} until it ends.`,
};
