/** Present For You's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import { lazy } from 'react';
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import type { Settings } from '../../../../../engine/rules/types.ts';
import { ConfigForm as PresentConfigForm } from '../../present-for-you/ConfigForm.tsx';
import presentCanvas from './art.webp?url';
import presentMark from './mark.svg?url';
import presentArt from './art.json';

/*
 * Each card's effect loads the first time a post wears it, so the board's first script holds none of them; the engine's effect
 * slot draws one inside a Suspense whose fallback is the post's words (engine/ui/cards/Effects.tsx).
 */
const PresentEffect = lazy(() => import('../../present-for-you/Effect.tsx').then((m) => ({ default: m.PresentEffect })));

/*
 * Present For You (docs/plans/2026-11-27-season-two-cards-design.md, section 6): Pepperoni's wrapped box under a post's words, with a second Move from the giver's hand inside. The
 * author opens it (ui/present-for-you/Effect.tsx); the form picks the card to wrap (ui/present-for-you/ConfigForm.tsx). Its Lens says what the box is and how it ends from the effect's view.
 */
export const ui: CardUi = {
  key: 'present-for-you',
  art: { color: '#d24a2c', ink: '#0d0301', canvas: presentCanvas, mark: presentMark, credit: presentArt.credit, tagline: 'Wrap a Move for a post.' },
  summary: "Wraps a Move from your hand in a box on a post. Only the post's author can open it.",
  status: 'A present waiting',
  hint: "A present for this post's author. Only they can open it, and no other player sees what is inside.",
  Effect: PresentEffect,
  ConfigForm: PresentConfigForm,
  describe: (_settings: Settings) => "A Pepperoni card, uncommon. Wrap a Move from your hand in a box and leave it on a post. Only the post's author can open it, and no other player sees what is inside. Opening it plays the Move on the post as yours. You pay for the wrapped Move when you leave the box. That Aura is not refunded if the box is never opened or an admin ends it. If the box is opened and the Move can't land, the Move goes back to your hand and its price is refunded; the box's price is not. The card in a box an admin ends goes back to your hand too. A Move that writes is paid for its words when you leave the box, and if those words fail after it lands you get its card and its price back, as with any failed write. One box fits on a post. It can't be set face down. The box itself costs nothing more to play.",
};
