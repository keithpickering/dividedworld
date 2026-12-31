/** Jimmy Wails's entry in the screens' card list (`InstanceUi.cards`): its face and its rules in words. */
import { lazy } from 'react';
import type { CardUi } from '../../../../../engine/ui/cards/types.ts';
import { loadTwice } from '../../../../../engine/ui/cards/effect-code.ts';
import { jimmyWails } from '../../../cards/jimmy-wails.ts';
import type { Settings } from '../../../../../engine/rules/types.ts';
import jimmyWailsCanvas from './art.webp?url';
import jimmyWailsCanvas324 from './art-324.webp?url';
import jimmyWailsCanvas648 from './art-648.webp?url';
import jimmyWailsMark from './mark.svg?url';
import jimmyWailsArt from './art.json';
import { spanWords } from '../words.ts';
import { fractionWords, upperFirst } from '../../../../../engine/ui/copy-words.ts';

/*
 * Each card's effect loads the first time a post wears it, so the board's first script holds none of them; the engine's effect
 * slot draws one inside a Suspense whose fallback is the post's words (engine/ui/cards/Effects.tsx).
 */
const JimmyWailsEffect = lazy(() => loadTwice(() => import('../../../cards/jimmy-wails/Effect.tsx').then((m) => ({ default: m.JimmyWailsEffect }))));
const giftOverhead = (settings: Settings) => (settings.economy as Readonly<Record<string, unknown>>)[jimmyWails.drive!.overhead];

export const ui: CardUi = {
  key: 'jimmy-wails',
  Effect: JimmyWailsEffect,
  art: { color: '#2ee6ff', ink: '#03141a', canvas: jimmyWailsCanvas, canvasSet: [{ src: jimmyWailsCanvas324, width: 324 }, { src: jimmyWailsCanvas648, width: 648 }], mark: jimmyWailsMark, credit: jimmyWailsArt.credit, tagline: 'Put your sob story on a banner.' },
  summary: (settings: Settings) => `Puts a sob story on a donation banner under a post. Anyone can send its author Aura; ${fractionWords(Number(giftOverhead(settings)) / 100)} goes to overhead.`,
  status: 'A drive on this post',
  /* The effect, in the owner's words: what the card does, with every number read from its rules or the settings (docs/plans/2026-12-17-card-info-plan.md). */
  effect: (settings: Settings) => `Write a sob story for a donation banner under the post. Anyone can give through it as often as they like; ${fractionWords(Number(giftOverhead(settings)) / 100)} of each gift goes to overhead and the rest to the author. Every gift is public. The drive closes ${spanWords(jimmyWails.drive!.lasts)} after its latest appeal.`,
  lasts: () => `${upperFirst(spanWords(jimmyWails.drive!.lasts))} after the latest appeal`,
  max: `${jimmyWails.stack} per post, sharing one drive`,
  logPlay: (_config, { opened }) => (opened === undefined ? undefined : opened ? 'It opened a drive.' : 'It joined the drive.'),
};
