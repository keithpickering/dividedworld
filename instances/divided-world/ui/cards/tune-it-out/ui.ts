/** Tune It Out's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import { lazy } from 'react';
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import { loadTwice } from '../../../../../engine/ui/cards/effect-code.ts';
import tuneItOutCanvas from './art.webp?url';
import tuneItOutCanvas324 from './art-324.webp?url';
import tuneItOutCanvas648 from './art-648.webp?url';
import tuneItOutMark from './mark.svg?url';
import tuneItOutArt from './art.json';

/*
 * The set and the card's effect load the first time a post wears the card, so the board's first script holds neither; the engine's effect slot draws the effect inside a Suspense
 * whose fallback is the post's words (engine/ui/cards/Effects.tsx), and the cover the engine mounts over a thread's row loads the same way.
 */
const TuneItOutEffect = lazy(() => loadTwice(() => import('../../tune-it-out/Effect.tsx').then((m) => ({ default: m.TuneItOutEffect }))));
const TuneItOutCover = lazy(() => loadTwice(() => import('../../tune-it-out/Cover.tsx').then((m) => ({ default: m.TuneItOutCover }))));

/*
 * Tune It Out (docs/plans/2026-11-27-season-two-cards-design.md, section 4): Salty's pink. A post's row is an old TV tuned to static, and each reader turns two dials to find the
 * post. The engine draws the set over a thread's row (`coversRow`, ui/tune-it-out/Cover.tsx); a reader's station and dials are kept in their browser and the lock releases them on
 * every device. Nothing about it is saved on the play or sent.
 */
export const ui: CardUi = {
  key: 'tune-it-out',
  Effect: TuneItOutEffect,
  Cover: TuneItOutCover,
  coversRow: true,
  sounds: ['tuneItOut.hiss', 'tuneItOut.bars', 'tuneItOut.card', 'tuneItOut.weather'],
  art: { color: '#ff3d7f', ink: '#14030a', canvas: tuneItOutCanvas, canvasSet: [{ src: tuneItOutCanvas324, width: 324 }, { src: tuneItOutCanvas648, width: 648 }], mark: tuneItOutMark, credit: tuneItOutArt.credit, tagline: 'Change the channel.' },
  summary: 'Tunes a post to static. Each reader turns two dials to find it.',
  status: 'Tuned to static',
  cue: { words: 'Change the channel!', gesture: 'turn' },
  /* The effect, in the owner's words: what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: () => 'Turns the post into a TV tuned to static. Each reader turns two dials to find the post on their own station; once found, it stays tuned in for them on every device.',
  lasts: () => 'Until each reader tunes it in',
};
