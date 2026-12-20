/**
 * The Wiggler's model (docs/plans/2026-12-19-adflock-toys-plan.md, Task 7; design section 5.1): pure, with no DOM and no clock. A Wiggler is a frozen value and `press` and
 * `release` return the next one; `look` reads one at a time `now`, so the toy asks it each frame and a test asks it at any moment. His path is a line that folds at each wall
 * (`fold`) and the body is the head and four segments standing on it, each `SPACING` px behind the one before (`bodyAt`), which is how he bunches into a corner and walks back out.
 */

/** How long the head stays annoyed after a segment is let go, ms (a number to tune; the owner's "a few milliseconds"). */
export const ANNOYED_MS = 150;
/** The delay between one part turning red and the next, from the head down, ms. */
export const TURN_STEP_MS = 120;
/** One part's pulse, ms. */
export const PULSE_MS = 160;
/** How long he charges, ms. */
export const CHARGE_MS = 3000;
/** His body segments. */
export const SEGMENTS = 4;
/** The distance along his path between one part and the next, px at 2x. */
export const SPACING = 16;
/** His walk, px/s, and his charge. */
export const WALK = 40;
export const CHARGE = 120;

/** The turn is over, and the charge begins, this long after he went mad: the last segment is red at 480 ms and its pulse ends at 640. */
export const TURNING_MS = SEGMENTS * TURN_STEP_MS + PULSE_MS;

export type Color = 'yellow' | 'pink' | 'red';
export type Head = 'calm' | 'annoyed' | 'mad';
export type Phase = 'calm' | 'turning' | 'charging' | 'launched';

type Rest = 'yellow' | 'pink';
export interface Wiggler {
  /** Each segment's color at rest. */
  readonly rest: readonly Rest[];
  /** The segment held down now. */
  readonly held: number | null;
  /** The head is annoyed until this time (a release or a cancel sets it). */
  readonly annoyedUntil: number;
  /** When the fourth segment turned pink and he went mad, or null. */
  readonly madAt: number | null;
}
export interface Look { readonly head: Head; readonly segments: readonly Color[]; readonly phase: Phase; readonly pulsing: readonly number[] }
export interface Fold { readonly x: number; readonly facing: 1 | -1 }

const make = (w: Wiggler): Wiggler => Object.freeze({ ...w, rest: Object.freeze([...w.rest]) });

/** A fresh Wiggler: four yellow segments, nothing pressed, calm. */
export function wiggler(): Wiggler {
  return make({ rest: Array.from({ length: SEGMENTS }, (): Rest => 'yellow'), held: null, annoyedUntil: -Infinity, madAt: null });
}

const valid = (i: number): boolean => Number.isInteger(i) && i >= 0 && i < SEGMENTS;

/** Presses segment `i` (0 to 3): ignored once he is mad, while another is held, and for a segment he does not have. */
export function press(w: Wiggler, i: number, _now: number): Wiggler {
  if (w.madAt !== null || w.held !== null || !valid(i)) return w;
  return make({ ...w, held: i });
}

/** Releases segment `i`: the held segment toggles (yellow to pink, pink to yellow); any other cancels the press. Ignored once he is mad or when nothing is held. */
export function release(w: Wiggler, i: number, now: number): Wiggler {
  if (w.madAt !== null || w.held === null) return w;
  const annoyedUntil = now + ANNOYED_MS;
  if (i !== w.held) return make({ ...w, held: null, annoyedUntil });
  const rest = w.rest.map((c, k): Rest => (k === i ? (c === 'pink' ? 'yellow' : 'pink') : c));
  return make({ rest, held: null, annoyedUntil, madAt: rest.every((c) => c === 'pink') ? now : null });
}

/** What he looks like at `now`: the head, the four segments' colors, his phase and the parts pulsing (0 the head, 1 to 4 the segments, increasing). */
export function look(w: Wiggler, now: number): Look {
  const m = w.madAt;
  if (m === null || now < m) {
    const head: Head = w.held !== null || now < w.annoyedUntil ? 'annoyed' : 'calm';
    return { head, segments: w.rest.map((c, k): Color => (k === w.held ? 'red' : c)), phase: 'calm', pulsing: [] };
  }
  const t = now - m;
  const pulsing: number[] = [];
  for (let p = 0; p <= SEGMENTS; p++) if (t >= p * TURN_STEP_MS && t < p * TURN_STEP_MS + PULSE_MS) pulsing.push(p);
  const phase: Phase = t < TURNING_MS ? 'turning' : t < TURNING_MS + CHARGE_MS ? 'charging' : 'launched';
  return { head: 'mad', segments: w.rest.map((_, k): Color => (t >= (k + 1) * TURN_STEP_MS ? 'red' : 'pink')), phase, pulsing };
}

/** Where a point `s` px along his walk stands on a floor `length` px long: walking right from 0, turning at each end. */
export function fold(s: number, length: number): Fold {
  if (!(length > 0)) return { x: 0, facing: 1 };
  const r = ((s % (2 * length)) + 2 * length) % (2 * length);
  return r < length ? { x: r, facing: 1 } : { x: 2 * length - r, facing: -1 };
}

/** The head and the four segments, the head at `fold(s)` and segment `k` at `fold(s - k * SPACING)`. */
export function bodyAt(s: number, length: number): readonly Fold[] {
  return Array.from({ length: SEGMENTS + 1 }, (_, k) => fold(s - k * SPACING, length));
}
