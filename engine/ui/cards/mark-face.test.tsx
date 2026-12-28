/** What a mark and a Lens's tab both draw (mark-face.tsx): the count of a kind and its style, read once. */
import { renderHook } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import { kindCount, faceStyle, inkFor, inkOfKind, orderCache, useInk } from './mark-face.tsx';
import type { CardPlay } from './types.ts';

const play = (id: string, extra: Partial<CardPlay> = {}) => ({ id, card: 'k', ...extra }) as unknown as CardPlay;

describe('kindCount', () => {
  test('the store\'s plays that took, else all it has had, when it counts the kind', () => {
    expect(kindCount({ all: 5, took: 3 }, [play('a')])).toEqual({ n: 3, stored: true });
    expect(kindCount({ all: 5, took: 0 }, [play('a')])).toEqual({ n: 5, stored: true });
  });
  test('else the plays that took, else all of them', () => {
    expect(kindCount(undefined, [play('a'), play('b', { untaken: true })])).toEqual({ n: 1, stored: false });
    expect(kindCount(undefined, [play('a', { untaken: true }), play('b', { untaken: true })])).toEqual({ n: 2, stored: false });
  });
  test('a store that counts nothing for the kind falls back to the plays', () => {
    expect(kindCount({ all: 0, took: 0 }, [play('a'), play('b')])).toEqual({ n: 2, stored: false });
  });
});

describe('faceStyle', () => {
  const art = { color: 'red' } as never;
  test('the card\'s color, and its ink unless spent', () => {
    expect(faceStyle(art, '#fff', false)).toEqual({ '--kb-mark-color': 'red', '--kb-mark-ink': '#fff' });
    expect(faceStyle(art, '#fff', true)).toEqual({ '--kb-mark-color': 'red' });
    expect(faceStyle(undefined, undefined, false)).toEqual({});
  });
});

/* The ink is given the plays in play order, which sorts them: a kind's plays are sorted again only when they change (as a mark's memo was before the Lens drew tabs). */
describe('the sort of a kind\'s plays', () => {
  const art = { color: 'red' } as never;
  /** A play whose `layer` (the sort's first key) counts how often the sort reads it. */
  const counted = (id: string, reads: { n: number }, layer = 1) => ({ id, card: 'k', playedAt: '2026-01-01T00:00:00Z', get layer() { reads.n++; return layer; } }) as unknown as CardPlay;
  let given = '';
  const ui = { cards: [{ key: 'k', tag: (_p: CardPlay, all: readonly CardPlay[]) => { given = all.map((p) => p.id).join(''); return undefined; } }] } as never;

  test('inkFor gives the card the plays in play order', () => {
    const reads = { n: 0 };
    inkFor(ui, [counted('b', reads, 2), counted('a', reads, 1)], '#000', art);
    expect(given).toBe('ab');
  });

  test('useInk sorts once for the same plays across renders, and again for new ones', () => {
    const reads = { n: 0 }; const plays = [counted('a', reads), counted('b', reads)];
    const { rerender } = renderHook((p: { plays: CardPlay[] }) => useInk(ui, p.plays, '#000', art), { initialProps: { plays } });
    const once = reads.n;
    expect(once).toBeGreaterThan(0);
    rerender({ plays });
    expect(reads.n).toBe(once);
    rerender({ plays: [counted('a', reads), counted('b', reads)] });
    expect(reads.n).toBeGreaterThan(once);
  });

  test('inkOfKind sorts a kind\'s plays once while they are the same plays in a new array, and again when one changes', () => {
    const reads = { n: 0 }; const a = counted('a', reads); const b = counted('b', reads); const cache = orderCache();
    inkOfKind(cache, 'k', ui, [a, b], '#000', art);
    const once = reads.n;
    expect(once).toBeGreaterThan(0);
    inkOfKind(cache, 'k', ui, [a, b], '#000', art);
    expect(reads.n).toBe(once);
    inkOfKind(cache, 'k', ui, [a, counted('c', reads)], '#000', art);
    expect(reads.n).toBeGreaterThan(once);
  });

  test('a kind with no plays has the art\'s color', () => {
    expect(inkOfKind(orderCache(), 'k', ui, [], '#000', art)).toBe('red');
  });
});
