/**
 * Stub for the floating bands' acceptance pack (docs/plans/2026-12-18-floating-bands-plan.md, Task 1): the pure spring's names and
 * types, so the pack type-checks before the build. Every function throws; the build replaces this file.
 */
export interface FloatTuning { readonly stiffness: number; readonly damping: number; readonly reach: number }
export interface FloatState { readonly offset: number; readonly velocity: number }

export const FLOAT_AT_REST: FloatState = {
  get offset(): number { throw new Error('not built'); },
  get velocity(): number { throw new Error('not built'); },
};

export function floatNudge(_s: FloatState, _dy: number, _t: FloatTuning, _view: number): FloatState { throw new Error('not built'); }
export function floatStep(_s: FloatState, _ms: number, _t: FloatTuning): FloatState { throw new Error('not built'); }
export function floatResting(_s: FloatState): boolean { throw new Error('not built'); }
