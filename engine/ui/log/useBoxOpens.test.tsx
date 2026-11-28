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

  describe('the card of a gift that went back', () => {
    const back = (box: string): Act => ({ id: `open-${box}`, kind: 'open_gift', payload: { box, did: 'returned' } }) as unknown as Act;
    const landed = (box: string): Act => ({ id: `open-${box}`, kind: 'open_gift', payload: { box, did: 'landed' } }) as unknown as Act;
    const apiWith = (opens: readonly Act[], gifts: (ids: readonly string[]) => Promise<Readonly<Record<string, string>>>) =>
      ({ cardEnds: vi.fn(async () => opens), returnedGifts: vi.fn(gifts) }) as unknown as KayfaApi & { returnedGifts: ReturnType<typeof vi.fn> };

    test('is asked only for the returned opens of boxes on the player\'s own posts, and handed on', async () => {
      const api = apiWith([back('mine'), back('given'), landed('landed')], async () => ({ mine: 'typist' }));
      const found: Record<string, string>[] = [];
      const doc = {};
      renderHook(() => useBoxOpens(api, doc, ['mine', 'given', 'landed'], () => {}, new Set(['mine', 'landed']), (_d, g) => { found.push({ ...g }); }));
      await flush();
      expect(api.returnedGifts).toHaveBeenCalledTimes(1);
      expect(api.returnedGifts).toHaveBeenCalledWith(['mine']);
      expect(found).toEqual([{ mine: 'typist' }]);
    });

    test('is not asked for at all where nothing is the player\'s own, and a failed read leaves the opens as they were', async () => {
      const none = apiWith([back('given')], async () => ({}));
      renderHook(() => useBoxOpens(none, {}, ['given'], () => {}, new Set(), () => {}));
      await flush();
      expect(none.returnedGifts).not.toHaveBeenCalled();
      const failing = apiWith([back('mine')], async () => { throw new Error('down'); });
      const opens: string[] = [];
      renderHook(() => useBoxOpens(failing, {}, ['mine'], (_d, o) => { opens.push(...o.map((a) => a.id)); }, new Set(['mine']), () => { throw new Error('should not be called'); }));
      await flush();
      expect(opens).toEqual(['open-mine']);
    });
  });
});
