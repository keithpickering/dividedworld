/**
 * Gabe's holiday snap as one loadable piece (docs/plans/2026-12-20-guide-polaroid-plan.md, Task 3): the sprite's shapes and raster, the Polaroid
 * and its stylesheet, together. asides.tsx loads this on demand, so none of it is in the first load of the board: only the Strategy Guide's
 * page and the welcome page ask for it.
 */
import type { ReactElement } from 'react';
import gabeBeach from './gabe-beach@3x.png?pixel-art';
import { Polaroid } from './Polaroid.tsx';

export default function GabeBeach(): ReactElement {
  return <Polaroid art={gabeBeach} />;
}
