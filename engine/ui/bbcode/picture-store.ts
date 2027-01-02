/**
 * What this visit has been told of pictures, one store for each backend (docs/plans/2027-01-01-picture-descriptions-plan.md, Task 5). Pictures mounted together are asked about in one call. A description is
 * kept and never asked again; a picture with none, or an ask that failed, is asked again only by a mount a minute or more later, since a fresh post's picture is described within a minute or two. Nothing is
 * retried by itself and no timer is kept.
 */
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { useKayfaIfAny } from '../context.tsx';
import type { KayfaApi } from '../data/api.ts';
import type { PictureWords } from '../../system/pictures.ts';

const AGAIN_AFTER = 60_000;

interface Store {
  subscribe(listener: () => void): () => void;
  /** Counts the answers, for a reader of several addresses. */
  version(): number;
  get(address: string): PictureWords | null;
  want(addresses: readonly string[]): void;
}

const stores = new WeakMap<KayfaApi, Store>();

function createStore(api: KayfaApi): Store {
  const told = new Map<string, PictureWords>();
  /* When an address was last answered with nothing. */
  const missed = new Map<string, number>();
  const asking = new Set<string>();
  const listeners = new Set<() => void>();
  let queued: string[] = [];
  let version = 0;

  const ask = async () => {
    const addresses = queued;
    queued = [];
    /* A description is a nicety: a failed ask leaves today's words and says nothing. */
    const rows = await Promise.resolve().then(() => api.pictureWords(addresses)).catch(() => []);
    for (const row of rows) told.set(row.address, { description: row.description, motion: row.motion, words: row.words });
    for (const address of addresses) {
      asking.delete(address);
      if (!told.has(address)) missed.set(address, api.now());
    }
    if (rows.length === 0) return;
    keepFromCopies();
    version++;
    for (const listener of [...listeners]) listener();
  };

  return {
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    version: () => version,
    get: (address) => told.get(address) ?? null,
    want(addresses) {
      for (const address of addresses) {
        if (!/^https:/i.test(address) || told.has(address) || asking.has(address)) continue;
        const last = missed.get(address);
        if (last !== undefined && api.now() - last < AGAIN_AFTER) continue;
        asking.add(address);
        if (queued.push(address) === 1) queueMicrotask(() => { void ask(); });
      }
    },
  };
}

const copyKept = new WeakSet<Document>();

/** A description never enters a copy. The browser writes a picture's alt into what it copies or drags, so each described one takes its plain alt back for that moment. */
function keepFromCopies(): void {
  if (typeof document === 'undefined' || copyKept.has(document)) return;
  copyKept.add(document);
  const plain = () => {
    // One that is plain already was made so by an event just before this, which gives its description back.
    const told = Array.from(document.querySelectorAll<HTMLImageElement>('img[data-kb-plain-alt]')).filter((img) => img.alt !== img.dataset['kbPlainAlt']);
    const swapped = told.map((img) => {
      const alt = img.alt;
      img.alt = img.dataset['kbPlainAlt']!;
      return [img, alt] as const;
    });
    if (swapped.length > 0) setTimeout(() => { for (const [img, alt] of swapped) img.alt = alt; }, 0);
  };
  for (const kind of ['copy', 'cut', 'dragstart']) document.addEventListener(kind, plain, true);
}

/** The store of the backend around this part, or null where a post's words are drawn with none. */
function useStore(): Store | null {
  const api = useKayfaIfAny()?.api;
  if (!api) return null;
  let store = stores.get(api);
  if (!store) stores.set(api, (store = createStore(api)));
  return store;
}

const unheard = () => () => {};

/** What a machine says of one picture, once told; null asks nothing and says nothing. */
export function usePictureWords(address: string | null): PictureWords | null {
  const store = useStore();
  const read = () => (address === null ? null : store?.get(address) ?? null);
  const told = useSyncExternalStore(store?.subscribe ?? unheard, read, read);
  useEffect(() => { if (address !== null) store?.want([address]); }, [store, address]);
  return told;
}

/** The same for several: `asked` is the addresses to ask about, one to a line; what is already told of any address is read by the function given back. */
export function usePicturesWords(asked: string): (address: string) => PictureWords | null {
  const store = useStore();
  const version = () => store?.version() ?? 0;
  const at = useSyncExternalStore(store?.subscribe ?? unheard, version, version);
  useEffect(() => { if (asked !== '') store?.want(asked.split('\n')); }, [store, asked]);
  return useCallback((address: string) => store?.get(address) ?? null, [store, at]);
}
