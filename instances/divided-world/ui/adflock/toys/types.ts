/**
 * What an ad's toy is given (docs/plans/2026-12-19-adflock-toys-design.md, section 5): the ad's own options (`toy`, narrowed
 * to its kind), the ad, the screen's motion and random, whether it is drawn in a version's still, and the two ways it reaches
 * the window around it. A toy draws its stage in the place of the ad's art and keeps its own state in the page's memory;
 * nothing a toy does is sent or saved.
 */
import type { ReactNode } from 'react';
import type { Ad, Toy } from '../ads.ts';

export interface ToyProps<T extends Toy> {
  readonly toy: T;
  readonly ad: Ad;
  /** Motion is reduced: a toy that moves holds still, or moves in no steps, and takes as long as it did. */
  readonly reduced: boolean;
  /** The screen's random (or a moment's seeded one): a toy never draws on anything else. Stable across renders. */
  readonly random: () => number;
  /** Drawn in a version's still: no clock runs, nothing animates. */
  readonly still: boolean;
  /** Opens another ad; a toy's spawn spends none of the load's spawns. Stable across renders. */
  spawn(): void;
  /**
   * Relabels and redirects the window's call to action; `null` gives the window back its own (the ad's words, opening
   * another ad). The toy owns the restore: it calls `setCta(null)` when it gives the call to action back, and the window
   * does it too when the toy goes. Stable across renders.
   */
  setCta(c: { words: string; press(): void } | null): void;
  /**
   * Sends `draw` flying out of the window and off the page from the box `from` (viewport px), on the lid's arc, drawn on the effect's air layer, which nothing clips; the effect removes it when the arc is done.
   * It flies toward `dir` (1 right, -1 left): the way the toy breaks out (#2122). Only a toy that leaves the window (the Wiggler) asks; a gallery or test that gives none shows no flight. Stable across renders.
   */
  launch?(from: DOMRect, draw: ReactNode, dir: 1 | -1): void;
}
