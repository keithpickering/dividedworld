/** Stub for Task 1 of docs/plans/2027-01-01-moving-avatars-plan.md: the names and types, with answers that are wrong. The build replaces it. */
export const MOVING: {
  readonly frames: number; readonly ms: number; readonly shortest: number;
  readonly square: { readonly side: number; readonly bytes: number };
  readonly portrait: { readonly width: readonly [number, number]; readonly ratio: readonly [number, number]; readonly bytes: number };
} = { frames: 0, ms: 0, shortest: 0, square: { side: 0, bytes: 0 }, portrait: { width: [0, 0], ratio: [0, 0], bytes: 0 } };

export function movesName(name: string): string {
  return name;
}

export function movingOf(_address: string | null): string | null {
  return null;
}

export function readMoving(_bytes: Uint8Array):
  | { readonly ok: true; readonly value: { readonly width: number; readonly height: number; readonly frames: number; readonly ms: number } }
  | { readonly ok: false; readonly why: string } {
  return { ok: false, why: 'not built' };
}
