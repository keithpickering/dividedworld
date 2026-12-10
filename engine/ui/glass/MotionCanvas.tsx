/**
 * Where a smoke's loop is drawn (the haze in motion plan, Tasks 7 and 8). Smoke.tsx draws this in place of its still masks once the loop plays
 * (glass/haze-motion.ts says `ready`): it is the seam the two later tasks fill.
 *
 * Task 6 gives it the one thing it must already do: stand in the smoke's box, over the ground, under the calm regions and the text (the composite order
 * is ground, layers, calm, content), fade in over the still masks beneath it (base.css, `kb-motion-in`), and say which surface it belongs to
 * (`data-kb-motion-canvas`) so a test can see that the switch happened. It draws nothing yet. Task 7 replaces its body for the base windows (Page and
 * MenuBar register their rect and recipe with the one full-window canvas); Task 8 replaces it for the windows over glass (a canvas of the window's own
 * size). Its props are what both need from the smoke: which surface, and the colors it draws each layer in (the recipe's, at the player's Smoke level).
 */
import type { GlassSurface, LayerColor } from '../types.ts';

export interface MotionCanvasProps {
  readonly surface: GlassSurface;
  /** The recipe's color and opacity for each layer, in the field's order, the opacity already scaled by the player's Smoke level. */
  readonly colors: readonly LayerColor[];
}

export function MotionCanvas({ surface }: MotionCanvasProps) {
  return <div className="kb-smoke-motion" data-kb-motion-canvas={surface} />;
}
