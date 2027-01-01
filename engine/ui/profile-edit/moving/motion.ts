/** Stub for Task 3 of docs/plans/2027-01-01-moving-avatars-plan.md: the types, with answers that are wrong. The build replaces it. */
import type { Split, SplitFrame } from './split.ts';

export type Motion =
  | { readonly kind: 'still' }
  | { readonly kind: 'held'; readonly why: string }
  | { readonly kind: 'moves'; readonly width: number; readonly height: number; readonly frames: readonly SplitFrame[]; readonly keep: readonly { readonly index: number; readonly ms: number }[] };

export function planMotion(_fileBytes: number, _split: Split): Motion {
  return { kind: 'still' };
}

export function flashes(_frames: readonly { readonly ms: number; readonly cells: Uint8ClampedArray }[]): boolean {
  return false;
}
