/**
 * The vignette's foot stays with the HUD while a phone browser's toolbar hides and shows (issue #2017), read from the stylesheet,
 * since no end-to-end browser here can drive a phone's toolbar. A fixed box anchored at both its top and its bottom (`inset: 0`)
 * takes its height from the fixed containing block, which Android's Chrome holds at the small viewport while the toolbar slides
 * away; the box keeps its top, so its foot stayed where the window's bottom had been while the HUD, anchored at the bottom alone,
 * moved down with the window's new bottom. The vignette is anchored as the HUD is, at the bottom alone, and is as tall as the
 * large viewport, so its foot and corners measure the HUD's bottom and its box still reaches the window's top with the toolbar hidden.
 */
import fs from 'node:fs';
import { describe, expect, test } from 'vitest';

const css = fs.readFileSync('engine/ui/frame/frame.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
/** Every declaration block whose selector list holds exactly this selector, as one list of `property: value` strings. */
const decls = (selector: string): string[] =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((m) => m[1]!.split(',').map((s) => s.replace(/\s+/g, ' ').trim()).includes(selector))
    .flatMap((m) => m[2]!.split(';').map((d) => d.replace(/\s+/g, ' ').trim()).filter(Boolean));
const value = (selector: string, property: string): string[] =>
  decls(selector).filter((d) => d.startsWith(`${property}:`)).map((d) => d.slice(property.length + 1).trim());

describe('the vignette is anchored where the HUD is', () => {
  test('the HUD is fixed at the bottom alone (what the vignette has to match)', () => {
    expect(value('.kb-hud', 'position')).toEqual(['fixed']);
    expect(value('.kb-hud', 'bottom')).toEqual(['0']);
    expect(value('.kb-hud', 'top')).toEqual([]);
    expect(value('.kb-hud', 'inset')).toEqual([]);
  });

  test('the vignette is fixed at the bottom alone, its top left to its height, never anchored at the window\'s top', () => {
    expect(value('.kb-vignette', 'position')).toEqual(['fixed']);
    expect(value('.kb-vignette', 'inset')).toEqual([]);
    expect(value('.kb-vignette', 'top')).toEqual([]);
    expect(value('.kb-vignette', 'bottom')).toEqual(['0']);
    expect(value('.kb-vignette', 'left')).toEqual(['0']);
    expect(value('.kb-vignette', 'right')).toEqual(['0']);
  });

  test('the vignette is as tall as the large viewport (100vh first, for a browser without lvh), not the containing block', () => {
    expect(value('.kb-vignette', 'height')).toEqual(['100vh', '100lvh']);
  });
});
