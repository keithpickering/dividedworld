/**
 * Acceptance (the effect bands plan, Task 1): the band layers and slots, `bandSlot` and `dropSlot`, and the order of
 * slots in a layer. Under Vitest with jsdom, for real elements.
 */
import { describe, expect, test } from 'vitest';
import { BAND_Z, EFFECT_BANDS, bandSlot, dropSlot, type EffectBand, type SlotKey } from './effect-bands.ts';

const div = () => document.createElement('div');
const layerOf = (area: HTMLElement, band: EffectBand) =>
  Array.from(area.children).filter((c) => c.getAttribute('data-kb-band') === band) as HTMLElement[];
const T1 = '2026-01-01T00:00:00Z';
const k = (play: string, at = T1, extra: Partial<SlotKey> = {}): SlotKey => ({ play, at, ...extra });

describe('names', () => {
  test('EFFECT_BANDS is the six bands, bottom to top', () => {
    expect([...EFFECT_BANDS]).toEqual(['ground', 'surface', 'thrown', 'air', 'reach', 'screen']);
  });
  test('BAND_Z is exactly the z-index of each band', () => {
    expect({ ...BAND_Z }).toEqual({ ground: -1, surface: 10, thrown: 20, air: 30, reach: 37, screen: 40 });
  });
});

describe('the layer', () => {
  test('is one direct child of the area with data-kb-band, and the slot is its child', () => {
    const area = div();
    const slot = bandSlot(area, 'air', k('p1'));
    const layers = layerOf(area, 'air');
    expect(layers).toHaveLength(1);
    expect(layers[0]!.tagName).toBe('DIV');
    expect(slot.parentElement).toBe(layers[0]!);
  });

  test('has the inline style of an overlay, with each side set one by one to 0px', () => {
    for (const band of ['ground', 'surface', 'thrown', 'air', 'reach', 'screen'] as EffectBand[]) {
      const area = div();
      bandSlot(area, band, k('p1'));
      const layer = layerOf(area, band)[0]!;
      expect(layer.style.position).toBe('absolute');
      expect(layer.style.pointerEvents).toBe('none');
      expect(layer.style.zIndex).toBe(String(BAND_Z[band]));
      expect(layer.style.top).toBe('0px');
      expect(layer.style.right).toBe('0px');
      expect(layer.style.bottom).toBe('0px');
      expect(layer.style.left).toBe('0px');
    }
  });

  test('the z-index strings are the exact values', () => {
    const area = div();
    bandSlot(area, 'ground', k('p1'));
    bandSlot(area, 'screen', k('p1'));
    expect(layerOf(area, 'ground')[0]!.style.zIndex).toBe('-1');
    expect(layerOf(area, 'screen')[0]!.style.zIndex).toBe('40');
  });

  test('there is at most one layer for a band, however many slots', () => {
    const area = div();
    bandSlot(area, 'air', k('p1'));
    bandSlot(area, 'air', k('p2'));
    bandSlot(area, 'air', k('p1', T1, { piece: 'lid' }));
    expect(layerOf(area, 'air')).toHaveLength(1);
  });

  test('ground is inserted as the first child; every other band is appended after the existing children', () => {
    const area = div();
    const a = div();
    const b = div();
    area.append(a, b);
    bandSlot(area, 'air', k('p1'));
    expect(Array.from(area.children)[2]!).toBe(layerOf(area, 'air')[0]!);
    bandSlot(area, 'ground', k('p1'));
    expect(area.firstElementChild).toBe(layerOf(area, 'ground')[0]!);
    bandSlot(area, 'surface', k('p1'));
    expect(area.lastElementChild).toBe(layerOf(area, 'surface')[0]!);
  });

  test('making a layer never moves or removes another child', () => {
    const area = div();
    const a = div();
    const b = div();
    area.append(a, b);
    bandSlot(area, 'ground', k('p1'));
    bandSlot(area, 'thrown', k('p1'));
    expect(a.parentElement).toBe(area);
    expect(b.parentElement).toBe(area);
    const kids = Array.from(area.children);
    expect(kids.indexOf(a)).toBeLessThan(kids.indexOf(b));
    expect(layerOf(area, 'ground')).toHaveLength(1);
    expect(layerOf(area, 'thrown')).toHaveLength(1);
  });

  test('bandSlot sets nothing on the area itself', () => {
    const area = div();
    bandSlot(area, 'air', k('p1'));
    expect(area.attributes).toHaveLength(0);
    expect(layerOf(area, 'air')).toHaveLength(1);
  });
});

