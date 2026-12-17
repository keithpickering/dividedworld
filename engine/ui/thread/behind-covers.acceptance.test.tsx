/**
 * Acceptance (docs/plans/2026-12-17-covered-landings-plan.md, Task 1): whether a play would be drawn under the row's shut covers
 * (`behindCovers`), and the row's shut cards a landing reads (`ShutCardsCtx`, `useShutCards`). A .tsx file because cover.tsx is,
 * so it runs under vitest rather than node's own runner.
 */
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, test } from 'vitest';
import { behindCovers, ShutCardsCtx, useShutCards } from './cover.tsx';

/* The instance's row order, outermost first: Curtains, Tune, Wrap. A key it does not list ranks -1. */
const ORDER = ['curtains', 'tune', 'wrap'] as const;
const covers = (key: string) => ({ key, coversRow: true as const });
const fills = (key: string) => ({ key, fillsRow: true as const });
const folds = (key: string) => ({ key, foldsRow: true as const });
const plain = (key: string) => ({ key });

describe('behindCovers: no cover is shut', () => {
  test('is false for any card, an unknown card included, whatever the order', () => {
    for (const card of [undefined, plain('whoops'), covers('curtains'), covers('wrap'), fills('tune'), folds('fold')]) {
      expect(behindCovers(card, [], ORDER)).toBe(false);
      expect(behindCovers(card, [], undefined)).toBe(false);
    }
  });
});

describe('behindCovers: a card that folds the row', () => {
  test('is never behind, whichever covers are shut (its bar is outside the row\'s grid)', () => {
    expect(behindCovers(folds('fold'), ['curtains'], ORDER)).toBe(false);
    expect(behindCovers(folds('fold'), ['curtains', 'tune', 'wrap'], ORDER)).toBe(false);
    expect(behindCovers(folds('fold'), ['curtains'], undefined)).toBe(false);
  });
});

describe('behindCovers: a card that covers or fills the row', () => {
  for (const [how, make] of [['covers', covers], ['fills', fills]] as const) {
    test(`a card that ${how} the row is behind a shut cover ranked outside it`, () => {
      expect(behindCovers(make('wrap'), ['curtains'], ORDER)).toBe(true);
      expect(behindCovers(make('tune'), ['curtains'], ORDER)).toBe(true);
      expect(behindCovers(make('wrap'), ['tune'], ORDER)).toBe(true);
    });
    test(`a card that ${how} the row is not behind a shut cover ranked inside it`, () => {
      expect(behindCovers(make('curtains'), ['tune'], ORDER)).toBe(false);
      expect(behindCovers(make('curtains'), ['wrap'], ORDER)).toBe(false);
      expect(behindCovers(make('tune'), ['wrap'], ORDER)).toBe(false);
    });
    test(`a play of a shut card's own key is not behind it (it is its latest, so outermost), though a card that ${how} the row may be behind another`, () => {
      expect(behindCovers(make('tune'), ['tune'], ORDER)).toBe(false);
      expect(behindCovers(make('wrap'), ['wrap'], ORDER)).toBe(false);
      expect(behindCovers(make('curtains'), ['curtains'], ORDER)).toBe(false);
    });
    test(`a card that ${how} the row is behind when some one of several shut covers is ranked outside it`, () => {
      expect(behindCovers(make('tune'), ['curtains', 'wrap'], ORDER)).toBe(true);
      expect(behindCovers(make('tune'), ['wrap', 'curtains'], ORDER)).toBe(true);
      expect(behindCovers(make('curtains'), ['tune', 'wrap'], ORDER)).toBe(false);
      expect(behindCovers(make('wrap'), ['wrap', 'tune'], ORDER)).toBe(true);
    });
  }

  test('a key the order does not list ranks -1, outside every listed one', () => {
    /* its own rank is -1, so no shut key (-1 or more) is below it */
    expect(behindCovers(covers('stranger'), ['curtains'], ORDER)).toBe(false);
    expect(behindCovers(covers('stranger'), ['stranger'], ORDER)).toBe(false);
    /* a shut key it does not list is outside a listed card */
    expect(behindCovers(covers('curtains'), ['stranger'], ORDER)).toBe(true);
  });

  test('with no order every key ranks -1, so none is behind another', () => {
    expect(behindCovers(covers('wrap'), ['curtains'], undefined)).toBe(false);
    expect(behindCovers(fills('wrap'), ['curtains'], undefined)).toBe(false);
  });
});

describe('behindCovers: any other card', () => {
  test('is behind while any cover is shut, whatever the order', () => {
    expect(behindCovers(plain('whoops'), ['curtains'], ORDER)).toBe(true);
    expect(behindCovers(plain('whoops'), ['wrap'], ORDER)).toBe(true);
    expect(behindCovers(plain('whoops'), ['curtains', 'tune'], undefined)).toBe(true);
    expect(behindCovers(plain('curtains'), ['curtains'], ORDER)).toBe(true);
  });
  test('a card this machine does not have (undefined) is behind while any cover is shut', () => {
    expect(behindCovers(undefined, ['curtains'], ORDER)).toBe(true);
    expect(behindCovers(undefined, ['tune', 'wrap'], undefined)).toBe(true);
  });
});

describe('useShutCards', () => {
  test('outside any provider reads an empty list', () => {
    const { result } = renderHook(() => useShutCards());
    expect(result.current).toEqual([]);
  });
  test('inside a ShutCardsCtx provider reads that list, outermost first', () => {
    const wrapper = ({ children }: { children: ReactNode }) => <ShutCardsCtx.Provider value={['curtains', 'tune']}>{children}</ShutCardsCtx.Provider>;
    const { result } = renderHook(() => useShutCards(), { wrapper });
    expect(result.current).toEqual(['curtains', 'tune']);
  });
  test('reads the new list when the provider\'s value changes', () => {
    let shut: readonly string[] = ['curtains'];
    const wrapper = ({ children }: { children: ReactNode }) => <ShutCardsCtx.Provider value={shut}>{children}</ShutCardsCtx.Provider>;
    const { result, rerender } = renderHook(() => useShutCards(), { wrapper });
    expect(result.current).toEqual(['curtains']);
    shut = [];
    rerender();
    expect(result.current).toEqual([]);
  });
  test('the context\'s default is an empty list', () => {
    expect(ShutCardsCtx).toBeDefined();
    const { result } = renderHook(() => useShutCards());
    expect(result.current).toHaveLength(0);
  });
});
