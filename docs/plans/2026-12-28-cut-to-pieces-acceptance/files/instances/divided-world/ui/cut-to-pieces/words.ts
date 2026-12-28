/** Stub for the acceptance tests (docs/plans/2026-12-28-cut-to-pieces-plan.md, Task 1): types and signatures only. */
import type { Kept } from './puzzle.ts';

/** What shows on one piece, read off the post (Task 2 fills it). */
export interface Face { readonly reads: readonly string[]; readonly shows: readonly string[]; readonly covered: boolean; readonly panel: boolean }
export type Key = 'left' | 'right' | 'up' | 'down' | 'go' | 'back';
/** `at`: the piece the reader is on, or null before the first. `spot`: the spot it is held over, or null while it lies. */
export interface Walk { readonly at: number | null; readonly spot: number | null }
export const START: Walk = { at: null, spot: null };
export type Did = 'moved' | 'lifted' | 'back' | 'dropped' | 'clicked' | 'solved';

export function opening(_kept: Kept): string {
  throw new Error('not built');
}
export function shapeOf(_kept: Kept, _piece: number): string {
  throw new Error('not built');
}
export function faceWords(_face: Face): string {
  throw new Error('not built');
}
export function spotWords(_kept: Kept, _spot: number, _faces: readonly Face[]): string {
  throw new Error('not built');
}
export function press(_kept: Kept, _walk: Walk, _key: Key, _faces: readonly Face[]): { readonly kept: Kept; readonly walk: Walk; readonly said: string; readonly did: Did } {
  throw new Error('not built');
}
