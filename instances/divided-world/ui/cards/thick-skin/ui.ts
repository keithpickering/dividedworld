/** Thick Skin's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import { thickSkin } from '../../../cards/thick-skin.ts';
import { fractionWords } from '../../../../../engine/ui/copy-words.ts';
import thickSkinCanvas from './art.webp?url';
import thickSkinCanvas324 from './art-324.webp?url';
import thickSkinCanvas648 from './art-648.webp?url';
import thickSkinMark from './mark.svg?url';
import thickSkinArt from './art.json';
import { spanWords } from '../words.ts';

/**
 * The cushion's share in words, read from the card's rules: "half" is the rules' own word for it, and "halved" and "half as much" are said
 * only of a share of one half. A share with any other word makes every sentence below a mistake, so this throws rather than let one stand.
 */
const { half, halved } = (() => {
  if (thickSkin.gimmick?.kind !== 'cushion') throw new Error('Thick Skin has no cushion in its rules');
  const word = fractionWords(thickSkin.gimmick.share);
  if (word !== 'half') throw new Error(`Thick Skin's sentences say "halved" and "half as much", and its share is ${word}`);
  return { half: word, halved: 'halved' };
})();

export const ui: CardUi = {
  key: 'thick-skin',
  art: { color: '#2ee6ff', ink: '#03141a', canvas: thickSkinCanvas, canvasSet: [{ src: thickSkinCanvas324, width: 324 }, { src: thickSkinCanvas648, width: 648 }], mark: thickSkinMark, credit: thickSkinArt.credit, tagline: 'Lose half as much from reactions.' },
  summary: () => `For ${spanWords(thickSkin.lasts!)}, the character loses ${half} as much Aura from reactions.`,
  status: 'Loses half as much from reactions',
  /* The effect, in the owner's words: what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: () => `Whenever a reaction costs your character Aura, ${half} that loss comes back.`,
  logPlay: () => `What that character loses from reactions is ${halved} until it ends.`,
};
