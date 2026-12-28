/** Line Cutter's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import lineCutterCanvas from './art.webp?url';
import lineCutterCanvas324 from './art-324.webp?url';
import lineCutterCanvas648 from './art-648.webp?url';
import lineCutterMark from './mark.svg?url';
import lineCutterArt from './art.json';

/*
 * Line Cutter (docs/plans/2026-11-11-card-notes-part-2-plan.md): Pepperoni's color, as Glitter Bomb's. A Move, only ever cast face up: the
 * play form's reply editor writes the reply, and the thread screen draws it under its post. It holds no face-down sentence.
 */
export const ui: CardUi = {
  key: 'line-cutter',
  art: { color: '#d24a2c', ink: '#0d0301', canvas: lineCutterCanvas, canvasSet: [{ src: lineCutterCanvas324, width: 324 }, { src: lineCutterCanvas648, width: 648 }], mark: lineCutterMark, credit: lineCutterArt.credit, tagline: 'Reply right under a post.' },
  summary: 'Posts a reply right under a post, where it stays however long the thread grows.',
  status: 'A reply cut in under it',
  /* The effect, in the owner's words: what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: () => 'Write a reply that sits right under the post you play it on, however many replies come after. If an admin ends the card, the reply drops back to its place in the thread.',
  lasts: () => 'No limit',
  logPlay: () => 'It put a reply right under the post.',
};
