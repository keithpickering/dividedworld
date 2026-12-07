/**
 * Which of a post's effects are still moving its layout or its words, as the engine holds it (docs/plans/2026-12-06-deterministic-e2e-design.md, section 1). A card says it with
 * `EffectProps.settling`; this is the per-post store of those answers, kept by card, shaped like `obscure.ts`. While any card is busy the post's content area (the bordered box,
 * cards/body.ts) carries `data-kb-settling`, so a test waits on the page and not on a guessed pause. Nothing in play reads it.
 *
 * The mark is an attribute set straight from the store's subscription, never a render: a busy change re-renders no effect and no post.
 * The store is pure and holds no DOM; `markArea` is the one place that touches an element.
 */
import { useEffect } from 'react';
import { bodyOf } from './body.ts';

/** One post's busy cards, by key. */
export interface Settling {
  /** A card says it is busy (still moving the layout or the words) or done. The same answer again is no change and tells no one. */
  set(key: string, busy: boolean): void;
  /** Whether any card is busy now. */
  busy(): boolean;
  /** Hear every change in `busy()`; returns the way to stop. */
  subscribe(listener: () => void): () => void;
}

export function createSettling(): Settling {
  const busy = new Set<string>();
  const listeners = new Set<() => void>();
  return {
    set(key, on) {
      const was = busy.size > 0;
      if (on === busy.has(key)) return;
      if (on) busy.add(key); else busy.delete(key);
      if (was !== busy.size > 0) for (const l of [...listeners]) l();
    },
    busy: () => busy.size > 0,
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  };
}

/** The attribute a content area carries while any of its stores has a busy card. */
export const SETTLING_MARK = 'data-kb-settling';

/* The stores now busy for each content area: a moment drawn inside a post's body has a store of its own, and the area is marked while any of them is busy. */
const busyOf = new WeakMap<Element, Set<Settling>>();

/** Mark `area` while `store` has a busy card; returns the way to stop, which takes this store's part of the mark away. */
export function markArea(area: Element, store: Settling): () => void {
  const sync = () => {
    let held = busyOf.get(area);
    if (!held) { held = new Set(); busyOf.set(area, held); }
    if (store.busy()) held.add(store); else held.delete(store);
    area.toggleAttribute(SETTLING_MARK, held.size > 0);
  };
  sync();
  const stop = store.subscribe(sync);
  return () => { stop(); const held = busyOf.get(area); held?.delete(store); area.toggleAttribute(SETTLING_MARK, (held?.size ?? 0) > 0); };
}

/** The mark for the content area `node` is drawn in (the nearest, `bodyOf`), kept while `node` and `store` stay; no area, no mark. Sets an attribute and renders nothing. */
export function useSettlingMark(node: Element | null, store: Settling | undefined): void {
  useEffect(() => {
    const area = node && store ? bodyOf(node) : null;
    return area && store ? markArea(area, store) : undefined;
  }, [node, store]);
}
