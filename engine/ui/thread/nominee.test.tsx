/**
 * A landed nomination's band names its nominee by the public names of the debuted staff (`staffNames`), read once for a page and only where the page holds a `nameSuccessor`. Until they are
 * read it says no sentence: neither the stand-in words, which may be false of a debuted persona, nor the key.
 */
import { act, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ReadFailure } from '../data/api.ts';
import type { Fake } from '../data/fake.ts';
import { LoadedThread } from '../loaded.tsx';
import { buildWorld, renderIn } from '../test-world.tsx';
import { GAP_RETRY_MAX_MS } from './Thread.tsx';

beforeEach(() => localStorage.clear());
afterEach(() => { vi.useRealTimers(); });

const KEY = 'zz-next-boss';
function world() {
  const fake = buildWorld();
  fake.seed.staff('director', 'The Director', 'boss');
  fake.seed.staff(KEY, 'Grand Toaster', 'mod', { debuted: true });
  fake.signInAs(fake.seed.account('nominee-player'));
  return fake;
}
const nominate = (fake: Fake, bundle?: { id: string; name: string }) => fake.seed.move('director', { board: '', name: '', lasting: { kind: 'nameSuccessor', params: { boss: KEY } }, ...(bundle ? { bundle } : {}) });
const open = async (fake: Fake, move: string) => {
  const thread = (await fake.movesNow([move]))[0]!.thread;
  return renderIn(fake, <LoadedThread thread={thread} />, { path: `/t/${thread}` });
};
const bands = (h: HTMLElement) => [...h.querySelectorAll<HTMLElement>('[data-kb-move]')].map((b) => b.textContent!.replace(/\s+/gu, ' ').trim());
const settle = () => act(() => new Promise<void>((resolve) => { setTimeout(resolve, 80); }));
const SAID = 'Named Grand Toaster as the next Boss.';

describe('the nominee in a thread', () => {
  test('until the names are read the band says neither the stand-in words nor the key, nor a lone full stop', async () => {
    const fake = world();
    const move = nominate(fake);
    const spy = vi.spyOn(fake, 'staffNames').mockReturnValue(new Promise(() => {}));
    const view = await open(fake, move);
    await waitFor(() => expect(spy).toHaveBeenCalled());
    await settle();
    expect(bands(view.container)).toHaveLength(1);
    expect(bands(view.container)[0]).not.toMatch(/Named|introduced|zz-next-boss/u);
    expect([...view.container.querySelectorAll('[data-kb-move] *')].filter((e) => e.textContent === '.')).toEqual([]);
  });

  test('a read that failed is asked again, and the name is said', async () => {
    const fake = world();
    const move = nominate(fake);
    const spy = vi.spyOn(fake, 'staffNames').mockRejectedValueOnce(new Error('refused'));
    const view = await open(fake, move);
    await waitFor(() => expect(bands(view.container)[0]).toContain(SAID), { timeout: 6000 });
    expect(spy).toHaveBeenCalledTimes(2);
  }, 10_000);

  const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
  /* A step at a time, so what each step renders runs before the next. */
  const longWait = async () => { for (let i = 0; i < 20; i++) await wait(GAP_RETRY_MAX_MS / 2); };

  test('a read the server refuses is asked for three times and no more, and the key is never shown', async () => {
    const fake = world();
    const move = nominate(fake);
    const spy = vi.spyOn(fake, 'staffNames').mockRejectedValue(new ReadFailure('server'));
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const view = await open(fake, move);
    await waitFor(() => expect(bands(view.container)).toHaveLength(1));
    await longWait();
    expect(spy).toHaveBeenCalledTimes(3);
    expect(bands(view.container)[0]).not.toMatch(/Named|introduced|zz-next-boss/u);
  });

  test('a read that never reached the server is asked for until it does, and the name is said', async () => {
    const fake = world();
    const move = nominate(fake);
    const spy = vi.spyOn(fake, 'staffNames').mockRejectedValue(new ReadFailure('silent'));
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const view = await open(fake, move);
    await waitFor(() => expect(bands(view.container)).toHaveLength(1));
    await longWait();
    expect(spy.mock.calls.length).toBeGreaterThan(8);
    spy.mockRestore();
    await wait(GAP_RETRY_MAX_MS + 50);
    expect(bands(view.container)[0]).toContain(SAID);
  });

  test('a page with two nominations reads the names once', async () => {
    const fake = world();
    const bundle = { id: '00000000-0000-4000-8000-00000000b001', name: 'The handover' };
    const spy = vi.spyOn(fake, 'staffNames');
    const first = nominate(fake, bundle);
    nominate(fake, bundle);
    const view = await open(fake, first);
    await waitFor(() => expect(bands(view.container).filter((b) => b.includes(SAID))).toHaveLength(2));
    await settle();
    expect(spy).toHaveBeenCalledTimes(1);
  });

  test('a page with no nomination never reads them', async () => {
    const fake = world();
    const move = fake.seed.move('director', { board: 'general', name: 'Toast Palace' });
    const spy = vi.spyOn(fake, 'staffNames');
    const view = await open(fake, move);
    await waitFor(() => expect(bands(view.container)).toHaveLength(1));
    await settle();
    expect(spy).not.toHaveBeenCalled();
  });
});
