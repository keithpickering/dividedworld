/** Hype Up's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import { hypeUp } from '../../../cards/hype-up.ts';
import hypeUpCanvas from './art.webp?url';
import hypeUpCanvas324 from './art-324.webp?url';
import hypeUpCanvas648 from './art-648.webp?url';
import hypeUpMark from './mark.svg?url';
import hypeUpArt from './art.json';
import { earnWords, spanWords, FIRST_REACTORS } from '../words.ts';

export const ui: CardUi = {
  key: 'hype-up',
  art: { color: '#2ee6ff', ink: '#03141a', canvas: hypeUpCanvas, canvasSet: [{ src: hypeUpCanvas324, width: 324 }, { src: hypeUpCanvas648, width: 648 }], mark: hypeUpMark, credit: hypeUpArt.credit, tagline: 'Give a post a push.' },
  summary: () => `For ${spanWords(hypeUp.lasts!)}, each positive vote on a post earns its author ${earnWords(hypeUp)}.`,
  status: 'Earns more from positive votes',
  /* The effect, in the owner's words: what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: () => `Each positive vote on the post earns its author ${earnWords(hypeUp)}, whatever their class thinks of it. ${FIRST_REACTORS} Mod Bot posts earn nothing from it.`,
  logPlay: () => `Each positive vote on that post pays its author up to ${earnWords(hypeUp)} until it ends.`,
};
