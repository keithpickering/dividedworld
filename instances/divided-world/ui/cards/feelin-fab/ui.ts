/** Feelin' Fab's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import { lazy } from 'react';
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import { loadTwice } from '../../../../../engine/ui/cards/effect-code.ts';
import { feelinFab } from '../../../cards/feelin-fab.ts';
import feelinFabCanvas from './art.webp?url';
import feelinFabCanvas324 from './art-324.webp?url';
import feelinFabCanvas648 from './art-648.webp?url';
import feelinFabMark from './mark.svg?url';
import feelinFabArt from './art.json';
import { countWords } from '../../../../../engine/ui/number-words.ts';

/*
 * Each card's effect loads the first time a post wears it, so the board's first script holds none of them; the engine's effect
 * slot draws one inside a Suspense whose fallback is the post's words (engine/ui/cards/Effects.tsx).
 */
const FeelinFabEffect = lazy(() => loadTwice(() => import('../../feelin-fab/Effect.tsx').then((m) => ({ default: m.FeelinFabEffect }))));

/*
 * The onboarding's first card (docs/plans/2026-11-02-onboarding-design.md, section 5), the Face's own: Sweet's cyan, as Force Field is.
 * Its rainbow grows with each Feelin' Fab on the post, up to three.
 */
export const ui: CardUi = {
  key: 'feelin-fab',
  Effect: FeelinFabEffect,
  art: { color: '#2ee6ff', ink: '#03141a', canvas: feelinFabCanvas, canvasSet: [{ src: feelinFabCanvas324, width: 324 }, { src: feelinFabCanvas648, width: 648 }], mark: feelinFabMark, credit: feelinFabArt.credit, tagline: 'Give a post a rainbow.' },
  /* Up to the rules' `stack` can be on a post; the status counts the plays there. */
  status: (plays) => `${Math.min(plays.length, feelinFab.stack!)} of ${feelinFab.stack} stacked`,
  summary: () => `Puts a rainbow behind a post's words. Up to ${countWords(feelinFab.stack!)} stack, each one flashier.`,
  /* The effect, in the owner's words: what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: () => `Puts a rainbow behind the post's words. Up to ${countWords(feelinFab.stack!)} can be stacked, and each one makes the rainbow flashier.`,
  lasts: () => 'No limit',
};
