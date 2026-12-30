/** AdFlock's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import { lazy } from 'react';
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import { loadTwice } from '../../../../../engine/ui/cards/effect-code.ts';
import adflockCanvas from './art.webp?url';
import adflockCanvas324 from './art-324.webp?url';
import adflockCanvas648 from './art-648.webp?url';
import adflockMark from './mark.svg?url';
import adflockArt from './art.json';

/*
 * Each card's effect loads the first time a post wears it, so the board's first script holds none of them; the engine's effect
 * slot draws one inside a Suspense whose fallback is the post's words (engine/ui/cards/Effects.tsx).
 */
const AdFlockEffect = lazy(() => loadTwice(() => import('../../adflock/Effect.tsx').then((m) => ({ default: m.AdFlockEffect }))));

/*
 * AdFlock (docs/plans/2026-11-27-season-two-cards-design.md, section 5): Salty's color. A flock of pop-up windows over a post's row (its content area where there is no row), dealt fresh on each
 * load; a reader drags them aside or closes them. Nothing about it is saved or sent. Its ads are the instance's (ui/adflock/ads.ts).
 */
export const ui: CardUi = {
  key: 'adflock',
  Effect: AdFlockEffect,
  /* In a thread's post the windows are drawn over the post's whole row (the engine's row layer), innermost of the row's layers; elsewhere they fill the content area. */
  fillsRow: true,
  /* The windows hang `adFlock.overhang` past the row (ui/adflock/Effect.tsx), so the layer is not cut to the row's corners; the flock draws its own edge. */
  leavesRow: true,
  art: { color: '#ff3d7f', ink: '#14030a', canvas: adflockCanvas, canvasSet: [{ src: adflockCanvas324, width: 324 }, { src: adflockCanvas648, width: 648 }], mark: adflockMark, credit: adflockArt.credit, tagline: 'Let the pop-ups loose.' },
  summary: 'Covers a post with pop-up ads that come back on every load. Drag them aside or close them, if the button is honest.',
  status: 'Pop-up ads on this post',
  cue: { words: 'Close the ads!', gesture: 'tap' },
  /* The effect, in the owner's words: what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: () => 'Cover a post with pop-up ads, which can be dragged and/or closed. Some close buttons are false. Some ads have minigames, and some play music. Every reader gets ads, the author included, and a fresh load always brings them back.',
  lasts: () => 'No limit',
};
