/**
 * The slot a thread post gives a moment's plate (docs/plans/2026-12-19-moment-plate-plan.md, Task 3; cards/moment-slot.tsx). The post holds two elements the slot is made of, the div the plate is portaled into and
 * the article the edge is marked on, and both arrive after the post's first render, as refs. They are held here and not in the post's own state, so the post's words are not drawn again for them (a long post is drawn
 * once, `Thread.test.tsx`): the post gives this host its children, which are the same elements as before, and only what reads the slot is drawn again, which is a moment's frame, when there is one.
 */
import { useCallback, useMemo, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { MomentSlotCtx } from '../cards/moment-slot.tsx';

type Slot = NonNullable<React.ContextType<typeof MomentSlotCtx>>;

interface Elements {
  readonly subscribe: (listener: () => void) => () => void;
  readonly get: () => Slot;
  readonly plate: (el: HTMLElement | null) => void;
  readonly frame: (el: HTMLElement | null) => void;
}

function elements(): Elements {
  const listeners = new Set<() => void>();
  let slot: Slot = { plate: null, frame: null, keep: true };
  const set = (next: Partial<Slot>) => {
    slot = { ...slot, ...next };
    for (const l of listeners) l();
  };
  return {
    subscribe: (listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    get: () => slot,
    plate: (el) => { if (slot.plate !== el) set({ plate: el }); },
    frame: (el) => { if (slot.frame !== el) set({ frame: el }); },
  };
}

/** The elements of a post's slot: `plate` goes on the div the plate is portaled into, `frame` on the article, `host` wraps what holds them. */
export function useMomentSlot(): { readonly plate: Elements['plate']; readonly frame: Elements['frame']; readonly host: Elements } {
  const kept = useRef<Elements | null>(null);
  kept.current ??= elements();
  const host = kept.current;
  const plate = useCallback((el: HTMLElement | null) => host.plate(el), [host]);
  const frame = useCallback((el: HTMLElement | null) => host.frame(el), [host]);
  /* The same object on each render, so a ref made from it is the same too: React detaches and reattaches a ref callback that changes, which would tell the host twice for every draw of the post. */
  return useMemo(() => ({ plate, frame, host }), [plate, frame, host]);
}

/** Gives the post's slot to the moment's frame in its children; it is drawn again when an element of the slot changes, and its children are not. */
export function MomentSlotHost({ host, children }: { readonly host: Elements; readonly children: ReactNode }) {
  const slot = useSyncExternalStore(host.subscribe, host.get, host.get);
  return <MomentSlotCtx.Provider value={slot}>{children}</MomentSlotCtx.Provider>;
}
