/**
 * The drawing of a pixel-art module (docs/plans/2026-12-20-guide-polaroid-plan.md, Task 1): one `svg` on the grid's own viewBox, the 1× raster
 * under the vector squares, one `path` for each color in order.
 */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { PixelArt } from './pixel-art.tsx';

afterEach(cleanup);

const art = {
  width: 3,
  height: 2,
  paths: [
    { fill: '#ff0000', d: 'M0 0h2v1h-2zM1 1h2v1h-2z' },
    { fill: '#0000ff', d: 'M2 0h1v1h-1zM0 1h1v1h-1z' },
    { fill: '#008000', d: 'M0 0h1v1h-1z' },
  ],
  raster: 'data:image/png;base64,iVBORw0KGgo=',
} as const;

const drawn = (className?: string) => {
  const { container } = render(<PixelArt art={art} {...(className === undefined ? {} : { className })} />);
  return container;
};

describe('PixelArt', () => {
  test('renders one svg on the grid\'s viewBox, hidden from a screen reader, not focusable, with the geometric-precision rendering and the default aspect ratio', () => {
    const c = drawn();
    expect(c.children).toHaveLength(1);
    const svg = c.querySelector('svg')!;
    expect(svg).not.toBeNull();
    expect(c.querySelectorAll('svg')).toHaveLength(1);
    expect(svg.getAttribute('viewBox')).toBe('0 0 3 2');
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.getAttribute('focusable')).toBe('false');
    expect(svg.getAttribute('shape-rendering')).toBe('geometricPrecision');
    expect(svg.hasAttribute('preserveAspectRatio')).toBe(false);
  });

  test('the given className is on the svg', () => {
    const svg = drawn('kb-polaroid-photo').querySelector('svg')!;
    expect(svg.classList.contains('kb-polaroid-photo')).toBe(true);
  });

  test('inside, first an image of the raster at the grid\'s size, stretched to fit and drawn pixelated', () => {
    const svg = drawn().querySelector('svg')!;
    const first = svg.firstElementChild!;
    expect(first.tagName.toLowerCase()).toBe('image');
    expect(svg.querySelectorAll('image')).toHaveLength(1);
    expect(first.getAttribute('href')).toBe(art.raster);
    expect(first.getAttribute('width')).toBe('3');
    expect(first.getAttribute('height')).toBe('2');
    expect(first.getAttribute('preserveAspectRatio')).toBe('none');
    expect(first.getAttribute('style') ?? '').toMatch(/image-rendering:\s*pixelated/u);
  });

  test('then one path for each entry of paths, in order, with its fill and d', () => {
    const svg = drawn().querySelector('svg')!;
    const kids = [...svg.children];
    expect(kids).toHaveLength(1 + art.paths.length);
    const paths = kids.slice(1);
    expect(paths.map((p) => p.tagName.toLowerCase())).toEqual(['path', 'path', 'path']);
    expect(paths.map((p) => p.getAttribute('fill'))).toEqual(art.paths.map((p) => p.fill));
    expect(paths.map((p) => p.getAttribute('d'))).toEqual(art.paths.map((p) => p.d));
  });

  test('a picture with no paths is the image alone, and another size has its own viewBox', () => {
    const { container } = render(<PixelArt art={{ width: 119, height: 119, paths: [], raster: 'data:image/png;base64,AA==' }} />);
    const svg = container.querySelector('svg')!;
    expect(svg.getAttribute('viewBox')).toBe('0 0 119 119');
    expect(svg.children).toHaveLength(1);
    expect(svg.firstElementChild!.getAttribute('width')).toBe('119');
    expect(svg.firstElementChild!.getAttribute('height')).toBe('119');
  });

  test('draws at the width its box gives it, its height from the viewBox, and keeps its colors under forced colors', () => {
    const svg = drawn().querySelector('svg')!;
    const style = getComputedStyle(svg);
    expect(style.width).toBe('100%');
    expect(style.height).toBe('auto');
    expect(style.getPropertyValue('forced-color-adjust')).toBe('none');
  });
});
