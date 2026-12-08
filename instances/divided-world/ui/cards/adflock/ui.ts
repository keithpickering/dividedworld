/** AdFlock's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import { lazy } from 'react';
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import adflockCanvas from './art.webp?url';
import adflockMark from './mark.svg?url';
import adflockArt from './art.json';
import { describeWords } from '../../adflock/words.ts';

/*
 * Each card's effect loads the first time a post wears it, so the board's first script holds none of them; the engine's effect
 * slot draws one inside a Suspense whose fallback is the post's words (engine/ui/cards/Effects.tsx).
 */
const AdFlockEffect = lazy(() => import('../../adflock/Effect.tsx').then((m) => ({ default: m.AdFlockEffect })));

/*
 * AdFlock (docs/plans/2026-11-27-season-two-cards-design.md, section 5): Salty's color. A flock of pop-up windows over a post's row (its content area where there is no row), dealt fresh on each
 * load; a reader drags them aside or closes them. Nothing about it is saved or sent. Its ads are the instance's (ui/adflock/ads.ts).
 */
export const ui: CardUi = {
  key: 'adflock',
  Effect: AdFlockEffect,
  /* In a thread's post the windows are drawn over the post's whole row (the engine's row layer), innermost of the row's layers; elsewhere they fill the content area. */
  fillsRow: true,
  art: { color: '#ff3d7f', ink: '#14030a', canvas: adflockCanvas, mark: adflockMark, credit: adflockArt.credit, tagline: 'Let the pop-ups loose.' },
  summary: 'Covers a post with pop-up ads. A reader drags them aside or closes them.',
  status: 'Pop-up ads on this post',
  hint: 'Pop-up ads cover this post. Drag them aside by their title bars, or close them.',
  describe: describeWords,
};
