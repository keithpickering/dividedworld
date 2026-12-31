/** Kick Me's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import { lazy } from 'react';
import { alignmentTag } from '../../../../../engine/ui/cards/faces.ts';
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import { loadTwice } from '../../../../../engine/ui/cards/effect-code.ts';
import { shareWords } from '../../../../../engine/ui/copy-words.ts';
import { kickMe } from '../../../cards/kick-me.ts';
import kickMeCanvas from './art.webp?url';
import kickMeCanvas324 from './art-324.webp?url';
import kickMeCanvas648 from './art-648.webp?url';
import kickMeMark from './mark.svg?url';
import kickMeArt from './art.json';
import { spanWords, earnWords } from '../words.ts';
import { countWords } from '../../../../../engine/ui/number-words.ts';

/* Loaded the first time a post wears it, as every card's effect is (engine/ui/cards/Effects.tsx draws it inside a Suspense). */
const KickMeEffect = lazy(() => loadTwice(() => import('../../kick-me/Effect.tsx').then((m) => ({ default: m.KickMeEffect }))));

/*
 * Kick Me (docs/plans/2026-11-20-refund-outcome-plan.md, task 8): Pepperoni's colors, as Whoopee Cushion's. A Gimmick used on the player's own
 * post. Its effect is the sign taped across the post's top edge (ui/kick-me/Effect.tsx). Every number the words say is the rules': the earn,
 * the refunds and the span.
 */
/** The earn, as the end of a sentence: "one vote more", "2 votes more". */
const earn = () => {
  if (kickMe.gimmick?.kind !== 'earn' || !('flat' in kickMe.gimmick)) throw new Error('Kick Me has no flat earn gimmick');
  return `${kickMe.gimmick.flat === 1 ? 'one vote' : shareWords(kickMe.gimmick.flat)} more`;
};
const kicks = () => `${countWords(kickMe.refunds!.count)} ${alignmentTag(kickMe.refunds!.flavors[0]!)} Moves`;

export const ui: CardUi = {
  key: 'kick-me',
  Effect: KickMeEffect,
  /* The sign's splotches count the boos, over the post's reactions and its local kinds. */
  readsTally: true,
  art: { color: '#d24a2c', ink: '#0d0301', canvas: kickMeCanvas, canvasSet: [{ src: kickMeCanvas324, width: 324 }, { src: kickMeCanvas648, width: 648 }], mark: kickMeMark, credit: kickMeArt.credit, tagline: 'Earn more when your post bombs.' },
  summary: () => `For ${spanWords(kickMe.lasts!)}, Heat and Groan votes on the post earn its player ${earnWords(kickMe)}, and the first ${kickMe.refunds!.count} ${alignmentTag(kickMe.refunds!.flavors[0]!)} Moves bounce back.`,
  status: 'Wearing a Kick Me sign',
  /* The effect, in the owner's words: what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: () => `Tapes a Kick Me sign to your post. Each Heat or Groan vote on it earns you ${earnWords(kickMe)}. The first ${kicks()} played on it still land, but go back to their players' hands.`,
  logPlay: () => `Each negative reaction to that post pays ${earn()} until it ends, and the first ${kicks()} played on it go back to their players.`,
};
