/**
 * Acceptance: the timing of a wait (docs/plans/2026-12-30-glass-loading-plan.md, Task 1). Held on a fake clock: the two
 * constants, the flag's read in the tests, and `useShown`, read at each commit.
 */
import { act, cleanup, renderHook } from '@testing-library/react';
import { useLayoutEffect } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { CORNER_KEEP_MS, WAIT_SHOW_MS, useShown, waitsLit } from './wait.ts';

beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'] }); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

const tick = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

type Times = { readonly after?: number; readonly keep?: number };

/** `useShown` with every committed pair of what it was given and what it gave. */
function shown(on: boolean, times?: Times) {
  const commits: [boolean, boolean][] = [];
  const hook = renderHook((is: boolean) => {
    const value = useShown(is, times);
    useLayoutEffect(() => { commits.push([is, value]); });
    return value;
  }, { initialProps: on });
  return {
    commits,
    now: () => hook.result.current,
    /** Sets `on` and gives what the first commit with it said. */
    set: (is: boolean) => {
      const from = commits.length;
      hook.rerender(is);
      return commits[from]![1];
    },
    unmount: hook.unmount,
  };
}

test('the two waits are 150 and 400 ms, and the flag is lit in the tests', () => {
  expect(WAIT_SHOW_MS).toBe(150);
  expect(CORNER_KEEP_MS).toBe(400);
  expect(waitsLit()).toBe(true);
});

describe('useShown', () => {
  test('is never true at 149 ms, is true at 150, and is false in the render in which on ends', () => {
    const s = shown(true);
    tick(149);
    expect(s.commits.some(([, value]) => value)).toBe(false);
    tick(1);
    expect(s.now()).toBe(true);
    expect(s.set(false)).toBe(false);
  });

  test('counts the 150 ms from the new start when on ends and starts again', () => {
    const s = shown(true);
    tick(100);
    s.set(false);
    s.set(true);
    tick(149);
    expect(s.now()).toBe(false);
    tick(1);
    expect(s.now()).toBe(true);
  });

  test('with keep 400, on ending at 200 ms leaves it true until 550', () => {
    const s = shown(true, { keep: 400 });
    tick(150);
    expect(s.now()).toBe(true);
    tick(50);
    expect(s.set(false)).toBe(true);
    tick(349);
    expect(s.now()).toBe(true);
    tick(1);
    expect(s.now()).toBe(false);
  });

  test('with keep 400, on ending at 700 ms makes it false at once', () => {
    const s = shown(true, { keep: 400 });
    tick(150);
    expect(s.now()).toBe(true);
    tick(550);
    expect(s.set(false)).toBe(false);
  });

  test('with keep 400, on ending at 200 ms and starting at 300 keeps it true without a break', () => {
    const s = shown(true, { keep: 400 });
    tick(150);
    const from = s.commits.length;
    tick(50);
    s.set(false);
    tick(100);
    s.set(true);
    tick(300);
    expect(s.now()).toBe(true);
    expect(s.commits.slice(from).every(([, value]) => value)).toBe(true);
    expect(s.set(false)).toBe(false);
  });

  test('with keep 400, on ending at 100 ms is never true, and a longer on still is', () => {
    const s = shown(true, { keep: 400 });
    tick(100);
    s.set(false);
    tick(1000);
    expect(s.commits.some(([, value]) => value)).toBe(false);
    s.set(true);
    tick(150);
    expect(s.now()).toBe(true);
  });

  test('with after 0, is true in the first render that has on', () => {
    const s = shown(false, { after: 0 });
    expect(s.now()).toBe(false);
    expect(s.set(true)).toBe(true);
  });

  test('unmounted with a timer out, says nothing and throws nothing', () => {
    const error = vi.spyOn(console, 'error');
    const warn = vi.spyOn(console, 'warn');
    for (const [times, before] of [[undefined, 100], [{ keep: 400 }, 200]] as const) {
      const s = shown(true, times);
      tick(before);
      if (times) s.set(false);
      s.unmount();
      tick(1000);
    }
    expect(error).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });
});