describe('the slot', () => {
  test('is a div with data-kb-band-slot, an empty value, and the inline style of an overlay with no z-index', () => {
    const area = div();
    const slot = bandSlot(area, 'air', k('p1'));
    expect(slot.tagName).toBe('DIV');
    expect(slot.getAttribute('data-kb-band-slot')).toBe('');
    expect(slot.style.position).toBe('absolute');
    expect(slot.style.pointerEvents).toBe('none');
    expect(slot.style.top).toBe('0px');
    expect(slot.style.right).toBe('0px');
    expect(slot.style.bottom).toBe('0px');
    expect(slot.style.left).toBe('0px');
    expect(slot.style.zIndex).toBe('');
  });

  test('carries data-kb-play, and data-kb-piece only where a piece is given', () => {
    const area = div();
    const plain = bandSlot(area, 'air', k('p1'));
    const named = bandSlot(area, 'air', k('p1', T1, { piece: 'lid' }));
    expect(plain.getAttribute('data-kb-play')).toBe('p1');
    expect(plain.hasAttribute('data-kb-piece')).toBe(false);
    expect(named.getAttribute('data-kb-play')).toBe('p1');
    expect(named.getAttribute('data-kb-piece')).toBe('lid');
  });
});

describe('identity', () => {
  test('the same band, play and piece give the same element', () => {
    const area = div();
    expect(bandSlot(area, 'air', k('p1'))).toBe(bandSlot(area, 'air', k('p1')));
    expect(bandSlot(area, 'air', k('p1', T1, { piece: 'lid' }))).toBe(bandSlot(area, 'air', k('p1', T1, { piece: 'lid' })));
  });

  test('a different piece, play or band gives a different element', () => {
    const area = div();
    const base = bandSlot(area, 'air', k('p1'));
    expect(bandSlot(area, 'air', k('p1', T1, { piece: 'lid' }))).not.toBe(base);
    expect(bandSlot(area, 'air', k('p2'))).not.toBe(base);
    expect(bandSlot(area, 'thrown', k('p1'))).not.toBe(base);
    expect(layerOf(area, 'air')[0]!.contains(base)).toBe(true);
    expect(layerOf(area, 'air')[0]!.children).toHaveLength(3);
  });

  test('the same play and piece in two areas give two elements', () => {
    const a = div();
    const b = div();
    const sa = bandSlot(a, 'air', k('p1'));
    const sb = bandSlot(b, 'air', k('p1'));
    expect(sa).not.toBe(sb);
    expect(a.contains(sa)).toBe(true);
    expect(b.contains(sb)).toBe(true);
  });

  test('a later call with a different at or beneath returns the same element, unmoved, and counts a hold', () => {
    const area = div();
    const first = bandSlot(area, 'air', k('p2', '2026-01-02'));
    const other = bandSlot(area, 'air', k('p1', '2026-01-01'));
    expect(Array.from(layerOf(area, 'air')[0]!.children)).toEqual([other, first]);
    const again = bandSlot(area, 'air', k('p2', '2025-01-01', { beneath: true }));
    expect(again).toBe(first);
    expect(Array.from(layerOf(area, 'air')[0]!.children)).toEqual([other, first]);
    dropSlot(first);
    expect(first.isConnected || area.contains(first)).toBe(true);
    dropSlot(first);
    expect(area.contains(first)).toBe(false);
  });
});

describe('order within a layer', () => {
  const order = (area: HTMLElement) =>
    Array.from(layerOf(area, 'air')[0]!.children).map((s) => {
      const piece = s.getAttribute('data-kb-piece');
      return piece === null ? s.getAttribute('data-kb-play') : `${s.getAttribute('data-kb-play')}/${piece}`;
    });

  test('the spec example: c, a, a/lid, b', () => {
    const area = div();
    bandSlot(area, 'air', { play: 'b', at: '2026-01-02' });
    bandSlot(area, 'air', { play: 'a', at: '2026-01-01' });
    bandSlot(area, 'air', { play: 'c', at: '2026-01-03', beneath: true });
    bandSlot(area, 'air', { play: 'a', at: '2026-01-01', piece: 'lid' });
    expect(order(area)).toEqual(['c', 'a', 'a/lid', 'b']);
  });

  test('a slot made later is inserted at its place, not appended', () => {
    const area = div();
    bandSlot(area, 'air', k('z', '2026-03-01'));
    bandSlot(area, 'air', k('y', '2026-02-01'));
    bandSlot(area, 'air', k('x', '2026-01-01'));
    expect(order(area)).toEqual(['x', 'y', 'z']);
  });

  test('at is compared as a string, then play, then piece with an absent piece first', () => {
    const area = div();
    bandSlot(area, 'air', k('a', '2026-01-01', { piece: 'b' }));
    bandSlot(area, 'air', k('b', '2026-01-01'));
    bandSlot(area, 'air', k('a', '2026-01-01', { piece: 'a' }));
    bandSlot(area, 'air', k('a', '2026-01-01'));
    bandSlot(area, 'air', k('z', '2025-12-31'));
    expect(order(area)).toEqual(['z', 'a', 'a/a', 'a/b', 'b']);
    const kids = Array.from(layerOf(area, 'air')[0]!.children);
    expect(kids[1]!.getAttribute('data-kb-piece')).toBeNull();
  });

  test('beneath slots are ordered among themselves by at, play and piece', () => {
    const area = div();
    bandSlot(area, 'air', k('m', '2026-01-01'));
    bandSlot(area, 'air', k('t', '2026-01-05', { beneath: true }));
    bandSlot(area, 'air', k('s', '2026-01-02', { beneath: true }));
    bandSlot(area, 'air', k('r', '2026-01-02', { beneath: true, piece: 'x' }));
    bandSlot(area, 'air', k('r', '2026-01-02', { beneath: true }));
    bandSlot(area, 'air', k('q', '2026-01-02', { beneath: true }));
    expect(order(area)).toEqual(['q', 'r', 'r/x', 's', 't', 'm']);
  });

  test('a beneath slot with a later at is still below a non-beneath slot with an earlier one', () => {
    const area = div();
    bandSlot(area, 'air', k('early', '2020-01-01'));
    bandSlot(area, 'air', k('late', '2030-01-01', { beneath: true }));
    expect(order(area)).toEqual(['late', 'early']);
  });
});

