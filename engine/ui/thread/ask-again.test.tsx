import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ReadFailure } from '../data/api.ts';
import { askAgain, GAP_FILL_MS, GAP_RETRY_MAX_MS } from './ask-again.ts';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const failing = (...kinds: readonly ('silent' | 'offline' | 'server')[]) => {
  let n = 0;
  return vi.fn(async (): Promise<boolean> => { throw new ReadFailure(kinds[Math.min(n++, kinds.length - 1)]!); });
};

describe('askAgain', () => {
  test('asks at once, or after the wait given, and an answer ends it', async () => {
    const now = vi.fn(async () => true);
    askAgain(now);
    expect(now).toHaveBeenCalledTimes(1);
    const later = vi.fn(async () => true);
    askAgain(later, 1000);
    await wait(999);
    expect(later).not.toHaveBeenCalled();
    await wait(1);
    expect(later).toHaveBeenCalledTimes(1);
    await wait(GAP_RETRY_MAX_MS * 4);
    expect(now).toHaveBeenCalledTimes(1);
    expect(later).toHaveBeenCalledTimes(1);
  });

  test('a read that got no answer is asked again after waits that double up to the longest', async () => {
    const ask = failing('silent');
    askAgain(ask);
    let asked = 1;
    for (const gap of [GAP_FILL_MS, GAP_FILL_MS * 2, GAP_FILL_MS * 4, GAP_FILL_MS * 8, GAP_FILL_MS * 16, GAP_RETRY_MAX_MS, GAP_RETRY_MAX_MS]) {
      await wait(gap - 1);
      expect(ask).toHaveBeenCalledTimes(asked);
      await wait(1);
      expect(ask).toHaveBeenCalledTimes(++asked);
    }
  });

  test('three refusals in a row end it, a failure of the page\'s own code among them', async () => {
    const refused = failing('server');
    const broken = vi.fn(async (): Promise<boolean> => { throw new TypeError('no'); });
    askAgain(refused);
    askAgain(broken);
    await wait(GAP_RETRY_MAX_MS * 10);
    expect(refused).toHaveBeenCalledTimes(3);
    expect(broken).toHaveBeenCalledTimes(3);
  });

  test.each(['silent', 'offline'] as const)('only refusals in a row are counted: one that got no answer (%s) between them starts the count again', async (kind) => {
    const ask = failing('server', 'server', kind, 'server', 'server', 'server');
    askAgain(ask);
    await wait(GAP_RETRY_MAX_MS * 20);
    expect(ask).toHaveBeenCalledTimes(6);
  });

  test('an answer that is not yet what is wanted is asked for again, and starts the count of refusals again', async () => {
    let n = 0;
    const ask = vi.fn(async () => { if (++n === 3) return false; throw new ReadFailure('server'); });
    askAgain(ask);
    await wait(GAP_RETRY_MAX_MS * 20);
    expect(ask).toHaveBeenCalledTimes(6);
  });

  test('stopped, it asks no more: before the first ask, between two, and with one out', async () => {
    const first = failing('silent');
    askAgain(first, 1000).stop();
    const between = failing('silent');
    const { stop } = askAgain(between);
    await wait(1);
    stop();
    const releases: (() => void)[] = [];
    const out = [vi.fn(() => new Promise<boolean>((resolve) => { releases.push(() => resolve(false)); })), vi.fn(() => new Promise<boolean>((_, reject) => { releases.push(() => reject(new ReadFailure('silent'))); }))];
    for (const ask of out) askAgain(ask).stop();
    for (const release of releases) release();
    await wait(GAP_RETRY_MAX_MS * 10);
    expect(first).not.toHaveBeenCalled();
    expect(between).toHaveBeenCalledTimes(1);
    for (const ask of out) expect(ask).toHaveBeenCalledTimes(1);
  });

  describe('a read that was left', () => {
    /** One the server has refused three times: left at GAP_FILL_MS * 3. */
    const leave = async (ask: () => Promise<boolean>) => {
      const onLeft = vi.fn();
      const asking = askAgain(ask, 0, onLeft);
      await wait(GAP_FILL_MS * 3 - 1);
      expect(onLeft).not.toHaveBeenCalled();
      await wait(1);
      expect(onLeft).toHaveBeenCalledTimes(1);
      return { asking, onLeft };
    };

    test('`again` asks at once and starts the count and the waits again; `onLeft` hears each time it is left', async () => {
      const ask = failing('server');
      const { asking, onLeft } = await leave(ask);
      asking.again();
      expect(ask).toHaveBeenCalledTimes(4);
      asking.again();
      expect(ask).toHaveBeenCalledTimes(4);
      await wait(GAP_FILL_MS);
      expect(ask).toHaveBeenCalledTimes(5);
      await wait(GAP_RETRY_MAX_MS * 10);
      expect(ask).toHaveBeenCalledTimes(6);
      expect(onLeft).toHaveBeenCalledTimes(2);
    });

    test('`once` asks one time, no sooner than the next wait, and calls before then make no more', async () => {
      const ask = failing('server');
      const { asking } = await leave(ask);
      asking.once();
      asking.once();
      await wait(GAP_FILL_MS * 4 - 1);
      expect(ask).toHaveBeenCalledTimes(3);
      await wait(1);
      expect(ask).toHaveBeenCalledTimes(4);
      await wait(GAP_RETRY_MAX_MS * 10);
      expect(ask).toHaveBeenCalledTimes(4);
      /* The wait is over already: at once. */
      asking.once();
      await wait(0);
      expect(ask).toHaveBeenCalledTimes(5);
    });

    test('`once` with no answer goes on as any read that never reached the server', async () => {
      const ask = failing('server', 'server', 'server', 'silent');
      const { asking } = await leave(ask);
      asking.once();
      await wait(GAP_RETRY_MAX_MS * 6);
      expect(ask.mock.calls.length).toBeGreaterThan(6);
      asking.stop();
    });

    test('stopped, neither asks', async () => {
      const ask = failing('server');
      const { asking } = await leave(ask);
      asking.stop();
      asking.again();
      asking.once();
      await wait(GAP_RETRY_MAX_MS * 4);
      expect(ask).toHaveBeenCalledTimes(3);
    });
  });

  test('`again` before a read is left makes no ask of its own, and the refusals before it no longer count', async () => {
    const ask = failing('server');
    const asking = askAgain(ask);
    await wait(GAP_FILL_MS);
    expect(ask).toHaveBeenCalledTimes(2);
    asking.again();
    asking.once();
    expect(ask).toHaveBeenCalledTimes(2);
    await wait(GAP_RETRY_MAX_MS * 10);
    expect(ask).toHaveBeenCalledTimes(5);
  });

  test('answered, neither asks again', async () => {
    const ask = vi.fn(async () => true);
    const asking = askAgain(ask);
    await wait(1);
    asking.again();
    asking.once();
    await wait(GAP_RETRY_MAX_MS * 4);
    expect(ask).toHaveBeenCalledTimes(1);
  });
});
