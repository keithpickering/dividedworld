/** Required Reading's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import { requiredReading } from '../../../cards/required-reading.ts';
import requiredReadingCanvas from './art.webp?url';
import requiredReadingCanvas324 from './art-324.webp?url';
import requiredReadingCanvas648 from './art-648.webp?url';
import requiredReadingMark from './mark.svg?url';
import requiredReadingArt from './art.json';
import { earnWords, spanWords, FIRST_REACTORS } from '../words.ts';

export const ui: CardUi = {
  key: 'required-reading',
  art: { color: '#2ee6ff', ink: '#03141a', canvas: requiredReadingCanvas, canvasSet: [{ src: requiredReadingCanvas324, width: 324 }, { src: requiredReadingCanvas648, width: 648 }], mark: requiredReadingMark, credit: requiredReadingArt.credit, tagline: 'Earn more from calm praise on a post.' },
  summary: () => `For ${spanWords(requiredReading.lasts!)}, each Calm vote on the post earns its player ${earnWords(requiredReading)}.`,
  status: 'Paid more for calm positive votes',
  /* The effect, in the owner's words: what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: () => `Each Calm vote on your post earns you ${earnWords(requiredReading)}, whatever your class thinks of it. ${FIRST_REACTORS}`,
  logPlay: () => `Each calm positive vote on that post pays up to ${earnWords(requiredReading)} until it ends.`,
};
