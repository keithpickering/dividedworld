/**
 * The effect bands' layers and slots (Task 1): `bandSlot` and `dropSlot` for real elements under jsdom. The plan's
 * acceptance tests hold the spec's wording; these are the builder's own, written first.
 */
import { describe, expect, test } from 'vitest';
import { BAND_Z, EFFECT_BANDS, bandSlot, dropSlot, type EffectBand } from './effect-bands.ts';

const div = () => document.createElement('div');
const layers = (area: HTMLElement, band: EffectBand) =>
  Array.from(area.children).filter((c) => c.getAttribute('data-kb-band') === band) as HTMLElement[];
const names = (area: HTMLElement, band: EffectBand) =>
  Array.from(layers(area, band)[0]!.children).map((s) => {
    const piece = s.getAttribute('data-kb-piece');
    return piece === null ? s.getAttribute('data-kb-play') : `${s.getAttribute('data-kb-play')}/${piece}`;
  });

describe('bands', () => {
  test('the five bands and their z-indexes', () => {
    expect([...EFFECT_BANDS]).toEqual(['ground', 'surface', 'thrown', 'air', 'screen']);
    expect({ ...BAND_Z }).toEqual({ ground: -1, surface: 10, thrown: 20, air: 30, screen: 40 });
  });
});

describe('layers', () => {
  test('a layer has the overlay attributes and style, and the slot sits in it', () => {
    const area = div();
    const slot = bandSlot(area, 'thrown', { play: 'p', at: 'a' });
    const [layer] = layers(area, 'thrown');
    expect(layer!.style.zIndex).toBe('20');
    expect(layer!.style.position).toBe('absolute');
    expect(layer!.style.pointerEvents).toBe('none');
    expect([layer!.style.top, layer!.style.right, layer!.style.bottom, layer!.style.left]).toEqual(['0px', '0px', '0px', '0px']);
    expect(slot.parentElement).toBe(layer);
    expect(slot.hasAttribute('data-kb-band-slot')).toBe(true);
    expect(slot.style.zIndex).toBe('');
  });

  test('ground goes first, the others after the existing children, and area is left bare', () => {
    const area = div();
    const kid = div();
    area.append(kid);
    bandSlot(area, 'screen', { play: 'p', at: 'a' });
    bandSlot(area, 'ground', { play: 'p', at: 'a' });
    expect(area.firstElementChild).toBe(layers(area, 'ground')[0]);
    expect(Array.from(area.children)).toEqual([layers(area, 'ground')[0], kid, layers(area, 'screen')[0]]);
    expect(area.attributes).toHaveLength(0);
  });
});

describe('slots', () => {
  test('identity is band, play and piece; a later at or beneath changes nothing but the hold', () => {
    const area = div();
    const one = bandSlot(area, 'air', { play: 'p', at: '2', piece: 'x' });
    expect(bandSlot(area, 'air', { play: 'p', at: '1', piece: 'x', beneath: true })).toBe(one);
    expect(bandSlot(area, 'air', { play: 'p', at: '2' })).not.toBe(one);
    expect(bandSlot(area, 'surface', { play: 'p', at: '2', piece: 'x' })).not.toBe(one);
    expect(bandSlot(div(), 'air', { play: 'p', at: '2', piece: 'x' })).not.toBe(one);
    dropSlot(one);
    expect(area.contains(one)).toBe(true);
    dropSlot(one);
    expect(area.contains(one)).toBe(false);
  });

  test('order: beneath first, then at, play, piece with absent first (the spec example)', () => {
    const area = div();
    bandSlot(area, 'air', { play: 'b', at: '2026-01-02' });
    bandSlot(area, 'air', { play: 'a', at: '2026-01-01' });
    bandSlot(area, 'air', { play: 'c', at: '2026-01-03', beneath: true });
    bandSlot(area, 'air', { play: 'a', at: '2026-01-01', piece: 'lid' });
    expect(names(area, 'air')).toEqual(['c', 'a', 'a/lid', 'b']);
  });

  test('a drop empties the layer, leaves other bands and other areas, and a repeat drop is harmless', () => {
    const area = div();
    const other = div();
    const air = bandSlot(area, 'air', { play: 'p', at: 'a' });
    const ground = bandSlot(area, 'ground', { play: 'p', at: 'a' });
    const theirs = bandSlot(other, 'air', { play: 'p', at: 'a' });
    dropSlot(air);
    expect(layers(area, 'air')).toHaveLength(0);
    expect(layers(area, 'ground')[0]!.contains(ground)).toBe(true);
    expect(other.contains(theirs)).toBe(true);
    const fresh = bandSlot(area, 'air', { play: 'p', at: 'a' });
    expect(() => dropSlot(air)).not.toThrow();
    expect(area.contains(fresh)).toBe(true);
  });
});
