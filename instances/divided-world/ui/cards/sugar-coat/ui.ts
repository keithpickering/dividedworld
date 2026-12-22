/** Sugar Coat's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import { sugarCoat } from '../../../cards/sugar-coat.ts';
import sugarCoatCanvas from './art.webp?url';
import sugarCoatCanvas324 from './art-324.webp?url';
import sugarCoatCanvas648 from './art-648.webp?url';
import sugarCoatMark from './mark.svg?url';
import sugarCoatArt from './art.json';
import { spanWords } from '../words.ts';

/*
 * The Gimmicks of the card types design (docs/plans/2026-11-11-card-types-design.md, section 8). Their art is placeholder, in each card's flavor's color.
 */
export const ui: CardUi = {
  key: 'sugar-coat',
  art: { color: '#2ee6ff', ink: '#03141a', canvas: sugarCoatCanvas, canvasSet: [{ src: sugarCoatCanvas324, width: 324 }, { src: sugarCoatCanvas648, width: 648 }], mark: sugarCoatMark, credit: sugarCoatArt.credit, tagline: 'Only Sweet cards land on your post.' },
  summary: () => `For ${spanWords(sugarCoat.lasts!)}, turns away Salty and Pepperoni cards played on the post.`,
  status: 'Turning away Salty and Pepperoni cards',
  /* The effect, in the owner's words: what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: () => 'Turns away every Salty and Pepperoni card played on the post. You can still set a trap there.',
};
