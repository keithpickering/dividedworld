/** Good Vibes's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import { goodVibes } from '../../../cards/good-vibes.ts';
import goodVibesCanvas from './art.webp?url';
import goodVibesCanvas324 from './art-324.webp?url';
import goodVibesCanvas648 from './art-648.webp?url';
import goodVibesMark from './mark.svg?url';
import goodVibesArt from './art.json';
import { priceAdd, spanWords } from '../words.ts';

export const ui: CardUi = {
  key: 'good-vibes',
  art: { color: '#2ee6ff', ink: '#03141a', canvas: goodVibesCanvas, canvasSet: [{ src: goodVibesCanvas324, width: 324 }, { src: goodVibesCanvas648, width: 648 }], mark: goodVibesMark, credit: goodVibesArt.credit, tagline: 'Salty cards cost more here.' },
  summary: () => `For ${spanWords(goodVibes.lasts!)}, Salty cards cost ${priceAdd(goodVibes)} more in the thread.`,
  status: `Salty cards cost ${priceAdd(goodVibes)} more here`,
  /* The effect, in the owner's words: what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: () => `Casting a Salty card in the thread, or on a post in it, costs everyone ${priceAdd(goodVibes)} more.`,
  logPlay: () => `Casting a Salty card in that thread costs ${priceAdd(goodVibes)} more until it ends.`,
};
