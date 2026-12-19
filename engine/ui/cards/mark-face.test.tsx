/** What a mark and a Lens's tab both draw (mark-face.tsx): the count of a kind and its style, read once. */
import { describe, expect, test } from 'vitest';
import { kindCount, faceStyle } from './mark-face.tsx';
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
  const art = { color: 'red' };
  test('the card\'s color, and its ink unless spent', () => {
    expect(faceStyle(art, '#fff', false)).toEqual({ '--kb-mark-color': 'red', '--kb-mark-ink': '#fff' });
    expect(faceStyle(art, '#fff', true)).toEqual({ '--kb-mark-color': 'red' });
    expect(faceStyle(undefined, undefined, false)).toEqual({});
  });
});
