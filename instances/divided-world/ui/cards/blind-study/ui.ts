/** Blind Study's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import { lazy } from 'react';
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import { loadTwice } from '../../../../../engine/ui/cards/effect-code.ts';
import { blindStudy } from '../../../cards/blind-study.ts';
import blindStudyCanvas from './art.webp?url';
import blindStudyCanvas324 from './art-324.webp?url';
import blindStudyCanvas648 from './art-648.webp?url';
import blindStudyMark from './mark.svg?url';
import blindStudyArt from './art.json';
import { spanWords } from '../words.ts';

/*
 * Each card's effect loads the first time a post wears it, so the board's first script holds none of them; the engine's effect
 * slot draws one inside a Suspense whose fallback is the post's words (engine/ui/cards/Effects.tsx).
 */
const BlindStudyEffect = lazy(() => loadTwice(() => import('../../blind-study/Effect.tsx').then((m) => ({ default: m.BlindStudyEffect }))));

export const ui: CardUi = {
  key: 'blind-study',
  Effect: BlindStudyEffect,
  art: { color: '#d24a2c', ink: '#0d0301', canvas: blindStudyCanvas, canvasSet: [{ src: blindStudyCanvas324, width: 324 }, { src: blindStudyCanvas648, width: 648 }], mark: blindStudyMark, credit: blindStudyArt.credit, tagline: 'React in the dark.' },
  summary: () => `For ${spanWords(blindStudy.lasts!)}, hides a post's reaction totals from everyone but its author and the card's player.`,
  status: "Hiding this post's reaction totals",
  /* The effect, in the owner's words: what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: () => "Hides the post's reaction totals from everyone but its author and you. Everyone can still react, and settlement counts every reaction as usual. The totals show again when it ends.",
  logPlay: () => `It hides the post's reaction totals for ${spanWords(blindStudy.lasts!)}.`,
};
