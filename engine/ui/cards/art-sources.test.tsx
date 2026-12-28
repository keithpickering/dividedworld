/* A `.test.tsx` file though it holds no JSX, because `test:engine` runs `engine/**\/*.test.ts` under plain node and this is the UI's. */
import { describe, expect, test } from 'vitest';
import { artImageSet, artSources } from './art-sources.ts';

describe('art with smaller copies', () => {
  const copies = [{ src: 'b6.webp', width: 648 }, { src: 'b3.webp', width: 324 }] as const;

  test('the caller\'s list is not sorted in place', () => {
    const given = Object.freeze([...copies]);
    expect(artSources('a.webp', given, 150).srcSet).toBe('b3.webp 324w, b6.webp 648w, a.webp 1080w');
    artImageSet('a.webp', given, 150);
    expect(given.map((c) => c.width)).toEqual([648, 324]);
  });

  test('a density has at most two decimals and no trailing zeros', () => {
    expect(artImageSet('a.webp', [{ src: 'h.webp', width: 162 }, { src: 'w.webp', width: 86 }], 86))
      .toBe('image-set(url("w.webp") 1x, url("h.webp") 1.88x, url("a.webp") 12.56x)');
    expect(artImageSet('a.webp', [{ src: 'h.webp', width: 162 }], 81)).toBe('image-set(url("h.webp") 2x, url("a.webp") 13.33x)');
    expect(artImageSet('a.webp', [{ src: 'h.webp', width: 225 }], 150)).toBe('image-set(url("h.webp") 1.5x, url("a.webp") 7.2x)');
  });

  test('no copies is the art alone', () => {
    expect(artSources('a.webp', [], 86)).toEqual({ src: 'a.webp' });
    expect(artImageSet('a.webp', [], 86)).toBe('url("a.webp")');
  });
});
