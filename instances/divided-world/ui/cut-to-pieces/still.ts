/** Stub for the acceptance tests (docs/plans/2026-12-28-cut-to-pieces-plan.md, Task 2): types and signatures only. */
export const MOST_PX = 8_000_000;

export interface Still {
  /** The copy that goes behind piece `n`'s outline: a new element of `cell` plus `pad` on every side, showing the row there. */
  piece(n: number): HTMLElement;
}

export function stillOf(row: HTMLElement, how: { readonly wide: number; readonly tall: number; readonly cols: number; readonly rows: number; readonly pad: number }): Still {
  void row; void how;
  throw new Error('not built');
}
