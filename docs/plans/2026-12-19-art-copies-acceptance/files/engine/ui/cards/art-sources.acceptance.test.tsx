/**
 * Acceptance, Task 3: art drawn with its smaller copies, so the browser picks the smallest that covers the width it is
 * drawn at (docs/plans/2026-12-19-art-copies-plan.md). Written from the spec alone. The copy fields (`canvasSet`,
 * `pictureSet`) and Postcard's `width` are passed through casts, so the file compiles against a base without them.
 */
import { render } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import { testCutter, testInstance } from '../test-world.tsx';
import { ART_WIDTH, artImageSet, artSources } from './art-sources.ts';
import { Postcard, PostcardBack } from './Postcard.tsx';
import { PackArt } from '../vending/PackArt.tsx';
import { faceOf, unknownFace, type CardFace } from './faces.ts';

const C = [{ src: 'b6.webp', width: 648 }, { src: 'b3.webp', width: 324 }] as const;
const SRCSET = 'b3.webp 324w, b6.webp 648w, a.webp 1080w';

describe('artSources and artImageSet', () => {
  test('the full width is 1080', () => {
    expect(ART_WIDTH).toBe(1080);
    expect(artSources('a.webp', undefined, 150)).toEqual({ src: 'a.webp' });
  });

  test('art with no copies, or an empty list, is its src alone, with no srcSet or sizes key', () => {
    const none = artSources('a.webp', undefined, 150);
    expect(none).toEqual({ src: 'a.webp' });
    expect(Object.keys(none)).toEqual(['src']);
    const empty = artSources('a.webp', [], 150);
    expect(empty).toEqual({ src: 'a.webp' });
    expect(Object.keys(empty)).toEqual(['src']);
  });

  test('art with copies lists them narrowest first, then the art at 1080w, and sizes is the width drawn', () => {
    expect(artSources('a.webp', C, 150)).toEqual({ src: 'a.webp', srcSet: SRCSET, sizes: '150px' });
    expect(artSources('a.webp', C, 276)).toEqual({ src: 'a.webp', srcSet: SRCSET, sizes: '276px' });
  });

  test('artImageSet is a plain url() with no copies', () => {
    expect(artImageSet('a.webp', undefined, 150)).toBe('url("a.webp")');
  });

  test('artImageSet with copies is an image-set whose densities are each width over the width drawn', () => {
    expect(artImageSet('a.webp', C, 150)).toBe('image-set(url("b3.webp") 2.16x, url("b6.webp") 4.32x, url("a.webp") 7.2x)');
  });
});

const face = (art: Record<string, unknown>): CardFace => ({
  key: 'cutter', name: 'Cutter', alignment: 'sweet', tag: 'Sweet', extra: 0, stack: 1,
  art: { color: 'red', ink: 'black', ...art } as unknown as CardFace['art'],
  tagline: 'A tagline.', summary: 'A summary.', says: 'Cutter, in words.', rarity: 'common', play: 'cast', kind: 'Cast',
});
const artImg = (container: HTMLElement) => container.querySelector<HTMLImageElement>('img.kb-postcard-art')!;
/* Props the base's types do not have yet. */
const AnyPostcard = Postcard as unknown as (p: Record<string, unknown>) => ReturnType<typeof Postcard>;
const AnyBack = PostcardBack as unknown as (p: Record<string, unknown>) => ReturnType<typeof PostcardBack>;
const AnyPack = PackArt as unknown as (p: Record<string, unknown>) => ReturnType<typeof PackArt>;

describe('Postcard draws its canvas with its copies', () => {
  const sized = { fan: '150px', phone: '104px', slot: '86px', sheet: '276px' } as const;
  for (const [size, sizes] of Object.entries(sized)) {
    test(`at size="${size}" the art's srcset lists the copies and sizes is ${sizes}`, () => {
      const { container } = render(<AnyPostcard face={face({ canvas: 'a.webp', canvasSet: C })} size={size} />);
      const img = artImg(container);
      expect(img.getAttribute('srcset')).toBe(SRCSET);
      expect(img.getAttribute('src')).toBe('a.webp');
      expect(img.getAttribute('sizes')).toBe(sizes);
    });
  }

  test('with width={200} at size="slot", sizes is 200px and the card is 200px wide', () => {
    const { container } = render(<AnyPostcard face={face({ canvas: 'a.webp', canvasSet: C })} size="slot" width={200} />);
    expect(artImg(container).getAttribute('sizes')).toBe('200px');
    expect(container.querySelector<HTMLElement>('.kb-postcard')!.style.getPropertyValue('--kb-pc-w')).toBe('200px');
  });

  test('[holds] with no canvasSet, the art has its src and no srcset or sizes', () => {
    const { container } = render(<Postcard face={face({ canvas: 'a.webp' })} size="fan" />);
    const img = artImg(container);
    expect(img.getAttribute('src')).toBe('a.webp');
    expect(img.hasAttribute('srcset')).toBe(false);
    expect(img.hasAttribute('sizes')).toBe(false);
  });

  test('PostcardBack with a canvasSet at size="fan" draws the same srcset and sizes 150px', () => {
    const { container } = render(<AnyBack size="fan" canvas="a.webp" canvasSet={C} />);
    const img = artImg(container);
    expect(img.getAttribute('srcset')).toBe(SRCSET);
    expect(img.getAttribute('sizes')).toBe('150px');
  });
});

describe('PackArt draws its picture and its canvas with their copies', () => {
  test('a picture with a pictureSet at width 150 has the srcset and sizes 150px', () => {
    const { container } = render(<AnyPack name="Booster" count={5} width={150} art={{ color: 'gold', ink: 'black', picture: 'p.webp', pictureSet: C }} />);
    const img = container.querySelector<HTMLImageElement>('img.kb-pack-picture')!;
    expect(img.getAttribute('srcset')).toBe('b3.webp 324w, b6.webp 648w, p.webp 1080w');
    expect(img.getAttribute('sizes')).toBe('150px');
  });

  test('a canvas with a canvasSet sets --kb-pack-canvas to its image-set', () => {
    const { container } = render(<AnyPack name="Booster" count={5} width={150} art={{ color: 'gold', ink: 'black', canvas: 'k.webp', canvasSet: C }} />);
    const pack = container.querySelector<HTMLElement>('.kb-pack')!;
    expect(pack.style.getPropertyValue('--kb-pack-canvas')).toBe(artImageSet('k.webp', C, 150));
  });
});

describe('a face carries its art\'s copies', () => {
  test('[holds] faceOf keeps the ui\'s canvasSet', () => {
    const ui = { key: 'cutter', art: { color: 'red', ink: 'black', canvas: 'a.webp', canvasSet: C, mark: 'm.svg', credit: 'Test' }, summary: 'Cuts in line.', lasts: () => 'Until it ends', effect: () => 'Cuts the reply in line.' };
    const f = faceOf(testCutter, ui as never, testInstance.settings);
    expect((f.art as unknown as { canvasSet?: unknown }).canvasSet).toEqual(C);
  });

  test('unknownFace keeps the back\'s canvasSet', () => {
    const f = unknownFace('x', { canvas: 'a.webp', canvasSet: C } as never);
    expect((f.art as unknown as { canvasSet?: unknown }).canvasSet).toEqual(C);
  });
});
