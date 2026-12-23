/**
 * The store of one row's brought-back pieces (brought.ts): which piece of each kind it hands out, that a cover leaves no fill beside it, that the list is the same array while its pieces are the same,
 * and that the hook a rewind's effect reads it through follows it.
 */
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createBroughtStore, useBrought } from './brought.ts';
import type { BroughtPiece } from './types.ts';

afterEach(cleanup);

const el = () => document.createElement('span');
const piece = (kind: BroughtPiece['kind'], over = el(), shut = true, line: HTMLElement | null = null): BroughtPiece => ({ kind, over, line, shut });

describe('a row’s brought-back pieces', () => {
  test('one piece of each kind, the outermost, in the order bar, cover, fill', () => {
    const store = createBroughtStore();
    const bar = piece('bar');
    const inner = piece('fill');
    const outer = piece('fill');
    store.put({}, { rank: 2, piece: inner });
    store.put({}, { rank: -1, piece: outer });
    store.put({}, { rank: 0, piece: bar });
    expect(store.get()).toEqual([bar, outer]);
  });

  test('a cover leaves no fill beside it, and the fill comes back as the cover goes', () => {
    const store = createBroughtStore();
    const fill = piece('fill');
    const drawn = piece('cover');
    const under = piece('cover');
    const id = {};
    const below = {};
    store.put({}, { rank: 0, piece: fill });
    store.put(below, { rank: 1, piece: under });
    store.put(id, { rank: 0, piece: drawn });
    expect(store.get()).toEqual([drawn]);
    store.put(id, null);
    expect(store.get()).toEqual([under]);
    store.put(below, null);
    expect(store.get()).toEqual([fill]);
  });

  test('the list is the same array while kind, over, line and shut are the same, and a new one when one of them changes', () => {
    const store = createBroughtStore();
    expect(store.get()).toBe(store.get());
    const over = el();
    const line = el();
    const id = {};
    store.put(id, { rank: 0, piece: piece('bar', over, true, line) });
    const first = store.get();
    store.put(id, { rank: 0, piece: piece('bar', over, true, line) });
    expect(store.get()).toBe(first);
    store.put(id, { rank: 0, piece: piece('bar', over, false, line) });
    const open = store.get();
    expect(open).not.toBe(first);
    expect(open.map((p) => p.shut)).toEqual([false]);
    store.put(id, { rank: 0, piece: piece('bar', over, false, el()) });
    expect(store.get()).not.toBe(open);
    const relined = store.get();
    store.put(id, { rank: 0, piece: piece('bar', el(), false, relined[0]!.line) });
    expect(store.get()).not.toBe(relined);
  });

  test('a listener is told of a change and of nothing else, until it leaves', () => {
    const store = createBroughtStore();
    const told = vi.fn();
    const off = store.subscribe(told);
    const id = {};
    const bar = piece('bar');
    store.put(id, { rank: 0, piece: bar });
    store.put(id, { rank: 0, piece: bar });
    store.put({}, null);
    expect(told).toHaveBeenCalledTimes(1);
    off();
    store.put(id, null);
    expect(told).toHaveBeenCalledTimes(1);
  });

  test('the hook gives nothing where the effect is not the rewind’s, an empty list with no row, and the row’s pieces as they change', () => {
    const none = renderHook(() => useBrought(undefined));
    expect(none.result.current).toBeUndefined();
    const rowless = renderHook(() => useBrought(null));
    expect(rowless.result.current).toEqual([]);
    const store = createBroughtStore();
    const cover = piece('cover');
    const id = {};
    store.put(id, { rank: 0, piece: cover });
    const rowed = renderHook(({ on }: { on: boolean }) => useBrought(on ? store : undefined), { initialProps: { on: true } });
    expect(rowed.result.current).toEqual([cover]);
    act(() => { store.put(id, null); });
    expect(rowed.result.current).toEqual([]);
    rowed.rerender({ on: false });
    expect(rowed.result.current).toBeUndefined();
    store.put(id, { rank: 0, piece: cover });
    rowed.rerender({ on: true });
    expect(rowed.result.current).toEqual([cover]);
  });

  test('the hook leaves the store when the effect stops being the rewind’s, and when it goes', () => {
    const store = createBroughtStore();
    let listening = 0;
    const counted = { ...store, subscribe: (l: () => void) => { const off = store.subscribe(l); listening += 1; return () => { listening -= 1; off(); }; } };
    const rowed = renderHook(({ on }: { on: boolean }) => useBrought(on ? counted : undefined), { initialProps: { on: true } });
    expect(listening).toBe(1);
    rowed.rerender({ on: false });
    expect(listening).toBe(0);
    rowed.rerender({ on: true });
    rowed.unmount();
    expect(listening).toBe(0);
  });
});
