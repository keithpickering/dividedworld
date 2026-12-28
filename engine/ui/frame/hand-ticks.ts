/**
 * The ticks of the hand's deal (docs/plans/2026-12-19-hand-sounds-design.md, the deal ticks; the plan's Task 5). Each card leaves the hand button (or gathers back
 * into it) on a delay from motion.ts `stagger`, in seconds and ascending; `handTicks` turns those delays into the `fill.text` ticks the drawer's layout effect plays
 * through `playFills`: one tick for a card, on its beat, and none for a card whose beat is less than `TICK_GAP_MS` after the last tick's, so a hand of sixty kinds
 * ticks at most 18 times in a deal and an ordinary hand ticks for every card. The first card always ticks. A tick's `step` is its own place in the list, counted
 * 0, 1, 2, 3, 0, ..., so the cue map's four ticks take turns whatever cards were passed over; its `entrant` is the card's index into `delays`, and its time is the
 * delay in whole milliseconds. Every tick is at the level a fill has at its loudest.
 *
 * It is pure and leaves its argument alone. Engine code: it names no card and no instance.
 */
import type { EntranceFill } from '../glass/entrance.ts';

/** The least time between two ticks of a deal, in milliseconds. */
export const TICK_GAP_MS = 24 as const;

/** The ticks of a deal from its cards' delays, in SECONDS, ascending (motion.ts `stagger`). */
export function handTicks(delays: readonly number[]): readonly EntranceFill[] {
  const ticks: EntranceFill[] = [];
  delays.forEach((delay, entrant) => {
    const at = Math.round(delay * 1000);
    const last = ticks[ticks.length - 1];
    if (last && at - last.at < TICK_GAP_MS) return;
    ticks.push({ entrant, at, kind: 'text', level: 1, step: ticks.length % 4 });
  });
  return ticks;
}
