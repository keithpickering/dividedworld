/** Stub for the acceptance tests (docs/plans/2026-12-28-cut-to-pieces-plan.md, Task 1): types and signatures only. */

export const PIECES = [12, 24, 48] as const;
export type Count = (typeof PIECES)[number];
export const TALLEST = 560;      // px: the most of a post that is cut
export const SHORTEST = 240;     // px: the least the picture stands
export const LEAST_SIDE = 44;    // px: a finger's piece
export const SNAP = 0.22;        // of a piece's shorter side: how near its place a piece clicks in
export const GLIMPSE_MS = 800, SLICE_MS = 800, BURST_MS = 800;

export interface Size { readonly w: number; readonly h: number }
export interface Grid { readonly cols: number; readonly rows: number }
export interface Kept extends Grid {
  readonly seed: number;
  /** By piece (row times cols, plus column): its cell's top left as shares of the picture's width and height, or null once in place. */
  readonly at: readonly (readonly [number, number] | null)[];
}
export type Kind = 'corner' | 'edge' | 'inner';
/** A side: 0 flat, 1 a tab, -1 a hole; `off` is how far its middle is nudged along the side, as a share of the side. */
export interface Side { readonly cut: -1 | 0 | 1; readonly off: number }
export interface Sides { readonly top: Side; readonly right: Side; readonly bottom: Side; readonly left: Side }

export function pictureTall(_post: Size, _count: Count): number {
  throw new Error('not built');
}
export function gridFor(_picture: Size, _count: Count): Grid {
  throw new Error('not built');
}
export function deal(_picture: Size, _count: Count, _random: () => number): Kept {
  throw new Error('not built');
}
export function parseKept(_raw: unknown, _count: Count): Kept | null {
  throw new Error('not built');
}
export function kindOf(_grid: Grid, _piece: number): Kind {
  throw new Error('not built');
}
export function sidesOf(_kept: Kept, _piece: number): Sides {
  throw new Error('not built');
}
export function heapOf(_kept: Kept): readonly number[] {
  throw new Error('not built');
}
export function drop(_kept: Kept, _piece: number, _at: readonly [number, number], _picture: Size): Kept {
  throw new Error('not built');
}
export function placed(_kept: Kept): number {
  throw new Error('not built');
}
export function solved(_kept: Kept): boolean {
  throw new Error('not built');
}
export function outline(_cell: Size, _sides: Sides, _pad: number): string {
  throw new Error('not built');
}
