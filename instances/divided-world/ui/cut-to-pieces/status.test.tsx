/** The builder's tests of what the cover tells the effect (status.ts). */
import { act, renderHook } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { moved, setCount, useCount, useMoved } from './status.ts';

describe('what the cover says', () => {
  test('a count by play, gone when the cover is', () => {
    const { result } = renderHook(() => useCount('one'));
    expect(result.current).toBeNull();
    act(() => { setCount('one', { placed: 2, of: 12 }); setCount('two', { placed: 9, of: 24 }); });
    expect(result.current).toEqual({ placed: 2, of: 12 });
    act(() => { setCount('one', null); });
    expect(result.current).toBeNull();
  });

  test('a piece moved is told to that play\'s listeners alone, and to none after they are gone', () => {
    const then = vi.fn();
    const { unmount } = renderHook(() => useMoved('one', then));
    moved('two');
    expect(then).not.toHaveBeenCalled();
    moved('one');
    expect(then).toHaveBeenCalledTimes(1);
    unmount();
    moved('one');
    expect(then).toHaveBeenCalledTimes(1);
  });
});
