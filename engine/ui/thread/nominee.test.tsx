/**
 * A landed nomination's band names its nominee by the public names of the debuted staff (`staffNames`), read once for a page and only where the page holds a `nameSuccessor`. Until they are
 * read it says no sentence: neither the stand-in words, which may be false of a debuted persona, nor the key. Left unread, it says that the next Boss was named, and not who.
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

  /** The thread open on the nomination with the server refusing the names, until they are left unread. */
  async function refused() {
    const fake = world();
    const move = nominate(fake);
    const names = await fake.staffNames();
    const spy = vi.spyOn(fake, 'staffNames').mockRejectedValue(new ReadFailure('server'));
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const view = await open(fake, move);
    await waitFor(() => expect(bands(view.container)).toHaveLength(1));
    await longWait();
    expect(spy).toHaveBeenCalledTimes(3);
    return { fake, spy, view, names };
  }

  test('names left unread are said to be of the next Boss and no one, and are asked for again when the channels join again (#2990)', async () => {
    const { fake, spy, view, names } = await refused();
    expect(bands(view.container)[0]).toContain('Named the next Boss.');
    let answer = () => {};
    spy.mockClear();
    spy.mockImplementation(() => new Promise((resolve) => { answer = () => resolve(names); }));
    await act(async () => { fake.broadcast.rejoin(); });
    await wait(50);
    expect(spy).toHaveBeenCalledTimes(1);
    /* Asked for again, the words stand until the name takes their place. */
    expect(bands(view.container)[0]).toContain('Named the next Boss.');
    await act(async () => { answer(); });
    await wait(50);
    expect(bands(view.container)[0]).toContain(SAID);
    expect(bands(view.container)[0]).not.toContain('Named the next Boss.');
  });

  test('a read the server refuses is asked for three times and no more, and the key is never shown', async () => {
    const { view } = await refused();
    expect(bands(view.container)[0]).not.toMatch(/introduced|zz-next-boss/u);
  });

  test('the server refusing still after a join is asked three times more, and no more until the next', async () => {
    const { fake, spy } = await refused();
    for (const asked of [6, 9]) {
      await act(async () => { fake.broadcast.rejoin(); });
      await longWait();
      expect(spy).toHaveBeenCalledTimes(asked);
    }
  });

  test('names already read are not read again on a join', async () => {
    const fake = world();
    const move = nominate(fake);
    const spy = vi.spyOn(fake, 'staffNames');
    const view = await open(fake, move);
    await waitFor(() => expect(bands(view.container)[0]).toContain(SAID));
    await act(async () => { fake.broadcast.rejoin(); });
    await settle();
    expect(spy).toHaveBeenCalledTimes(1);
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
    /* Still asked for: no sentence yet. */
    expect(bands(view.container)[0]).not.toMatch(/Named|introduced|zz-next-boss/u);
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

  test('a nomination that lands while the page is open has the names read then', async () => {
    const fake = world();
    const bundle = { id: '00000000-0000-4000-8000-00000000b002', name: 'The handover' };
    const spy = vi.spyOn(fake, 'staffNames');
    const first = fake.seed.move('director', { board: 'general', name: 'Toast Palace', bundle });
    const view = await open(fake, first);
    await waitFor(() => expect(bands(view.container)).toHaveLength(1));
    await settle();
    expect(spy).not.toHaveBeenCalled();
    nominate(fake, bundle);
    await act(async () => { fake.broadcast.rejoin(); });
    await waitFor(() => expect(bands(view.container).some((b) => b.includes(SAID))).toBe(true));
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
