/**
 * The builder's own tests for the drawing and for the import path: the acceptance pack covers the markup; these cover that an
 * `x.png?pixel-art` import reaches the plugin through Vite (so the web build, the tests and the stories read it alike) and what the
 * drawing does with it.
 */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { PixelArt } from './pixel-art.tsx';
import gabe from '../../docs/plans/2026-12-20-guide-polaroid-pictures/gabe-beach@3x.png?pixel-art';

afterEach(cleanup);

describe('PixelArt, beyond the pack', () => {
  test('an import of `<file>.png?pixel-art` is the module, read through Vite', () => {
    expect(gabe.width).toBe(119);
    expect(gabe.height).toBe(119);
    expect(gabe.paths).toHaveLength(20);
    expect(gabe.raster.startsWith('data:image/png;base64,')).toBe(true);
  });

  test('the imported picture draws as one image and a path for each color', () => {
    const { container } = render(<PixelArt art={gabe} className="x" />);
    const svg = container.querySelector('svg')!;
    expect(svg.getAttribute('viewBox')).toBe('0 0 119 119');
    expect(svg.querySelectorAll('path')).toHaveLength(20);
    expect(svg.querySelectorAll('image')).toHaveLength(1);
  });

  test('the svg keeps its colors under forced colors and sizes from its box', () => {
    const { container } = render(<PixelArt art={gabe} />);
    const style = (container.querySelector('svg') as SVGElement).style;
    expect(style.width).toBe('100%');
    expect(style.height).toBe('auto');
    expect(style.getPropertyValue('forced-color-adjust')).toBe('none');
  });

  test('without a className the svg has none', () => {
    const { container } = render(<PixelArt art={gabe} />);
    expect(container.querySelector('svg')!.hasAttribute('class')).toBe(false);
  });
});
