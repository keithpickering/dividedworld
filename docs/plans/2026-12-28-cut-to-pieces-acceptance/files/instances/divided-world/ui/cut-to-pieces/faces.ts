/** Stub for the acceptance tests (docs/plans/2026-12-28-cut-to-pieces-plan.md, Task 2): types and signatures only. */
import type { Face } from './words.ts';

export function facesOf(row: HTMLElement, how: { readonly wide: number; readonly tall: number; readonly cols: number; readonly rows: number }): readonly Face[] {
  void row; void how;
  throw new Error('not built');
}
