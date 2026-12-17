/** Last Word's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import { lastWord } from '../../../cards/last-word.ts';
import type { Settings } from '../../../../../engine/rules/types.ts';
import lastWordCanvas from './art.webp?url';
import lastWordMark from './mark.svg?url';
import lastWordArt from './art.json';
import { spanWords } from '../words.ts';

export const ui: CardUi = {
  key: 'last-word',
  art: { color: '#ff3d7f', ink: '#14030a', canvas: lastWordCanvas, mark: lastWordMark, credit: lastWordArt.credit, tagline: 'Stop quotes of your post.' },
  summary: `Used on one of its player's own posts. Nobody can quote it for ${spanWords(lastWord.lasts!)}.`,
  status: 'Stopping quotes of this post',
  /* The effect, in the owner's words: what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: () => "Nobody can quote your post, you included; a reply without the quote goes through. Can't share a post with a trap, and no trap can be set there while this card is active.",
  describe: (_settings: Settings) =>
    `A Salty card, ${lastWord.rarity}, used on one of your own posts. For ${spanWords(lastWord.lasts!)}, a post that quotes it is refused before it is written, for everyone alike, you included; a reply without the quote always goes through. It cannot share a post with a card set face down: take that card back first, and no card can be set face down there until it ends. It costs nothing more to use.`,
  logPlay: () => 'Nobody can quote that post until it ends.',
};
