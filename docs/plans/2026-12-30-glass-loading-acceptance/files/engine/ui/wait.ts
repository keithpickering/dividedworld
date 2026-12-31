/** Stub: the waits' timing and the flag's one read (docs/plans/2026-12-30-glass-loading-plan.md, Task 1). Not built. */
import { createContext, type Context } from 'react';

export const WAIT_SHOW_MS: number = 0;
export const CORNER_KEEP_MS: number = 0;

/** Whether the plan's flag is lit here. */
export function waitsLit(): boolean {
  throw new Error('not built');
}

/** Whether links under it mark their own waits. False on the board. */
export const GlassWaits: Context<boolean> = createContext<boolean>(false);

/** True once `on` has been true for `after` ms without a break, then until `on` ends and `keep` ms have passed since it became true. */
export function useShown(_on: boolean, _times?: { readonly after?: number; readonly keep?: number }): boolean {
  throw new Error('not built');
}
