/** Present For You's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import { lazy } from 'react';
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import { loadTwice } from '../../../../../engine/ui/cards/effect-code.ts';
import { presentLingers } from '../../present-for-you/memory.ts';
import { ConfigForm as PresentConfigForm } from '../../present-for-you/ConfigForm.tsx';
import presentCanvas from './art.webp?url';
import presentCanvas324 from './art-324.webp?url';
import presentCanvas648 from './art-648.webp?url';
import presentMark from './mark.svg?url';
import presentArt from './art.json';

/*
 * Each card's effect loads the first time a post wears it, so the board's first script holds none of them; the engine's effect
 * slot draws one inside a Suspense whose fallback is the post's words (engine/ui/cards/Effects.tsx).
 */
const PresentEffect = lazy(() => loadTwice(() => import('../../present-for-you/Effect.tsx').then((m) => ({ default: m.PresentEffect }))));

/*
 * Present For You (docs/plans/2026-11-27-season-two-cards-design.md, section 6): Pepperoni's wrapped box under a post's words, with a second Move from the giver's hand inside. The
 * author opens it (ui/present-for-you/Effect.tsx); the form picks what to wrap (ui/present-for-you/ConfigForm.tsx). Its Lens says what the box is and how it ends from the effect's view.
 */
export const ui: CardUi = {
  key: 'present-for-you',
  art: { color: '#d24a2c', ink: '#0d0301', canvas: presentCanvas, canvasSet: [{ src: presentCanvas324, width: 324 }, { src: presentCanvas648, width: 648 }], mark: presentMark, credit: presentArt.credit, tagline: "Shhh, it's a surprise!" },
  summary: "Wraps a card or a piece of gear in a box on a post. Only the post's author can open it.",
  status: 'A present waiting',
  Effect: PresentEffect,
  lingers: presentLingers,
  /* Every sound the unwrap plays, warmed before the box is opened so each sounds on its beat: a cold file would sound late, or after the one it should follow. */
  sounds: ['present-for-you.rattle', 'present-for-you.pop', 'present-for-you.fizzle', 'its-curtains.tada', 'steel-chair.extinguisher-hiss'],
  ConfigForm: PresentConfigForm,
  /* The effect, in the owner's words: what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: () => "Wrap a card or a piece of gear in a box and leave it on a post. Only the author can open it, and no other player sees what's inside until they do. A wrapped Move plays as yours when the box is opened. You pay for it when you leave the box, and it isn't refunded if the box is never opened; if it can't land, you get it back with its price. If an admin ends the box, what's inside comes back to you.",
  lasts: () => 'Until the author opens it',
  extra: () => 'None for the box; a wrapped Move costs its own price',
};
