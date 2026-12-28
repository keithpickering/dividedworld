/** Last Word's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import { lastWord } from '../../../cards/last-word.ts';
import lastWordCanvas from './art.webp?url';
import lastWordCanvas324 from './art-324.webp?url';
import lastWordCanvas648 from './art-648.webp?url';
import lastWordMark from './mark.svg?url';
import lastWordArt from './art.json';
import { spanWords } from '../words.ts';

export const ui: CardUi = {
  key: 'last-word',
  art: { color: '#ff3d7f', ink: '#14030a', canvas: lastWordCanvas, canvasSet: [{ src: lastWordCanvas324, width: 324 }, { src: lastWordCanvas648, width: 648 }], mark: lastWordMark, credit: lastWordArt.credit, tagline: 'Stop quotes of your post.' },
  summary: () => `For ${spanWords(lastWord.lasts!)}, nobody can quote the post.`,
  status: 'Stopping quotes of this post',
  /* The effect, in the owner's words: what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: () => "Nobody can quote your post, you included; a reply without the quote goes through. Can't share a post with a trap, and no trap can be set there while this card is active.",
  logPlay: () => 'Nobody can quote that post until it ends.',
};
