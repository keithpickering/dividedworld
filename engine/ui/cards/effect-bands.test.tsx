/**
 * The effect bands' layers and slots (Tasks 1 and 2): `bandSlot` and `dropSlot` for real elements under jsdom, and `useBand` on top of them. The plan's
 * acceptance tests hold the spec's wording; these are the builder's own, written first.
 */
import { createPortal } from 'react-dom';
import { StrictMode, useRef, type ReactNode } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { BAND_Z, EFFECT_BANDS, bandSlot, dropSlot, useBand, type EffectBand, type SlotKey } from './effect-bands.ts';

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

  test('a slot isolates, so a z-index inside a piece never reaches past its slot: slot order is paint order', () => {
    const area = div();
    const slot = bandSlot(area, 'surface', { play: 'a', at: '2026-01-01' });
    expect(slot.style.isolation).toBe('isolate');
    expect(slot.style.zIndex).toBe('');
  });

  test('an absent piece goes before an empty-named one, asked in either order', () => {
    for (const first of [{ piece: '' }, {}]) {
      const area = div();
      bandSlot(area, 'air', { play: 'a', at: '2026-01-01', ...first });
      bandSlot(area, 'air', { play: 'a', at: '2026-01-01', ...('piece' in first ? {} : { piece: '' }) });
      expect(names(area, 'air')).toEqual(['a', 'a/']);
    }
  });

  test('two named pieces of one play are ordered by name, asked in either order', () => {
    for (const asked of [['b', 'a'], ['a', 'b']]) {
      const area = div();
      for (const piece of asked) bandSlot(area, 'air', { play: 'p', at: '2026-01-01', piece });
      expect(names(area, 'air')).toEqual(['p/a', 'p/b']);
    }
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

describe('useBand', () => {
  const KEY: SlotKey = { play: 'p1', at: '2026-01-01T00:00:00Z' };
  const bandLayers = (el: Element, band: string) => Array.from(el.children).filter((c) => c.getAttribute('data-kb-band') === band);

  /** Mounts `useBand` on a host and records the value of every commit. */
  function Probe(props: { band: EffectBand; k: SlotKey | null; seen?: (HTMLElement | null)[]; portal?: boolean; id?: string }) {
    const host = useRef<HTMLDivElement>(null);
    const slot = useBand(host, props.band, props.k);
    props.seen?.push(slot);
    return (
      <div ref={host} data-testid={props.id ?? 'host'}>
        {props.portal && slot ? createPortal(<i data-testid="piece" />, slot) : null}
      </div>
    );
  }
  const inArea = (children: ReactNode) => <div data-kb-content-area="" data-testid="area">{children}</div>;
  const lastOf = <T,>(xs: T[]) => xs[xs.length - 1];

  afterEach(cleanup);

  test('a host in an area gets the air slot of the area, after the first commit', () => {
    const seen: (HTMLElement | null)[] = [];
    render(inArea(<Probe band="air" k={KEY} seen={seen} />));
    const area = screen.getByTestId('area');
    expect(seen[0]).toBeNull();
    expect(lastOf(seen)!.parentElement).toBe(bandLayers(area, 'air')[0]);
    expect(bandSlot(area, 'air', KEY)).toBe(lastOf(seen));
  });

  test('a host with no area gets its slot in the host element', () => {
    const seen: (HTMLElement | null)[] = [];
    render(<Probe band="surface" k={KEY} seen={seen} />);
    expect(lastOf(seen)!.parentElement).toBe(bandLayers(screen.getByTestId('host'), 'surface')[0]);
  });

  test('a host in a row layer or cover under the area gets its slot in the host element', () => {
    for (const cls of ['kb-row-layer', 'kb-row-cover']) {
      const seen: (HTMLElement | null)[] = [];
      render(inArea(<div className={cls}><Probe band="air" k={KEY} seen={seen} /></div>));
      expect(bandLayers(screen.getByTestId('area'), 'air')).toHaveLength(0);
      expect(bandLayers(screen.getByTestId('host'), 'air')).toHaveLength(1);
      expect(lastOf(seen)).not.toBeNull();
      cleanup();
    }
  });

  test('two components with one band and key share a slot; it goes with the last of them', () => {
    function Two(props: { a: boolean; b: boolean }) {
      return inArea(<>{props.a && <Probe band="air" k={KEY} id="a" />}{props.b && <Probe band="air" k={KEY} id="b" />}</>);
    }
    const { rerender } = render(<Two a b />);
    const area = screen.getByTestId('area');
    expect(bandLayers(area, 'air')[0]!.children).toHaveLength(1);
    rerender(<Two a b={false} />);
    expect(bandLayers(area, 'air')[0]!.children).toHaveLength(1);
    rerender(<Two a={false} b={false} />);
    expect(bandLayers(area, 'air')).toHaveLength(0);
  });

  test('a null key makes no layer; a key arriving gives a slot, and going back drops it', () => {
    const seen: (HTMLElement | null)[] = [];
    const { rerender } = render(inArea(<Probe band="air" k={null} seen={seen} />));
    const area = screen.getByTestId('area');
    expect(lastOf(seen)).toBeNull();
    expect(bandLayers(area, 'air')).toHaveLength(0);
    rerender(inArea(<Probe band="air" k={KEY} seen={seen} />));
    expect(lastOf(seen)).not.toBeNull();
    expect(bandLayers(area, 'air')).toHaveLength(1);
    rerender(inArea(<Probe band="air" k={null} seen={seen} />));
    expect(lastOf(seen)).toBeNull();
    expect(bandLayers(area, 'air')).toHaveLength(0);
  });

  test('a change of play or piece or band gives a new slot and no committed value is null across it', () => {
    for (const [from, to, band2] of [
      [KEY, { ...KEY, play: 'p2' }, 'air'],
      [KEY, { ...KEY, piece: 'lid' }, 'air'],
      [KEY, KEY, 'thrown'],
    ] as const) {
      const seen: (HTMLElement | null)[] = [];
      const { rerender } = render(inArea(<Probe band="air" k={from} seen={seen} />));
      const first = lastOf(seen)!;
      const before = seen.length;
      rerender(inArea(<Probe band={band2} k={to} seen={seen} />));
      expect(seen.slice(before - 1).every((s) => s !== null)).toBe(true);
      expect(lastOf(seen)).not.toBe(first);
      expect(first.isConnected).toBe(false);
      expect(lastOf(seen)!.isConnected).toBe(true);
      cleanup();
    }
  });

  test('a change to at or beneath alone asks for nothing: same slot, same holds', () => {
    const seen: (HTMLElement | null)[] = [];
    const { rerender, unmount } = render(inArea(<Probe band="air" k={KEY} seen={seen} />));
    const first = lastOf(seen)!;
    rerender(inArea(<Probe band="air" k={{ ...KEY, at: '2027-01-01T00:00:00Z', beneath: true }} seen={seen} />));
    expect(lastOf(seen)).toBe(first);
    const area = screen.getByTestId('area');
    expect(bandLayers(area, 'air')[0]!.children).toHaveLength(1);
    unmount();
    expect(first.parentElement).toBeNull();
  });

  test('under StrictMode the holds balance: one component, one hold, gone on unmount', () => {
    const seen: (HTMLElement | null)[] = [];
    const { unmount } = render(<StrictMode>{inArea(<Probe band="air" k={KEY} seen={seen} />)}</StrictMode>);
    const slot = lastOf(seen)!;
    const area = screen.getByTestId('area');
    expect(bandLayers(area, 'air')[0]!.children).toHaveLength(1);
    expect(slot.isConnected).toBe(true);
    dropSlot(slot);
    expect(slot.isConnected).toBe(false);
    unmount();
  });

  test('a host element replaced in the same area asks again, takes no hold of its own, and the slot goes with the component', () => {
    function Swap(props: { id: string }) {
      const host = useRef<HTMLDivElement>(null);
      const slot = useBand(host, 'air', KEY);
      return <div key={props.id} ref={host} data-testid="host">{slot ? 'in' : 'out'}</div>;
    }
    const { rerender, unmount } = render(inArea(<Swap id="one" />));
    const area = screen.getByTestId('area');
    const slot = bandLayers(area, 'air')[0]!.firstElementChild as HTMLElement;
    rerender(inArea(<Swap id="two" />));
    expect(bandLayers(area, 'air')[0]!.firstElementChild, 'the same slot again').toBe(slot);
    unmount();
    expect(slot.parentElement, 'one hold was given back on the swap, the last on unmount').toBeNull();
  });

  test('a host mounted after the key is given gets its slot with the next commit', () => {
    function Late(props: { shown: boolean; seen: (HTMLElement | null)[] }) {
      const host = useRef<HTMLDivElement>(null);
      const slot = useBand(host, 'air', KEY);
      props.seen.push(slot);
      return props.shown ? <div ref={host} data-testid="host" /> : null;
    }
    const seen: (HTMLElement | null)[] = [];
    const { rerender } = render(inArea(<Late shown={false} seen={seen} />));
    expect(lastOf(seen)).toBeNull();
    rerender(inArea(<Late shown seen={seen} />));
    const slot = lastOf(seen);
    expect(slot).not.toBeNull();
    expect(bandLayers(screen.getByTestId('area'), 'air')[0]!.contains(slot!)).toBe(true);
  });

  test('on a change of play the old slot goes only once the piece is in the new one', () => {
    render(inArea(<Probe band="air" k={KEY} portal />));
    const remove = vi.spyOn(Element.prototype, 'remove');
    const piecesElsewhere: number[] = [];
    remove.mockImplementation(function (this: Element) {
      if (this.hasAttribute('data-kb-band-slot')) {
        piecesElsewhere.push(Array.from(document.querySelectorAll('[data-testid="piece"]')).filter((p) => !this.contains(p)).length);
      }
      this.parentNode?.removeChild(this);
    });
    try {
      render(inArea(<Probe band="air" k={{ ...KEY, play: 'p2' }} portal />), { container: screen.getByTestId('area').parentElement! });
    } finally {
      remove.mockRestore();
    }
    expect(piecesElsewhere).toEqual([1]);
  });

  test('the area is found once per ask: a host that moves is not followed', () => {
    const seen: (HTMLElement | null)[] = [];
    render(<>{inArea(<Probe band="air" k={KEY} seen={seen} />)}<div data-kb-content-area="" data-testid="other" /></>);
    const slot = lastOf(seen)!;
    screen.getByTestId('other').appendChild(screen.getByTestId('host'));
    expect(slot.closest('[data-testid="area"]')).toBe(screen.getByTestId('area'));
  });

  test('a piece portaled into the slot is in the layer, and its click reaches the portal parent', () => {
    const onClick = vi.fn();
    function Parent() {
      return <div onClick={onClick}>{inArea(<Probe band="air" k={KEY} portal />)}</div>;
    }
    render(<Parent />);
    const piece = screen.getByTestId('piece');
    expect(piece.parentElement!.parentElement!.getAttribute('data-kb-band')).toBe('air');
    fireEvent.click(piece);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
