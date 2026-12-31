/** The load of a card's code (effect-code.ts): asked for once more, quietly, where a connection dropped. */
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { loadTwice, RETRY_MS } from './effect-code.ts';

const dropped = new TypeError('Failed to fetch dynamically imported module: https://x.test/assets/Effect-abc.js');
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

test('a load that lands is asked for once', async () => {
  const load = vi.fn(async () => 'code');
  await expect(loadTwice(load)).resolves.toBe('code');
  expect(load).toHaveBeenCalledOnce();
});

test('a load that failed is asked for once more, after a moment', async () => {
  const load = vi.fn<() => Promise<string>>().mockRejectedValueOnce(dropped).mockResolvedValueOnce('code');
  const got = loadTwice(load);
  await vi.advanceTimersByTimeAsync(RETRY_MS - 1);
  expect(load).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(1);
  await expect(got).resolves.toBe('code');
  expect(load).toHaveBeenCalledTimes(2);
});

test('a second failure is the answer', async () => {
  const load = vi.fn(() => Promise.reject(dropped));
  const got = expect(loadTwice(load)).rejects.toBe(dropped);
  await vi.advanceTimersByTimeAsync(RETRY_MS * 5);
  await got;
  expect(load).toHaveBeenCalledTimes(2);
});

/* The bundler asks for a stylesheet once: after it failed, a second ask lands the script without its styles, and an obstacle drawn without them may cover nothing. */
test.each([['a stylesheet that did not arrive', new Error('Unable to preload CSS for /assets/Effect-abc.css')], ['code that ran and threw', new Error('no')]])('%s is not asked for again', async (_, error) => {
  const load = vi.fn(() => Promise.reject(error));
  const got = expect(loadTwice(load)).rejects.toBe(error);
  await vi.advanceTimersByTimeAsync(RETRY_MS * 5);
  expect(load).toHaveBeenCalledOnce();
  await got;
});
