/** Steel Chair's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import { lazy } from 'react';
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import { loadTwice } from '../../../../../engine/ui/cards/effect-code.ts';
import steelChairCanvas from './art.webp?url';
import steelChairCanvas324 from './art-324.webp?url';
import steelChairCanvas648 from './art-648.webp?url';
import steelChairMark from './mark.svg?url';
import steelChairArt from './art.json';
import { dentedBy } from './dented.ts';

/* Loaded the first time a post wears it, as every card's effect is (engine/ui/cards/Effects.tsx draws it inside a Suspense). */
const SteelChairEffect = lazy(() => loadTwice(() => import('../../steel-chair/Effect.tsx').then((m) => ({ default: m.SteelChairEffect }))));

/*
 * Steel Chair (docs/plans/2026-11-15-steel-chair-plan.md, task 6): Salty's pink. The effect draws the throw, the dent and the chair
 * (ui/steel-chair/Effect.tsx); nothing about where it lands is saved or sent.
 */
export const ui: CardUi = {
  key: 'steel-chair',
  Effect: SteelChairEffect,
  /* The object is thrown once the landing has ended, so its hit is seen (issue #2376). */
  entrance: true,
  sounds: [
    'steel-chair.hit', 'steel-chair.settle-1', 'steel-chair.settle-2', 'steel-chair.settle-3', 'steel-chair.settle-4',
    'steel-chair.can-settle-1', 'steel-chair.can-settle-2',
    'steel-chair.ladder-settle-1', 'steel-chair.ladder-settle-2',
    'steel-chair.extinguisher-hit', 'steel-chair.extinguisher-settle-1', 'steel-chair.extinguisher-settle-2', 'steel-chair.extinguisher-hiss',
  ],
  art: { color: '#ff3d7f', ink: '#14030a', canvas: steelChairCanvas, canvasSet: [{ src: steelChairCanvas324, width: 324 }, { src: steelChairCanvas648, width: 648 }], mark: steelChairMark, credit: steelChairArt.credit, tagline: 'Dent a post.' },
  summary: 'Hits a post with a folding chair and leaves a dent.',
  status: (plays) => dentedBy(plays),
  /* The effect, in the owner's words: what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: () => 'Hits the post with a folding chair and dents it; the words bend around the dent.',
  lasts: () => 'No limit',
};
