/**
 * A press's wait on the glass (docs/plans/2026-12-30-glass-loading-design.md, sections 2 and 2.7): the swap that puts the meter in the
 * place of a tile's words or a button's icon, what a control that is not a GlassButton says of its wait, and the group of buttons that
 * share one write, where the one pressed is `busy` and the rest are `held`.
 */
import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { swapAfter, useShown } from '../wait.ts';
import { Spinner } from './Spinner.tsx';

/** Its children and the meter in one grid cell, so nothing changes size as the one gives way to the other (parts.css). Each child is an element: bare words have no box to fade. */
export function WaitSwap({ on, className, children }: { readonly on: boolean; readonly className?: string; readonly children?: ReactNode }): ReactNode {
  const shown = useShown(on, { after: swapAfter() });
  return <span className={`kb-wait-swap${className ? ` ${className}` : ''}`} data-kb-waiting={shown ? '' : undefined}>{children}<Spinner /></span>;
}

export interface Press<K extends string> {
  /** The key whose work is out, or null. */
  readonly out: K | null;
  /** Runs `work` for `key` and gives true when it settles, or does nothing and gives false while one is out. A rejection is passed on. */
  readonly run: (key: K, work: () => Promise<unknown>) => Promise<boolean>;
  /** What to spread on the button of that key. */
  readonly of: (key: K) => { readonly busy: boolean; readonly held: boolean };
}

/** The waits of a group that shares one write. It is the group's own, not a row's: a row that goes as its press lands would leave the rest held. */
export function usePress<K extends string>(): Press<K> {
  const [out, setOut] = useState<K | null>(null);
  /* The guard is a ref, since a second press in the same tick comes before the state is drawn. */
  const taken = useRef(false);
  const run = useCallback(async (key: K, work: () => Promise<unknown>) => {
    if (taken.current) return false;
    taken.current = true;
    setOut(key);
    try {
      await work();
      return true;
    } finally {
      taken.current = false;
      setOut(null);
    }
  }, []);
  return useMemo(() => ({ out, run, of: (key) => ({ busy: out === key, held: out !== null && out !== key }) }), [out, run]);
}

/** What a control or a region that is not a GlassButton says of its wait. `busy` wins over `held`. */
export function waitAttrs(busy: boolean, held = false): { readonly 'aria-busy'?: true; readonly 'aria-disabled'?: true; readonly 'data-kb-wait-held'?: '' } {
  if (busy) return { 'aria-busy': true };
  return held ? { 'aria-disabled': true, 'data-kb-wait-held': '' } : {};
}
