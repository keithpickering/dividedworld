/**
 * The player of an entrance's fills (docs/plans/2026-12-15-glass-entrances-design.md; the plan's Task 5). `enterScreen` (enter.ts) returns the
 * fills of the entrance it starts, each a tick due `at` milliseconds after the entrance began; `playFills` asks the caller's `play` for each of them
 * by one chain of timers, a single timer pending at a time, against `performance.now()` from the moment it is called (the entrance's start).
 *
 * A tick is asked for within `FILL_LATE_MS` of its time or not at all: a page whose main thread was busy has the ticks it missed dropped, never
 * played late and bunched, and the chain goes on with the ones still ahead. The chain ends with the entrance, however it ended (its last beat, a
 * press or a key, a stop; `ended` settles) and at the returned stop, which a screen's effect calls when it unmounts. A brief entrance and Off
 * return no fills, so nothing is scheduled. A late batch's fills (`enterScreen`'s `onLate`, enter.ts) are a chain of their own: the caller calls `playFills`
 * again for them, from the batch's landing, against the same `ended`, so they are under the same gap and end with the entrance.
 */
import type { Entering } from './enter.ts';
import type { EntranceFill } from './entrance.ts';
import { FILL_LATE_MS } from './cues.ts';

/** Starts the chain for `entering`'s fills, asking `play` for each at its time. Returns the stop (idempotent). */
export function playFills(entering: Pick<Entering, 'fills' | 'ended'>, play: (fill: EntranceFill) => void): () => void {
  const fills = entering.fills;
  if (fills.length === 0) return () => {};
  const start = performance.now();
  let next = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };
  const tick = () => {
    timer = undefined;
    const now = performance.now() - start;
    /* Every tick now due, in order: one that is too late is dropped, and two at one moment both sound. */
    while (next < fills.length && fills[next]!.at <= now) {
      const fill = fills[next++]!;
      if (now - fill.at <= FILL_LATE_MS) play(fill);
    }
    if (next < fills.length) timer = setTimeout(tick, fills[next]!.at - (performance.now() - start));
  };
  timer = setTimeout(tick, fills[0]!.at);
  void entering.ended.then(stop);
  return stop;
}
