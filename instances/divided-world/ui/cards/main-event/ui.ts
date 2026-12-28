/** Main Event's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import { mainEvent } from '../../../cards/main-event.ts';
import mainEventCanvas from './art.webp?url';
import mainEventCanvas324 from './art-324.webp?url';
import mainEventCanvas648 from './art-648.webp?url';
import mainEventMark from './mark.svg?url';
import mainEventArt from './art.json';
import { spanWords } from '../words.ts';

export const ui: CardUi = {
  key: 'main-event',
  art: { color: '#2ee6ff', ink: '#03141a', canvas: mainEventCanvas, canvasSet: [{ src: mainEventCanvas324, width: 324 }, { src: mainEventCanvas648, width: 648 }], mark: mainEventMark, credit: mainEventArt.credit, tagline: 'Pin a thread to the top of its board.' },
  summary: () => `Pins a thread to the top of its board for ${spanWords(mainEvent.lasts!)}.`,
  status: "Pinned to its board's top",
  /* The effect, in the owner's words: what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: () => 'Pins the thread above the first page of its board.',
};
