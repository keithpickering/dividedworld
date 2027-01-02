/**
 * Whether the page is narrow, as the stylesheets draw it, for the few places that draw different words by it (a date on a phone drops
 * its year; a post's marks are fewer in the narrow thread); whether the Lens is a sheet; and whether the device's main pointer is a
 * finger. Narrow is the room's answer (room.ts) while a watch keeps it, and the window's own media query where none does (a test's
 * document). A screen with no `matchMedia` is wide and its pointer is not coarse.
 */
import { useSyncExternalStore } from 'react';
import { NARROW, onRoom, watchedNarrow } from './room.ts';

/** The Lens is a sheet up to a tablet's width (64em, 1024px) and a dock at the right above it: below that the thread's column, narrowed by the dock, would be too narrow to read. */
const SHEET = '(max-width: 64em)';
/** A device whose main pointer is a finger, which usually has no keyboard. */
const COARSE = '(pointer: coarse)';
/* One query each for the page, however many posts ask it, with one listener behind every post's subscription; asked again only if the window's `matchMedia` is another. */
const queries = new Map<string, { readonly source: typeof globalThis.matchMedia; readonly list: MediaQueryList }>();
const watchers = new Map<string, Set<() => void>>();
const queryOf = (query: string): MediaQueryList | null => {
  const source = typeof globalThis.matchMedia === 'function' ? globalThis.matchMedia : null;
  if (!source) return null;
  const known = queries.get(query);
  if (known?.source === source) return known.list;
  const list = source(query);
  list.addEventListener?.('change', () => { for (const w of [...(watchers.get(query) ?? [])]) w(); });
  queries.set(query, { source, list });
  return list;
};
const watching = (query: string) => (changed: () => void) => {
  const set = watchers.get(query) ?? new Set<() => void>();
  watchers.set(query, set);
  set.add(changed);
  return () => { set.delete(changed); };
};
const watchQueryNarrow = watching(NARROW);
/* Both of what `useNarrow` may answer from, since a watch can start or stop after a caller subscribed. */
const watchNarrow = (changed: () => void) => {
  const offQuery = watchQueryNarrow(changed);
  const offRoom = onRoom(changed);
  return () => { offQuery(); offRoom(); };
};
const watchSheet = watching(SHEET);
const watchCoarse = watching(COARSE);
/** Whether the page is narrow, where a post is stacked (the root's `data-kb-room`). */
export const useNarrow = (): boolean => useSyncExternalStore(watchNarrow, () => watchedNarrow() ?? queryOf(NARROW)?.matches ?? false, () => false);
/** Whether the Lens is a sheet in this window (a tablet's width or less); a screen with no `matchMedia` is wide. */
export const useSheet = (): boolean => useSyncExternalStore(watchSheet, () => queryOf(SHEET)?.matches ?? false, () => false);
/** Whether the device's main pointer is a finger; a screen with no `matchMedia` is not coarse. */
export const useCoarse = (): boolean => useSyncExternalStore(watchCoarse, () => queryOf(COARSE)?.matches ?? false, () => false);
