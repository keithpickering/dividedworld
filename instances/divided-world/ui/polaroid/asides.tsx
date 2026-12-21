/**
 * Divided World's guide asides (docs/plans/2026-12-20-guide-polaroid-plan.md, Task 3): the pictures the Strategy Guide's Markdown names with
 * `<!-- kayfabb:aside <name> -->` (guide/strategy-guide.md). The engine places them; this draws them and says what they show, in the guide's
 * words. `gabe-beach` is Gabe's holiday snap, the owner's sprite (`gabe-beach@3x.png`, three points to a sprite pixel) in a Polaroid: 389px
 * wide on the desktop, so its window is 357px, and 259px on a phone, so its window is about 238px, two points to a pixel.
 */
import type { GuideAside } from '../../../../engine/ui/types.ts';
import gabeBeach from './gabe-beach@3x.png?pixel-art';
import { Polaroid } from './Polaroid.tsx';

export const guideAsides: Readonly<Record<string, GuideAside>> = Object.freeze({
  'gabe-beach': {
    draw: <Polaroid art={gabeBeach} />,
    alt: 'Pixel art of Gabe lounging in an inner tube off a tropical beach, sweating and raising a pink cocktail.',
    width: { desktop: 389, phone: 259 },
  },
});
