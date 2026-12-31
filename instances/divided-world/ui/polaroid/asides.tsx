/**
 * Divided World's guide asides (docs/plans/2026-12-20-guide-polaroid-plan.md, Task 3): the pictures the Strategy Guide's Markdown and the welcome
 * letter name with `<!-- kayfabb:aside <name> -->` (guide/strategy-guide.md, onboarding.ts). The engine places them; this draws them and says what they show, in the guide's
 * words. `gabe-beach` is Gabe's holiday snap, the owner's sprite (`gabe-beach@3x.png`, three points to a sprite pixel) in a Polaroid: 389px
 * wide on the desktop, so its window is 357px, and 259px on a phone, so its window is about 238px, two points to a pixel.
 *
 * The sprite's shapes are about 80 KB, so the picture is a chunk of its own (GabeBeach.tsx), not part of the board's first load. The guide's
 * route and the welcome's await `preloadGuide` beside their own chunks (web/src/App.tsx), so the picture is drawn with the page's first render; a box of its
 * proportions holds its place only where nothing preloaded it (a story, a test).
 */
import { Suspense } from 'react';
import { lazyScreen } from '../../../../engine/ui/glass-docs.ts';
import type { GuideAside } from '../../../../engine/ui/types.ts';

const gabeBeach = lazyScreen(() => import('./GabeBeach.tsx'));

/** Fetches what the guide's asides draw; `GuideUi.preload`. */
export const preloadGuide = (): Promise<unknown> => gabeBeach.preload();

export const guideAsides: Readonly<Record<string, GuideAside>> = Object.freeze({
  'gabe-beach': {
    draw: (
      <Suspense fallback={<div style={{ aspectRatio: '389 / 435' }} />}>
        <gabeBeach.Component />
      </Suspense>
    ),
    alt: 'Pixel art of Gabe lounging in an inner tube off a tropical beach, sweating and raising a pink cocktail.',
    width: { desktop: 389, phone: 259 },
  },
});
