/**
 * A press's wait on the glass (docs/plans/2026-12-30-glass-loading-design.md, sections 2 and 2.7): the swap that puts the meter in the
 * place of a tile's words or a button's icon, what a control that is not a GlassButton says of its wait, and the group of buttons that
 * share one write, where the one pressed is `busy` and the rest are `held`.
 */
import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { useSwapShown, waitsLit } from '../wait.ts';
import { Spinner } from './Spinner.tsx';

/** Its children and the meter in one grid cell, so nothing changes size as the one gives way to the other (parts.css). Each child is an element: bare words have no box to fade. */
export function WaitSwap({ on, className, children }: { readonly on: boolean; readonly className?: string; readonly children?: ReactNode }): ReactNode {
  const shown = useSwapShown(on);
  return <span className={`kb-wait-swap${className ? ` ${className}` : ''}`} data-kb-waiting={shown ? '' : undefined}>{children}<Spinner /></span>;
}

/** A WaitSwap for a control that showed no meter before the flag: while the flag is dark its children stand alone, as they did. Goes back to WaitSwap at the lift. */
export function LitSwap(props: { readonly on: boolean; readonly className?: string; readonly children?: ReactNode }): ReactNode {
  return waitsLit() ? <WaitSwap {...props} /> : props.children;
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

/** How a group drew its wait before the flag: every button `disabled`; the one pressed busy and the `others` disabled; or every button `busy`. */
export type OldWait = 'disabled' | 'others' | 'busy';

/** What to spread on the GlassButton of `key` while `out` is the key whose work is out. `off` is a reason other than the wait to be disabled. Goes back to plain busy and held at the lift. */
export function waitOf<K extends string>(out: K | null, key: K, old: OldWait, off = false): { busy: boolean; held: boolean; disabled: boolean } {
  const mine = out === key;
  const other = out !== null && !mine;
  if (waitsLit()) return { busy: mine, held: other, disabled: off };
  if (old === 'disabled') return { busy: false, held: false, disabled: off || out !== null };
  if (old === 'others') return { busy: mine, held: false, disabled: off || other };
  return { busy: out !== null, held: false, disabled: off };
}

/** What a control or a region that is not a GlassButton says of its wait. `busy` wins over `held`. */
export function waitAttrs(busy: boolean, held = false): { readonly 'aria-busy'?: true; readonly 'aria-disabled'?: true; readonly 'data-kb-wait-held'?: '' } {
  if (busy) return { 'aria-busy': true };
  return held ? { 'aria-disabled': true, 'data-kb-wait-held': '' } : {};
}
