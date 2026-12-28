/**
 * Gabe's Polaroid (docs/plans/2026-12-20-guide-polaroid-plan.md, Task 3): its photo is a `PixelArt` of the owner's sprite, the paper and the
 * photo turn together by 3.5° clockwise, and the pin stands outside that turn. The browser's own reading of the sizes and the tilt is the
 * plan's e2e (e2e/guide-polaroid.acceptance.spec.ts); here the structure and the stylesheet's own words are held.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import sprite from './gabe-beach@3x.png?pixel-art';
import { guideAsides, preloadGuide } from './asides.tsx';
import { Polaroid } from './Polaroid.tsx';

afterEach(cleanup);

const css = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'polaroid.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');
/** The declarations of the first rule whose selector is exactly `selector`. */
const rule = (selector: string): string => new RegExp(`(?:^|\\})\\s*${selector.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}\\s*\\{([^}]*)\\}`, 'u').exec(css)?.[1] ?? '';

describe('the Polaroid', () => {
  test('its photo is a PixelArt of the sprite: the grid\'s viewBox and one path for each color', () => {
    const { container } = render(<Polaroid art={sprite} />);
    const svg = container.querySelectorAll('svg[viewBox="0 0 119 119"]');
    expect(svg).toHaveLength(1);
    expect(svg[0]!.querySelectorAll('path')).toHaveLength(sprite.paths.length);
    expect(sprite.paths).toHaveLength(20);
  });

  test('the photo sits in the paper, which turns 3.5° clockwise', () => {
    const { container } = render(<Polaroid art={sprite} />);
    const paper = container.querySelector('.dw-polaroid-paper');
    expect(paper, 'a paper').not.toBeNull();
    expect(paper!.querySelector('svg[viewBox="0 0 119 119"]')).not.toBeNull();
    expect(rule('.dw-polaroid-paper')).toMatch(/transform:\s*rotate\(3\.5deg\)/u);
  });

  test('its root is marked as drawn art, so the glass\'s rest rule reads its shadows as the object\'s own', () => {
    const { container } = render(<Polaroid art={sprite} />);
    expect(container.querySelector('.dw-polaroid')).toHaveAttribute('data-kb-art');
  });

  test('the pin is outside the turn: not in the paper, and no rotation on it', () => {
    const { container } = render(<Polaroid art={sprite} />);
    const pin = container.querySelector('.dw-polaroid-pin');
    expect(pin, 'a pin').not.toBeNull();
    expect(pin!.closest('.dw-polaroid-paper')).toBeNull();
    expect(pin!.closest('.dw-polaroid-lift')).toBeNull();
    expect(rule('.dw-polaroid-pin'), 'the pin\'s rule').toMatch(/position:\s*absolute/u);
    expect(rule('.dw-polaroid-pin')).not.toMatch(/rotate/u);
    expect(rule('.dw-polaroid-lift'), 'the shadow turns with the paper').toMatch(/transform:\s*rotate\(3\.5deg\)/u);
  });

  test('it has no words, and every measure is in proportion to its width (no px but hairlines of zero)', () => {
    const { container } = render(<Polaroid art={sprite} />);
    expect(container.textContent).toBe('');
    expect(css.match(/\d*\.?\d+px/gu) ?? []).toEqual([]);
  });

  test('the guide\'s aside is this Polaroid, with the plan\'s alt text and widths', async () => {
    const a = guideAsides['gabe-beach']!;
    expect(a.alt).toBe('Pixel art of Gabe lounging in an inner tube off a tropical beach, sweating and raising a pink cocktail.');
    expect(a.width).toEqual({ desktop: 389, phone: 259 });
    const { container } = render(<>{a.draw}</>);
    await waitFor(() => expect(container.querySelector('.dw-polaroid svg[viewBox="0 0 119 119"]')).not.toBeNull());
  });

  test('after the guide\'s preload the aside is drawn at once, with no placeholder', async () => {
    await preloadGuide();
    const { container } = render(<>{guideAsides['gabe-beach']!.draw}</>);
    expect(container.querySelector('.dw-polaroid svg[viewBox="0 0 119 119"]'), 'drawn on the first render').not.toBeNull();
  });

  test('on a phone the frame holds space above the pin, from a token', () => {
    expect(rule(":root[data-kb-layout='phone'] .dw-polaroid-frame")).toMatch(/padding-top:\s*var\(--kb-glass-space-m\)/u);
  });
});
