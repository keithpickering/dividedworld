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
import { CUT_OFF_ATTR } from '../../../../engine/ui/glass/cutoff.ts';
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

  /* The entrance: the sheet is held up, the pin goes in, and the sheet swings from it to rest. */
  test('the sheet and its shadow hang from the pin as one piece, and the pin is not part of it', () => {
    const { container } = render(<Polaroid art={sprite} />);
    const hang = container.querySelector('.dw-polaroid-hang');
    expect(hang, 'a hanging piece').not.toBeNull();
    expect(hang!.querySelector('.dw-polaroid-paper')).not.toBeNull();
    expect(hang!.querySelector('.dw-polaroid-lift')).not.toBeNull();
    expect(container.querySelector('.dw-polaroid-pin')!.closest('.dw-polaroid-hang')).toBeNull();
  });

  test('it swings about the pin\'s center', () => {
    const cqw = (selector: string, property: string) => Number(new RegExp(`(?:^|;)\\s*${property}:\\s*(-?[\\d.]+)cqw`, 'u').exec(rule(selector))?.[1]);
    const center = cqw('.dw-polaroid-pin', 'top') + cqw('.dw-polaroid-pin', 'height') / 2;
    const origin = /transform-origin:\s*50% ([\d.]+)cqw/u.exec(rule('.dw-polaroid-hang'))?.[1];
    expect(Number(origin)).toBeCloseTo(center, 2);
  });

  test('the sheet and the pin run on one clock, hidden until it starts, and leave nothing on at rest', () => {
    const clock = (selector: string) => /animation:\s*[\w-]+ (.+?);/u.exec(rule(selector))?.[1];
    expect(clock('.dw-polaroid-hang')).toMatch(/\bbackwards$/u);
    expect(clock('.dw-polaroid-pin')).toBe(clock('.dw-polaroid-hang'));
    /* No last frame is written, so each ends on what its rule above draws. */
    expect(css.match(/@keyframes dw-polaroid-[\w-]+/gu)).toHaveLength(2);
    expect(css).not.toMatch(/(?:^|[\s,])(?:100%|to)\s*\{/u);
  });

  test('it waits, unseen, while the pane it is on is still arriving (the engine\'s cut-off mark)', () => {
    expect(rule(`[${CUT_OFF_ATTR}] :is(.dw-polaroid-hang, .dw-polaroid-pin)`)).toMatch(/animation-play-state:\s*paused/u);
  });

  test('it does not play with motion off, by the player\'s setting or by the device\'s', () => {
    const both = (root: string) => `${root} :is(.dw-polaroid-hang, .dw-polaroid-pin)`;
    expect(rule(both(":root[data-kb-motion='reduce']"))).toMatch(/animation:\s*none/u);
    const device = /@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*?\})\s*\}/u.exec(css)?.[1] ?? '';
    expect(device).toContain(both(":root:not([data-kb-motion='full'])"));
    expect(device).toMatch(/animation:\s*none/u);
  });
});
