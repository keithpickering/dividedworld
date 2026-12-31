/** Stub: a press's wait (docs/plans/2026-12-30-glass-loading-plan.md, Task 5). Not built. */
import type { ReactNode } from 'react';

export function WaitSwap(_p: { readonly on: boolean; readonly className?: string; readonly children?: ReactNode }): ReactNode {
  throw new Error('not built');
}

export interface Press<K extends string> {
  /** The key whose work is out, or null. */
  readonly out: K | null;
  /** Runs `work` for `key` and gives true when it settles, or does nothing and gives false while one is out. A rejection is passed on. */
  readonly run: (key: K, work: () => Promise<unknown>) => Promise<boolean>;
  /** What to spread on the button of that key. */
  readonly of: (key: K) => { readonly busy: boolean; readonly held: boolean };
}

export function usePress<K extends string>(): Press<K> {
  throw new Error('not built');
}

/** What a control or a region that is not a GlassButton says of its wait. `busy` wins over `held`. */
export function waitAttrs(_busy: boolean, _held?: boolean): { readonly 'aria-busy'?: true; readonly 'aria-disabled'?: true; readonly 'data-kb-wait-held'?: '' } {
  throw new Error('not built');
}
