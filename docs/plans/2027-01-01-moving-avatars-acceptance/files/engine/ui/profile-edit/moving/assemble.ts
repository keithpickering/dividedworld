/** Stub for Task 3 of docs/plans/2027-01-01-moving-avatars-plan.md: the types, with answers that are wrong. The build replaces it. */
export interface Box { readonly x: number; readonly y: number; readonly width: number; readonly height: number }

export function changedBox(_before: Uint8ClampedArray, _after: Uint8ClampedArray, _width: number, _height: number): Box | null {
  return null;
}

export function assembleMoving(_animation: {
  readonly width: number; readonly height: number;
  readonly frames: readonly (Box & { readonly ms: number; readonly file: Uint8Array })[];
}): Uint8Array {
  return new Uint8Array(0);
}
