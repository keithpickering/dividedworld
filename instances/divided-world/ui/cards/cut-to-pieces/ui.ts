/** Cut to Pieces' entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import { lazy } from 'react';
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import { loadTwice } from '../../../../../engine/ui/cards/effect-code.ts';
import type { Settings } from '../../../../../engine/rules/types.ts';
import { ConfigForm } from '../../cut-to-pieces/ConfigForm.tsx';
import { doorOf } from '../../cut-to-pieces/Door.tsx';
import cutToPiecesCanvas from './art.webp?url';
import cutToPiecesCanvas324 from './art-324.webp?url';
import cutToPiecesCanvas648 from './art-648.webp?url';
import cutToPiecesMark from './mark.svg?url';
import cutToPiecesArt from './art.json';
import { SIZES } from '../../../cards/cut-to-pieces.ts';
import { orbs } from '../words.ts';

const [FEW, SOME, MANY] = SIZES;

/*
 * The puzzle and the card's effect load the first time a post wears the card, so the board's first script holds neither; the engine's effect slot draws the effect inside a
 * Suspense whose fallback is the post's words (engine/ui/cards/Effects.tsx), and the cover the engine mounts over a thread's row loads behind its door (ui/cut-to-pieces/Door.tsx).
 */
const CutToPiecesEffect = lazy(() => loadTwice(() => import('../../cut-to-pieces/Effect.tsx').then((m) => ({ default: m.CutToPiecesEffect }))));
const CutToPiecesCover = doorOf(() => loadTwice(() => import('../../cut-to-pieces/Cover.tsx').then((m) => ({ default: m.CutToPiecesCover }))));

/*
 * Cut to Pieces (docs/plans/2026-12-28-cut-to-pieces-design.md; the plan's Task 6): Salty's pink. A post's row is cut into a jigsaw, and each reader puts it back together.
 * The engine draws the cover over a thread's row (`coversRow`, ui/cut-to-pieces/Cover.tsx). What a reader has placed is kept in their browser and the last piece releases them
 * on every device.
 */
export const ui: CardUi = {
  key: 'cut-to-pieces',
  Effect: CutToPiecesEffect,
  Cover: CutToPiecesCover,
  coversRow: true,
  ConfigForm,
  sounds: ['cutToPieces.blade', 'cutToPieces.burst', 'cutToPieces.click', 'cutToPieces.drop', 'cutToPieces.finish'],
  art: { color: '#ff3d7f', ink: '#14030a', canvas: cutToPiecesCanvas, canvasSet: [{ src: cutToPiecesCanvas324, width: 324 }, { src: cutToPiecesCanvas648, width: 648 }], mark: cutToPiecesMark, credit: cutToPiecesArt.credit, tagline: 'Some assembly required.' },
  summary: `Cuts a post into ${FEW}, ${SOME} or ${MANY} pieces. Each reader has to put it back together to read it.`,
  status: 'In pieces',
  cue: { words: 'Put it back together!', gesture: 'catch' },
  /* The effect, in the design's words (section 9): what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: () => "Cuts the post, side panel and all, into a jigsaw. Each reader puts it back together, and then it stays whole for them on every device. Until then they can't read it, react to it, quote it or edit it, even if they wrote it. A long post is cut from its top part only. The pieces can also be placed with the keyboard or with buttons, by their shapes and words.",
  lasts: () => 'Until each reader puts it back together',
  setNote: `A set one is always cut into ${FEW} pieces.`,
  extra: (settings: Settings) => `${SOME} pieces +${orbs(settings.economy['cutToPieces.add24'] ?? 0)}, ${MANY} pieces +${orbs(settings.economy['cutToPieces.add48'] ?? 0)}`,
};
