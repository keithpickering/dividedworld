/**
 * The ticks of the hand's deal (docs/plans/2026-12-19-hand-sounds-plan.md, Task 5). A stub: it ticks nothing yet.
 */
import type { EntranceFill } from '../glass/entrance.ts';

/** The least time between two ticks of a deal, in milliseconds. */
export const TICK_GAP_MS = 24 as const;

/** The ticks of a deal from its cards' delays, in SECONDS, ascending (motion.ts `stagger`). */
export function handTicks(_delays: readonly number[]): readonly EntranceFill[] {
  return [];
}
