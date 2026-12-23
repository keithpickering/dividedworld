/**
 * The names a `moveThread` sentence needs and its params lack: the thread's title and the board it left, read once for a page (see `batchedRead`). Apart from move-words.ts so
 * that file stays pure, which the node runner tests.
 */
import { useEffect, useState } from 'react';
import type { MoveNames } from '../../system/moves.ts';
import { useKayfa } from '../context.tsx';
import type { BoardName, KayfaApi } from '../data/api.ts';
import { batchedRead } from './batched-read.ts';

/**
 * The title of the thread a `moveThread` moved and the board it left, read once for the move (`act` when it has landed, else the thread it will move): null until read, for another
 * kind, and when the thread cannot be read, so a sentence says "a thread" rather than guess.
 */
export function useMovedThread(kind: string, params: Readonly<Record<string, unknown>>, act: string | null | undefined, boards: readonly BoardName[]): Pick<MoveNames, 'thread' | 'source' | 'sourceId'> | null {
  const { api } = useKayfa();
  const thread = kind === 'moveThread' && typeof params['thread'] === 'string' ? params['thread'] : null;
  const key = thread === null ? null : `${act ?? ''}|${thread}`;
  /* The answer is kept with the move it was read for, so a sentence handed another move shows nothing of the one before while the next is read. */
  const [got, setGot] = useState<{ readonly key: string; readonly title: string; readonly left: string | null } | null>(null);
  useEffect(() => {
    if (thread === null || key === null) return;
    let live = true;
    setGot(null);
    void movedThreadNames(api, { thread, act: act ?? null }).then((r) => { if (live && r) setGot({ key, ...r }); });
    return () => { live = false; };
  }, [api, thread, act, key]);
  if (got === null || got.key !== key || got.title === '') return null;
  const left = got.left === null ? undefined : boards.find((b) => b.id === got.left)?.name;
  return { thread: got.title, ...(left !== undefined && got.left !== null ? { source: left, sourceId: got.left } : {}) };
}

const movedThreadNames = batchedRead<KayfaApi, { readonly thread: string; readonly act: string | null }, { readonly title: string; readonly left: string | null }>(
  (api, items) => api.moveThreadNames(items), (i) => i.act ?? i.thread);
