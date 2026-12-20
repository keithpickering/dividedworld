/**
 * The slot a post gives its moment's plate (thread/moment-slot-host.tsx): what `useMomentSlot` returns is the same from one render to the next, so the article's callback ref (made from it) is the
 * same too and React neither detaches nor reattaches it, which would tell the host twice (`frame(null)`, then `frame(el)`) and draw the host's reader again for each draw of a post.
 */
import { act, cleanup, render, renderHook } from '@testing-library/react';
import { useCallback, useState } from 'react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { MomentSlotHost, useMomentSlot } from './moment-slot-host.tsx';

afterEach(cleanup);

describe('the post\'s slot', () => {
  test('the hook gives the same slot on every render', () => {
    const { result, rerender } = renderHook(() => useMomentSlot());
    const first = result.current;
    rerender();
    expect(result.current).toBe(first);
  });

  test('drawing the post again, with its ref made as the post makes it, does not tell the slot\'s readers', () => {
    const told = vi.fn();
    let again: () => void = () => undefined;
    let host: ReturnType<typeof useMomentSlot>['host'] | null = null;
    function Harness() {
      const slot = useMomentSlot();
      host = slot.host;
      const [, setN] = useState(0);
      again = () => setN((n) => n + 1);
      const articleRef = useCallback((el: HTMLElement | null) => { slot.frame(el); }, [slot]);
      return <MomentSlotHost host={slot.host}><article ref={articleRef} /></MomentSlotHost>;
    }
    render(<Harness />);
    /* Subscribed after the mount: it is told of a change to the slot, and drawing the post again changes none. */
    const unsubscribe = host!.subscribe(told);
    act(() => again());
    act(() => again());
    unsubscribe();
    expect(told).not.toHaveBeenCalled();
  });

  test('a slot starts empty and keeping the page still, and says so to a reader who asks before any element arrives', () => {
    const { result } = renderHook(() => useMomentSlot());
    expect(result.current.host.get()).toEqual({ plate: null, frame: null, keep: true });
  });

  test('a reader is told of each element that arrives until it unsubscribes, and not after', () => {
    const { result } = renderHook(() => useMomentSlot());
    const told = vi.fn();
    const unsubscribe = result.current.host.subscribe(told);
    const plate = document.createElement('div');
    const frame = document.createElement('article');
    result.current.plate(plate);
    result.current.frame(frame);
    expect(told).toHaveBeenCalledTimes(2);
    expect(result.current.host.get()).toMatchObject({ plate, frame });
    unsubscribe();
    result.current.plate(null);
    expect(told).toHaveBeenCalledTimes(2);
    expect(result.current.host.get().plate).toBeNull();
  });
});
