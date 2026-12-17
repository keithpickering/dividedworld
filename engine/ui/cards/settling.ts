/**
 * Which of a post's effects are still moving its layout or its words, as the engine holds it (docs/plans/2026-12-06-deterministic-e2e-design.md, section 1). A card says it with
 * `EffectProps.settling`; this is the per-post store of those answers, kept by card, shaped like `obscure.ts`. While any card is busy the post's content area (the bordered box,
 * cards/body.ts) carries `data-kb-settling`, so a test waits on the page and not on a guessed pause. Nothing in play reads it.
 * While any card's code is still loading (a busy key that begins with `LOAD_PREFIX`, Loading.tsx's ids) the same area also carries `data-kb-loading`, so a test can tell "busy because the
 * card's code has not arrived" from "busy because an arrived card is moving". Like the settling mark it is for tests and tooling only: nothing in play reads it.
 *
 * The mark is an attribute set straight from the store's subscription, never a render: a busy change re-renders no effect and no post.
 * The store is pure and holds no DOM; `markArea` is the one place that touches an element.
 */
import { useCallback, useEffect } from 'react';
import { areaOfRow, bodyOf } from './body.ts';

/** A busy key that begins with this is a card whose code is still loading (Loading.tsx's ids). */
export const LOAD_PREFIX = 'load:';
/** The attribute a content area carries while any store marking it has a loading key busy. */
export const LOADING_MARK = 'data-kb-loading';

/** One post's busy cards, by key. */
export interface Settling {
  /** A card says it is busy (still moving the layout or the words) or done. The same answer again is no change and tells no one. */
  set(key: string, busy: boolean): void;
  /** Whether any card is busy now. */
  busy(): boolean;
  /** Whether any busy key begins with `LOAD_PREFIX`. */
  loading(): boolean;
  /** Hear every change in `busy()` or in `loading()`; a set that changes neither tells no one. Returns the way to stop. */
  subscribe(listener: () => void): () => void;
}

export function createSettling(): Settling {
  const busy = new Set<string>();
  let loads = 0;
  const listeners = new Set<() => void>();
  return {
    set(key, on) {
      if (on === busy.has(key)) return;
      const wasBusy = busy.size > 0;
      const wasLoading = loads > 0;
      const load = key.startsWith(LOAD_PREFIX);
      if (on) { busy.add(key); if (load) loads += 1; } else { busy.delete(key); if (load) loads -= 1; }
      if (wasBusy !== busy.size > 0 || wasLoading !== loads > 0) for (const l of [...listeners]) l();
    },
    busy: () => busy.size > 0,
    loading: () => loads > 0,
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  };
}

/** The attribute a content area carries while any of its stores has a busy card. */
export const SETTLING_MARK = 'data-kb-settling';

/* The stores now busy, and the stores now loading, for each content area: a moment drawn inside a post's body has a store of its own, and the area is marked while any of them is busy (or loading). */
const busyOf = new WeakMap<Element, Set<Settling>>();
const loadingOf = new WeakMap<Element, Set<Settling>>();

function heldOf(map: WeakMap<Element, Set<Settling>>, area: Element): Set<Settling> {
  let held = map.get(area);
  if (!held) { held = new Set(); map.set(area, held); }
  return held;
}

/** Mark `area` while `store` has a busy card, and with `LOADING_MARK` while it has a loading one; returns the way to stop, which takes this store's part of both marks away. */
export function markArea(area: Element, store: Settling): () => void {
  const apply = () => {
    area.toggleAttribute(SETTLING_MARK, (busyOf.get(area)?.size ?? 0) > 0);
    area.toggleAttribute(LOADING_MARK, (loadingOf.get(area)?.size ?? 0) > 0);
  };
  const sync = () => {
    const busy = heldOf(busyOf, area); const loading = heldOf(loadingOf, area);
    if (store.busy()) busy.add(store); else busy.delete(store);
    if (store.loading()) loading.add(store); else loading.delete(store);
    apply();
  };
  sync();
  const stop = store.subscribe(sync);
  return () => { stop(); busyOf.get(area)?.delete(store); loadingOf.get(area)?.delete(store); apply(); };
}

/**
 * Mark the content area that is a direct child of `root` (the grid, `areaOfRow`: a nested ORIGIN box's area lies deeper and is that box's own, so it is never marked here) while `store` is busy, finding it when the mark is set and again whenever the tree under `root` changes while busy, so an area
 * that is not there yet is marked when it arrives and a replaced one leaves no stale mark. Nothing that is not a content area is ever marked. Returns the way to stop.
 */
export function markAreaIn(root: HTMLElement, store: Settling): () => void {
  let marked: { area: Element; stop: () => void } | null = null;
  let watch: MutationObserver | null = null;
  const sync = (): void => {
    const busy = store.busy();
    const area = busy ? areaOfRow(root) : null;
    if (marked && marked.area !== area) { marked.stop(); marked = null; }
    if (area && !marked) marked = { area, stop: markArea(area, store) };
    if (busy && !watch && typeof MutationObserver === 'function') { watch = new MutationObserver(sync); watch.observe(root, { childList: true }); }
    if (!busy && watch) { watch.disconnect(); watch = null; }
  };
  sync();
  const unsubscribe = store.subscribe(sync);
  return () => { unsubscribe(); watch?.disconnect(); watch = null; marked?.stop(); marked = null; };
}

/** The mark for the content area `node` is drawn in (the nearest, `bodyOf`), kept while `node` and `store` stay; no area, no mark. Sets an attribute and renders nothing. */
export function useSettlingMark(node: Element | null, store: Settling | undefined): void {
  useEffect(() => {
    const area = node && store ? bodyOf(node) : null;
    return area && store ? markArea(area, store) : undefined;
  }, [node, store]);
}

/**
 * A card's `settling`, bound to a post's store and the card (by reach and key: a layer above the post and the post's own may share a card key): stable for the pair, so an effect may list
 * it in its dependencies. The card's busy mark is cleared when its effect (or its cover) is gone, so a mark never outlives what said it. Saying it re-renders nothing: the store sets an attribute.
 */
export function useSettle(settles: Settling, key: string): (busy: boolean) => void {
  const settling = useCallback((busy: boolean) => { settles.set(key, busy); }, [settles, key]);
  useEffect(() => () => { settles.set(key, false); }, [settles, key]);
  return settling;
}
