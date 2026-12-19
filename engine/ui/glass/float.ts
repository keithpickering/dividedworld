/**
 * The floating bands' spring (docs/plans/2026-12-18-floating-bands-plan.md, Task 1): the pure model. A scroll nudges a piece's offset from
 * its slot by the distance scrolled, up to a reach; a damped spring steps it home. Imports nothing, so it loads under plain node.
 * `offset` is px, positive down; `velocity` is px per second.
 */
export interface FloatTuning { readonly stiffness: number; readonly damping: number; readonly reach: number }
export interface FloatState { readonly offset: number; readonly velocity: number }

export const FLOAT_AT_REST: FloatState = { offset: 0, velocity: 0 };

/** A long frame (a backgrounded tab, a stall) is taken as at most this long, so the spring never explodes. */
const LONGEST_MS = 64;
/** The spring is integrated in steps of at most this long, which keeps it stable at any stiffness. */
const SUBSTEP_MS = 8;

const clamp = (x: number, reach: number): number => Math.max(-reach, Math.min(reach, x));

/** A scroll of `dy` px (positive down) holds the piece back by that much, up to the reach; a jump of more than `view` nudges nothing. */
export function floatNudge(s: FloatState, dy: number, t: FloatTuning, view: number): FloatState {
  if (!(Math.abs(dy) <= view)) return s; // a jump, or a scroll that read as NaN
  return { offset: clamp(s.offset + dy, t.reach), velocity: s.velocity };
}

/** Steps the spring `ms` forward (at most 64). A stiffness of 0 or less is no float at all. */
export function floatStep(s: FloatState, ms: number, t: FloatTuning): FloatState {
  if (!(t.stiffness > 0)) return FLOAT_AT_REST; // also a NaN stiffness
  const c = 2 * t.damping * Math.sqrt(t.stiffness);
  let { offset, velocity } = s;
  for (let left = Math.min(ms, LONGEST_MS); left > 0; left -= SUBSTEP_MS) {
    const dt = Math.min(left, SUBSTEP_MS) / 1000;
    velocity += (-t.stiffness * offset - c * velocity) * dt;
    offset = clamp(offset + velocity * dt, t.reach);
  }
  return { offset, velocity };
}

/** Whether the piece is home and still enough to stop stepping it. */
export function floatResting(s: FloatState): boolean {
  return Math.abs(s.offset) < 0.05 && Math.abs(s.velocity) < 1;
}
