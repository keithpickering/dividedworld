/** `useShown` past the plan's acceptance (wait.acceptance.test.tsx): what it leaves behind when it goes. */
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { useShown } from './wait.ts';

beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); });
afterEach(() => { vi.useRealTimers(); });

test.each([['before it shows', 100], ['while it is kept', 200]])('unmounted %s, it leaves no timer', (_when, ms) => {
  const hook = renderHook(() => useShown(true, { keep: 400 }));
  act(() => { vi.advanceTimersByTime(ms); });
  expect(vi.getTimerCount()).toBe(1);
  hook.unmount();
  expect(vi.getTimerCount()).toBe(0);
});
