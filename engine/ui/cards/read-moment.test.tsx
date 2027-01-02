/** The Lens store's `readMoment` when whoever asked gives up (the glass-loading plan, Task 9): a read that never answers is not joined again. */
import { renderHook } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import type { PlayMoment } from '../data/api.ts';
import { useLensStore } from './Lens.tsx';

const MOMENT = { recorded: true } as unknown as PlayMoment;
/* Outside a provider the store is the document's one, so each case reads a play of its own. */
function world() {
  const { result: { current: store } } = renderHook(() => useLensStore());
  const lands: ((m: PlayMoment | null) => void)[] = [];
  const load = vi.fn(() => new Promise<PlayMoment | null>((land) => { lands.push(land); }));
  return { store, lands, load };
}

test('a read given up is asked for afresh, by the one who asked and by one who joined it', async () => {
  const { store, load } = world();
  const asked = new AbortController();
  const joined = new AbortController();
  void store.readMoment('a', load, asked.signal);
  void store.readMoment('a', load, joined.signal);
  expect(load).toHaveBeenCalledTimes(1);
  joined.abort();
  void store.readMoment('a', load);
  expect(load).toHaveBeenCalledTimes(2);
  /* The first one's own end finds a newer read on its way, and leaves it. */
  asked.abort();
  void store.readMoment('a', load);
  expect(load).toHaveBeenCalledTimes(2);
});

test('an answer that comes after it was given up is kept, and does not lose the read on its way', async () => {
  const { store, lands, load } = world();
  const asked = new AbortController();
  const first = store.readMoment('b', load, asked.signal);
  asked.abort();
  const second = store.readMoment('b', load);
  lands[0]!(MOMENT);
  await first;
  expect(store.kept('b')).toBe(MOMENT);
  lands[1]!(MOMENT);
  await second;
  await store.readMoment('b', load);
  expect(load).toHaveBeenCalledTimes(2);
});

test('a refusal that comes after it was given up leaves the newer read to be joined', async () => {
  const { store, load } = world();
  const asked = new AbortController();
  let refuse!: (e: Error) => void;
  const first = store.readMoment('c', () => new Promise((_, no) => { refuse = no; }), asked.signal);
  asked.abort();
  void store.readMoment('c', load);
  refuse(new Error('late'));
  await expect(first).rejects.toThrow('late');
  void store.readMoment('c', load);
  expect(load).toHaveBeenCalledTimes(1);
});
