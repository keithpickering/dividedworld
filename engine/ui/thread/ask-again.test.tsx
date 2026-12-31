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
    askAgain(first, 1000)();
    const between = failing('silent');
    const stop = askAgain(between);
    await wait(1);
    stop();
    const releases: (() => void)[] = [];
    const out = [vi.fn(() => new Promise<boolean>((resolve) => { releases.push(() => resolve(false)); })), vi.fn(() => new Promise<boolean>((_, reject) => { releases.push(() => reject(new ReadFailure('silent'))); }))];
    for (const ask of out) askAgain(ask)();
    for (const release of releases) release();
    await wait(GAP_RETRY_MAX_MS * 10);
    expect(first).not.toHaveBeenCalled();
    expect(between).toHaveBeenCalledTimes(1);
    for (const ask of out) expect(ask).toHaveBeenCalledTimes(1);
  });
});
