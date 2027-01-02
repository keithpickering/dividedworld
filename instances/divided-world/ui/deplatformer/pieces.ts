/** Stub for the acceptance tests (docs/plans/2027-01-01-deplatformer-plan.md, Task 5): types and signatures only. */

/** A part of the row in px, and the words that show in it. */
export interface Piece { readonly x: number; readonly y: number; readonly w: number; readonly h: number; readonly said: string }

export function piecesOf(row: HTMLElement): readonly Piece[] {
  void row;
  throw new Error('not built');
}