describe('holds and drops', () => {
  test('a slot asked for twice stays after one dropSlot and is removed after the second', () => {
    const area = div();
    const slot = bandSlot(area, 'air', k('p1'));
    bandSlot(area, 'air', k('p1'));
    dropSlot(slot);
    expect(area.contains(slot)).toBe(true);
    expect(layerOf(area, 'air')).toHaveLength(1);
    dropSlot(slot);
    expect(area.contains(slot)).toBe(false);
  });

  test('the layer is removed with its last slot, and not before', () => {
    const area = div();
    const a = bandSlot(area, 'air', k('p1'));
    const b = bandSlot(area, 'air', k('p2'));
    dropSlot(a);
    expect(layerOf(area, 'air')).toHaveLength(1);
    expect(layerOf(area, 'air')[0]!.contains(b)).toBe(true);
    dropSlot(b);
    expect(layerOf(area, 'air')).toHaveLength(0);
  });

  test('other bands layers are untouched by it', () => {
    const area = div();
    const air = bandSlot(area, 'air', k('p1'));
    const ground = bandSlot(area, 'ground', k('p1'));
    const groundLayer = layerOf(area, 'ground')[0]!;
    dropSlot(air);
    expect(layerOf(area, 'air')).toHaveLength(0);
    expect(layerOf(area, 'ground')[0]!).toBe(groundLayer);
    expect(groundLayer.contains(ground)).toBe(true);
  });

  test('a slot made again after its removal is a new element in a new layer', () => {
    const area = div();
    const first = bandSlot(area, 'air', k('p1'));
    dropSlot(first);
    const second = bandSlot(area, 'air', k('p1'));
    expect(second).not.toBe(first);
    expect(area.contains(second)).toBe(true);
    expect(layerOf(area, 'air')).toHaveLength(1);
  });

  test('dropSlot on a removed slot, or more times than held, does nothing and throws nothing', () => {
    const area = div();
    const slot = bandSlot(area, 'air', k('p1'));
    const other = bandSlot(area, 'air', k('p2'));
    dropSlot(slot);
    expect(() => dropSlot(slot)).not.toThrow();
    expect(() => dropSlot(slot)).not.toThrow();
    expect(area.contains(other)).toBe(true);
    expect(layerOf(area, 'air')).toHaveLength(1);
  });

  test('a stale drop does not take a hold off a new slot made for the same key', () => {
    const area = div();
    const old = bandSlot(area, 'air', k('p1'));
    dropSlot(old);
    const fresh = bandSlot(area, 'air', k('p1'));
    dropSlot(old);
    expect(area.contains(fresh)).toBe(true);
  });
});

describe('areas are independent', () => {
  test('dropping a slot of one area touches no slot or layer of another, whatever its key', () => {
    const a = div();
    const b = div();
    const sa = bandSlot(a, 'air', k('p1'));
    const sb = bandSlot(b, 'air', k('p1'));
    const layerB = layerOf(b, 'air')[0]!;
    dropSlot(sa);
    expect(a.contains(sa)).toBe(false);
    expect(layerOf(a, 'air')).toHaveLength(0);
    expect(layerOf(b, 'air')[0]!).toBe(layerB);
    expect(layerB.contains(sb)).toBe(true);
  });
});
