/** THIS's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import { lazy } from 'react';
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import { loadTwice } from '../../../../../engine/ui/cards/effect-code.ts';
import { WORDS as THIS_WORDS, type ThisConfig } from '../../../cards/this.ts';
import { ConfigForm as ThisConfigForm } from '../../this/ConfigForm.tsx';
import thisCanvas from './art.webp?url';
import thisCanvas324 from './art-324.webp?url';
import thisCanvas648 from './art-648.webp?url';
import thisMark from './mark.svg?url';
import thisArt from './art.json';

/*
 * Each card's effect loads the first time a post wears it, so the board's first script holds none of them; the engine's effect
 * slot draws one inside a Suspense whose fallback is the post's words (engine/ui/cards/Effects.tsx).
 */
const ThisEffect = lazy(() => loadTwice(() => import('../../this/Effect.tsx').then((m) => ({ default: m.ThisEffect }))));

/*
 * THIS (docs/plans/2026-11-13-this-design.md): Pepperoni's color. A note under the words the caster points at: THIS, an arrow and the
 * caster's own handwriting (ui/this/Effect.tsx); the form picks the phrase and the words (ui/this/ConfigForm.tsx).
 */
export const ui: CardUi = {
  key: 'this',
  art: { color: '#d24a2c', ink: '#0d0301', canvas: thisCanvas, canvasSet: [{ src: thisCanvas324, width: 324 }, { src: thisCanvas648, width: 648 }], mark: thisMark, credit: thisArt.credit, tagline: 'Point at it.' },
  summary: 'Points at words in a post with THIS, an arrow, and a note.',
  status: 'Notes on its words',
  Effect: ThisEffect,
  ConfigForm: ThisConfigForm,
  /* The effect, in the owner's words: what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: () => `Choose words in the post and pin a note under them: THIS, an arrow, and up to ${THIS_WORDS.most} characters of your own. The note names nobody, but the Lens shows who played it. If the author edits the words out, the note moves to the bottom and quotes them.`,
  lasts: () => 'No limit',
  setNote: 'A set one waits for a quote whose own words hold its phrase.',
  logPlay: (config) => {
    const { phrase, words } = config as Partial<ThisConfig>;
    return `It pointed at “${phrase ?? ''}” and wrote “THIS${words ? ` ${words}` : ''}”.`;
  },
};
