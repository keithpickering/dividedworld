/** The builder's tests of what the cover tells the effect (status.ts). */
import { act, renderHook } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { keyOf, moved, setCount, useCount, useMoved } from './status.ts';

describe('what the cover says', () => {
  test('a count by play, gone when the cover is', () => {
    const { result } = renderHook(() => useCount('one'));
    expect(result.current).toBeNull();
    act(() => { setCount('one', { placed: 2, of: 12 }); setCount('two', { placed: 9, of: 24 }); });
    expect(result.current).toEqual({ placed: 2, of: 12 });
    act(() => { setCount('one', null); });
    expect(result.current).toBeNull();
  });

  test('each moment counts apart from the live puzzle and from another play\'s moment', () => {
    expect(new Set([keyOf('one', false), keyOf('one', true), keyOf('two', false), keyOf('two', true)]).size).toBe(4);
  });

  test('a reader of a count that has gone is told of no more', () => {
    const { unmount } = renderHook(() => useCount('gone'));
    unmount();
    const read = vi.spyOn(Map.prototype, 'get');
    setCount('another', { placed: 1, of: 12 });
    const asked = read.mock.calls.map(([k]) => k as unknown);
    read.mockRestore();
    setCount('another', null);
    expect(asked).toContain('another');
    expect(asked).not.toContain('gone');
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
