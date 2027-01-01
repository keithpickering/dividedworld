/** Stub for Task 3 of docs/plans/2027-01-01-moving-avatars-plan.md: the types, and a split that finds every file still. The build replaces it. */
export interface SplitFrame {
  readonly x: number; readonly y: number; readonly width: number; readonly height: number; readonly ms: number;
  readonly after: 'keep' | 'clear' | 'restore';
  readonly over: boolean;
  readonly file: Uint8Array;
  readonly type: string;
}

export type Split =
  | { readonly kind: 'still' }
  | { readonly kind: 'broken' }
  | { readonly kind: 'moves'; readonly width: number; readonly height: number; readonly frames: readonly SplitFrame[] };

export function splitMoving(_bytes: Uint8Array): Split {
  return { kind: 'still' };
}
