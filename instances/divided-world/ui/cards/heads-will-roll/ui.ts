/** Heads Will Roll's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import { lazy } from 'react';
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import { loadTwice } from '../../../../../engine/ui/cards/effect-code.ts';
import headsWillRollCanvas from './art.webp?url';
import headsWillRollCanvas324 from './art-324.webp?url';
import headsWillRollCanvas648 from './art-648.webp?url';
import headsWillRollMark from './mark.svg?url';
import headsWillRollArt from './art.json';

/*
 * Each card's effect loads the first time a post wears it, so the board's first script holds none of them; the engine's effect
 * slot draws one inside a Suspense whose fallback is the post's words (engine/ui/cards/Effects.tsx).
 */
const HeadsWillRollEffect = lazy(() => loadTwice(() => import('../../heads-will-roll/Effect.tsx').then((m) => ({ default: m.HeadsWillRollEffect }))));

/*
 * Heads Will Roll (docs/plans/2026-11-27-season-two-cards-design.md, section 2): Pepperoni's color. The post's live reaction tiles come loose and orbit inside its content area, a head for each kind
 * and one more to react with, and a reader catches one to react. The post's row draws one plain line instead of tiles while it is up (`drawsReactions`). Nothing about it is saved on the play or sent.
 */
export const ui: CardUi = {
  key: 'heads-will-roll',
  Effect: HeadsWillRollEffect,
  drawsReactions: true,
  art: { color: '#d24a2c', ink: '#0d0301', canvas: headsWillRollCanvas, canvasSet: [{ src: headsWillRollCanvas324, width: 324 }, { src: headsWillRollCanvas648, width: 648 }], mark: headsWillRollMark, credit: headsWillRollArt.credit, tagline: 'Send the reactions into orbit.' },
  summary: "Sends a post's reactions into orbit as floating heads. A reader catches one to react.",
  status: 'Reactions loose',
  cue: { words: 'Catch an emoji!', gesture: 'catch' },
  /* The effect, in the owner's words: what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: () => "The post's reactions become a solar system of floating heads. React by catching one; by keyboard, press Enter or Space to reel it in.",
  lasts: () => 'No limit',
};
