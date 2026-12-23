/**
 * The pieces a live rewind brought back that stand outside a post's content area or over it (`EffectProps.brought`): one store for each row. The row's parts put their elements in as they draw them (the fold
 * bar, thread/FoldBar.tsx; the covers' hosts, thread/cover.tsx; the fill layers, thread/fill.tsx) and `PostEffects` reads them out for the rewind's own effect. The store is the row's and never a
 * post's, so a post shown in two places has each row's own elements; `FoldedRow` provides it. Everything is put and read in layout effects, so what is drawn into an element is there in the
 * frame the element is. Engine code: it names no card and no instance.
 */
import { createContext, createElement, useContext, useLayoutEffect, useState, type ReactNode } from 'react';
import type { BroughtPiece } from './types.ts';

/** A piece a part of the row holds. Of one kind, the lowest `rank` is the outermost and the one handed out. */
export interface BroughtEntry { readonly rank: number; readonly piece: BroughtPiece }

export interface BroughtStore {
  /** Keep `entry` under `id`, one object for each part that holds a piece, or take `id`'s away with null. */
  put(id: object, entry: BroughtEntry | null): void;
  /** At most one piece of each kind, the outermost, and no fill beside a cover. The same array for as long as the pieces are the same. */
  get(): readonly BroughtPiece[];
  subscribe(listener: () => void): () => void;
}

/** In the order they are listed. */
const KINDS: readonly BroughtPiece['kind'][] = ['bar', 'cover', 'fill', 'view'];
const NONE: readonly BroughtPiece[] = Object.freeze([]);

const samePiece = (a: BroughtPiece, b: BroughtPiece | undefined): boolean => b !== undefined && a.kind === b.kind && a.over === b.over && a.line === b.line && a.shut === b.shut;
const sameEntry = (a: BroughtEntry, b: BroughtEntry): boolean => a.rank === b.rank && samePiece(a.piece, b.piece);

export function createBroughtStore(): BroughtStore {
  const entries = new Map<object, BroughtEntry>();
  const listeners = new Set<() => void>();
  let pieces = NONE;
  const read = (): readonly BroughtPiece[] => {
    const outermost = new Map<BroughtPiece['kind'], BroughtEntry>();
    for (const e of entries.values()) if (e.rank < (outermost.get(e.piece.kind)?.rank ?? Infinity)) outermost.set(e.piece.kind, e);
    if (outermost.has('cover')) outermost.delete('fill');
    return KINDS.flatMap((kind) => { const e = outermost.get(kind); return e ? [e.piece] : []; });
  };
  return {
    put(id, entry) {
      const was = entries.get(id);
      if (entry === null ? was === undefined : was !== undefined && sameEntry(was, entry)) return;
      if (entry === null) entries.delete(id); else entries.set(id, entry);
      const next = read();
      if (next.length === pieces.length && next.every((p, i) => samePiece(p, pieces[i]))) return;
      pieces = next.length === 0 ? NONE : next;
      for (const l of [...listeners]) l();
    },
    get: () => pieces,
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

/** The row's store; null where a post is drawn with no row of its own. */
export const BroughtCtx = createContext<BroughtStore | null>(null);

export const useBroughtStore = (): BroughtStore | null => useContext(BroughtCtx);

/** Keep one part's piece in the row's store while `over` is in the page. */
export function useBroughtPiece(kind: BroughtPiece['kind'], rank: number, over: HTMLElement | null, line: HTMLElement | null, shut: boolean): void {
  const store = useBroughtStore();
  const [id] = useState(() => ({}));
  useLayoutEffect(() => { store?.put(id, over === null ? null : { rank, piece: { kind, over, line, shut } }); }, [store, id, kind, rank, over, line, shut]);
  /* Apart from the effect above, so a change replaces the entry in one step and is never a removal and an addition. */
  useLayoutEffect(() => () => { store?.put(id, null); }, [store, id]);
}

/** The `over` of a cover or a fill, drawn inside its host or layer: the piece is in the row's store for as long as this is drawn. */
export function BroughtOver({ kind, rank }: { readonly kind: 'cover' | 'fill'; readonly rank: number }): ReactNode {
  const [over, setOver] = useState<HTMLElement | null>(null);
  useBroughtPiece(kind, rank, over, null, true);
  return createElement('span', { ref: setOver, className: 'kb-brought-over' });
}

/**
 * A row's pieces for the rewind's effect: undefined for any other effect (`store` undefined), an empty list where the post has no row (null), else the store's, followed from a layout effect so that
 * what the effect draws into a piece is in the same frame as the piece. No other effect is drawn again when they change.
 */
export function useBrought(store: BroughtStore | null | undefined): readonly BroughtPiece[] | undefined {
  const [pieces, setPieces] = useState(() => store?.get() ?? NONE);
  useLayoutEffect(() => {
    if (!store) return undefined;
    const read = () => setPieces(store.get());
    read();
    const off = store.subscribe(read);
    return () => { off(); setPieces(NONE); };
  }, [store]);
  return store === undefined ? undefined : pieces;
}
