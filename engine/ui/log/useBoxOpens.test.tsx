/** The reads of boxes' opens: once for each document, kept across a page added mid-flight, retried after a failure and not at once. */
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Act, KayfaApi } from '../data/api.ts';
import { RETRY_MS, useBoxOpens } from './useBoxOpens.ts';

const open = (box: string): Act => ({ id: `open-${box}`, kind: 'open_gift', payload: { box } }) as unknown as Act;
const apiOf = (cardEnds: (ids: readonly string[]) => Promise<readonly Act[]>) => ({ cardEnds: vi.fn(cardEnds) }) as unknown as KayfaApi & { cardEnds: ReturnType<typeof vi.fn> };
const flush = () => act(async () => { await vi.advanceTimersByTimeAsync(0); });

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('useBoxOpens', () => {
  test('asks each box once, and asks again for a new document', async () => {
    const api = apiOf(async (ids) => ids.map(open));
    const got: string[] = [];
    const take = (_d: object, opens: readonly Act[]) => { got.push(...opens.map((o) => o.id)); };
    const d1 = {}; const d2 = {};
    const { rerender } = renderHook(({ doc }) => useBoxOpens(api, doc, ['a'], take), { initialProps: { doc: d1 } });
    await flush();
    rerender({ doc: d1 }); await flush();
    expect(api.cardEnds).toHaveBeenCalledTimes(1);
    rerender({ doc: d2 }); await flush();
    expect(api.cardEnds).toHaveBeenCalledTimes(2);
    expect(got).toEqual(['open-a', 'open-a']);
  });

  test('a page added while a read is out keeps that read\'s result and asks for the new boxes', async () => {
    let release!: (v: readonly Act[]) => void;
    const api = apiOf((ids) => (ids[0] === 'a' ? new Promise((r) => { release = r; }) : Promise.resolve(ids.map(open))));
    const got: string[] = [];
    const doc = {};
    const { rerender } = renderHook(({ boxes }) => useBoxOpens(api, doc, boxes, (_d, o) => { got.push(...o.map((x) => x.id)); }), { initialProps: { boxes: ['a'] } });
    rerender({ boxes: ['a', 'b'] }); await flush();
    expect(api.cardEnds).toHaveBeenLastCalledWith(['b']);
    release([open('a')]); await flush();
    expect(got.sort()).toEqual(['open-a', 'open-b']);
  });

  test('a failed read is tried again after a wait, not at once, and its result is then kept', async () => {
    let fail = true;
    const api = apiOf(async (ids) => { if (fail) throw new Error('down'); return ids.map(open); });
    const got: string[] = [];
    const doc = {};
    const { rerender } = renderHook(({ boxes }) => useBoxOpens(api, doc, boxes, (_d, o) => { got.push(...o.map((x) => x.id)); }), { initialProps: { boxes: ['a'] } });
    await flush();
    rerender({ boxes: ['a'] }); await flush();
    expect(api.cardEnds).toHaveBeenCalledTimes(1);
    fail = false;
    await act(async () => { await vi.advanceTimersByTimeAsync(RETRY_MS); });
    expect(api.cardEnds).toHaveBeenCalledTimes(2);
    expect(got).toEqual(['open-a']);
  });

  test('a page of boxes is one read, however many boxes it holds', async () => {
    const api = apiOf(async (ids) => ids.map(open));
    const doc = {};
    renderHook(() => useBoxOpens(api, doc, ['a', 'b', 'c', 'd'], () => undefined));
    await flush();
    expect(api.cardEnds).toHaveBeenCalledTimes(1);
    expect(api.cardEnds).toHaveBeenCalledWith(['a', 'b', 'c', 'd']);
  });
});
