/** Whodunnit's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import { lazy } from 'react';
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import { loadTwice } from '../../../../../engine/ui/cards/effect-code.ts';
import { whodunnit } from '../../../cards/whodunnit.ts';
import whodunnitCanvas from './art.webp?url';
import whodunnitCanvas324 from './art-324.webp?url';
import whodunnitCanvas648 from './art-648.webp?url';
import whodunnitMark from './mark.svg?url';
import whodunnitArt from './art.json';
import { spanWords } from '../words.ts';

/*
 * Each card's effect loads the first time a post wears it, so the board's first script holds none of them; the engine's effect
 * slot draws one inside a Suspense whose fallback is the post's words (engine/ui/cards/Effects.tsx).
 */
const WhodunnitEffect = lazy(() => loadTwice(() => import('../../whodunnit/Effect.tsx').then((m) => ({ default: m.WhodunnitEffect }))));

/*
 * The veils and the local reaction (docs/plans/2026-11-11-card-notes-part-3-plan.md, Task 11): Pepperoni's color and ink, as Class Clown's face
 * takes them. The veils' effects (ui/whodunnit, ui/blind-study) draw almost nothing: the engine withholds the author and the totals, and these
 * say so to the Lens. Overreaction has no effect: its row and its picker entry are the engine's, and its form is the glass's.
 */
export const ui: CardUi = {
  key: 'whodunnit',
  Effect: WhodunnitEffect,
  art: { color: '#d24a2c', ink: '#0d0301', canvas: whodunnitCanvas, canvasSet: [{ src: whodunnitCanvas324, width: 324 }, { src: whodunnitCanvas648, width: 648 }], mark: whodunnitMark, credit: whodunnitArt.credit, tagline: 'Who wrote this?' },
  summary: () => `For ${spanWords(whodunnit.lasts!)}, hides who wrote a post from everyone else.`,
  status: "Hiding this post's author",
  /* The effect, in the owner's words: what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: () => "Hides who wrote the post from every other player, everywhere: its name, picture and profile become a stand-in. Anyone who read it before still knows. The author is still paid. When it ends, the name comes back and the post says so. Can't be played on a staff post or one a Mod Bot has visited, and Mod Bots stay away while this card is active.",
  logPlay: () => `It hides the post's author for ${spanWords(whodunnit.lasts!)}.`,
};
