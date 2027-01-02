/** Stub for Task 2 of docs/plans/2027-01-01-picture-descriptions-plan.md: the types and the limits, and a look that sees nothing. The build replaces it. */
export interface Look {
  readonly pictures: readonly { readonly type: string; readonly bytes: Uint8Array }[];
  readonly moving: null | { readonly frames: number; readonly ms: number };
  readonly decoded: number;
}

export const LOOK = { frames: 8, long: 760, stillLong: 300, canvas: 4_000_000, decoded: 50_000_000 } as const;

export async function lookAt(_bytes: Uint8Array, _type: string): Promise<Look> {
  return { pictures: [], moving: null, decoded: 0 };
}
