/**
 * The effect bands' layers and slots (Tasks 1 and 2): `bandSlot` and `dropSlot` for real elements under jsdom, and `useBand` on top of them. The plan's
 * acceptance tests hold the spec's wording; these are the builder's own, written first.
 */
import { createPortal } from 'react-dom';
import { StrictMode, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import threadCss from '../thread/thread.css?raw';
import momentCss from './moment.css?raw';
import { BAND_Z, BandPlace, EFFECT_BANDS, bandSlot, dropSlot, earliestKey, useBand, useSharedBand, type EffectBand, type SlotKey } from './effect-bands.ts';

const div = () => document.createElement('div');
const layers = (area: HTMLElement, band: EffectBand) =>
  Array.from(area.children).filter((c) => c.getAttribute('data-kb-band') === band) as HTMLElement[];
const names = (area: HTMLElement, band: EffectBand) =>
  Array.from(layers(area, band)[0]!.children).map((s) => {
    const piece = s.getAttribute('data-kb-piece');
    return piece === null ? s.getAttribute('data-kb-play') : `${s.getAttribute('data-kb-play')}/${piece}`;
  });

describe('bands', () => {
  test('the six bands and their z-indexes', () => {
    expect([...EFFECT_BANDS]).toEqual(['ground', 'surface', 'thrown', 'air', 'reach', 'screen']);
    expect({ ...BAND_Z }).toEqual({ ground: -1, surface: 10, thrown: 20, air: 30, reach: 37, screen: 40 });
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

  test('the area is found once per ask: a host moved by nothing that says so is not followed', () => {
    const seen: (HTMLElement | null)[] = [];
    render(<>{inArea(<Probe band="air" k={KEY} seen={seen} />)}<div data-kb-content-area="" data-testid="other" /></>);
    const slot = lastOf(seen)!;
    screen.getByTestId('other').appendChild(screen.getByTestId('host'));
    expect(slot.closest('[data-testid="area"]')).toBe(screen.getByTestId('area'));
  });

  /**
   * A takeover as Stick Around is one: the words are one element, made once, that the children are portaled into for the effect's life, and it is moved with
   * `appendChild` between its home in the area and a view that is no area, never remounting what it holds. It says where the words are through `BandPlace`.
   */
  function Mover(props: { away: boolean; children: ReactNode }) {
    const [words] = useState(() => document.createElement('div'));
    const home = useRef<HTMLDivElement>(null);
    const view = useRef<HTMLDivElement>(null);
    return (
      <>
        <div data-kb-content-area="" data-testid="area"><div ref={home} /></div>
        <div data-testid="view" ref={view} />
        {createPortal(
          <BandPlace.Provider value={props.away ? 'away' : 'home'}>
            {/* The words are moved by the first thing inside them, so the move is done before the effects inside run their layout effects. */}
            <MoveWords words={words} into={props.away ? view : home} />
            {props.children}
          </BandPlace.Provider>,
          words,
        )}
      </>
    );
  }
  function MoveWords({ words, into }: { words: HTMLElement; into: { readonly current: HTMLElement | null } }) {
    useLayoutEffect(() => {
      const to = into.current;
      if (to && words.parentElement !== to) to.appendChild(words);
    });
    return null;
  }
  /** Where the piece stands when the commit's layout effects run, before the browser paints: after the probe, so its layout effects have run. */
  function Spy({ seen }: { seen: string[] }) {
    useLayoutEffect(() => {
      const piece = document.querySelector('[data-testid="piece"]');
      seen.push(piece?.closest('[data-testid="view"]') ? 'view' : piece?.closest('[data-testid="area"]') ? 'area' : 'none');
    });
    return null;
  }

  test('the slot moves before the browser paints: in the commit that moves the words, the piece is with them by the layout phase', () => {
    const at: string[] = [];
    const { rerender } = render(<Mover away={false}><Probe band="air" k={KEY} portal /><Spy seen={at} /></Mover>);
    expect(screen.getByTestId('piece').closest('[data-testid="area"]')).toBe(screen.getByTestId('area'));
    at.length = 0;
    rerender(<Mover away><Probe band="air" k={KEY} portal /><Spy seen={at} /></Mover>);
    expect(at[0], 'the first layout phase after the move').toBe('view');
    at.length = 0;
    rerender(<Mover away={false}><Probe band="air" k={KEY} portal /><Spy seen={at} /></Mover>);
    expect(at[0]).toBe('area');
  });

  test('a takeover that says it moved the host is followed: the same slot moves, into the host where the view has no area and back into the area, and its piece is never remounted', () => {
    const seen: (HTMLElement | null)[] = [];
    const { rerender } = render(<Mover away={false}><Probe band="air" k={KEY} seen={seen} portal /></Mover>);
    const area = screen.getByTestId('area');
    const slot = lastOf(seen)!;
    const piece = screen.getByTestId('piece');
    expect(slot.closest('[data-testid="area"]')).toBe(area);
    rerender(<Mover away><Probe band="air" k={KEY} seen={seen} portal /></Mover>);
    expect(lastOf(seen)).toBe(slot);
    expect(slot.parentElement!.getAttribute('data-kb-band')).toBe('air');
    expect(slot.parentElement!.parentElement).toBe(screen.getByTestId('host'));
    expect(screen.getByTestId('piece'), 'the same piece, never remounted').toBe(piece);
    expect(piece.closest('[data-testid="view"]')).toBe(screen.getByTestId('view'));
    expect(bandLayers(area, 'air'), 'the layer it left, empty, is gone').toHaveLength(0);
    rerender(<Mover away={false}><Probe band="air" k={KEY} seen={seen} portal /></Mover>);
    expect(lastOf(seen)).toBe(slot);
    expect(slot.parentElement!.parentElement).toBe(area);
    expect(screen.getByTestId('piece')).toBe(piece);
    expect(bandLayers(screen.getByTestId('host'), 'air'), 'nothing is left in the host').toHaveLength(0);
    expect(seen.every((v, i) => i === 0 || v === slot), 'one slot throughout').toBe(true);
  });

  test('a moved slot keeps its place among the other slots of its new layer, and its hold goes with it', () => {
    const seen: (HTMLElement | null)[] = [];
    const late = { play: 'p9', at: '2026-06-01T00:00:00Z' };
    const { rerender, unmount } = render(<Mover away={false}><Probe band="air" k={KEY} seen={seen} /></Mover>);
    const slot = lastOf(seen)!;
    /* A slot of a later play already in the host's own layer (as one asked for in the view would be). */
    const host = screen.getByTestId('host');
    const other = bandSlot(host, 'air', late);
    rerender(<Mover away><Probe band="air" k={KEY} seen={seen} /></Mover>);
    expect(Array.from(other.parentElement!.children)).toEqual([slot, other]);
    unmount();
    expect(slot.isConnected, 'its hold was carried with it, and given back').toBe(false);
    dropSlot(other);
  });

  test('a place that changes while the host stays in the same area leaves the slot where it stands', () => {
    const seen: (HTMLElement | null)[] = [];
    const at = (v: string) => inArea(<BandPlace.Provider value={v}><Probe band="air" k={KEY} seen={seen} portal /></BandPlace.Provider>);
    const { rerender } = render(at('one'));
    const slot = lastOf(seen)!;
    const layer = slot.parentElement;
    const piece = screen.getByTestId('piece');
    rerender(at('two'));
    expect(lastOf(seen)).toBe(slot);
    expect(slot.parentElement).toBe(layer);
    expect(screen.getByTestId('piece')).toBe(piece);
    expect(bandLayers(screen.getByTestId('area'), 'air')).toHaveLength(1);
  });

  test('a takeover that re-renders without saying it moved asks for nothing', () => {
    const seen: (HTMLElement | null)[] = [];
    const { rerender } = render(<Mover away={false}><Probe band="air" k={KEY} seen={seen} /></Mover>);
    const first = lastOf(seen)!;
    rerender(<Mover away={false}><Probe band="air" k={KEY} seen={seen} /></Mover>);
    expect(lastOf(seen)).toBe(first);
    expect(bandLayers(screen.getByTestId('area'), 'air')[0]!.children).toHaveLength(1);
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

describe("a slot shared by all of a card's plays on a post", () => {
  const play = (id: string, playedAt: string) => ({ id, playedAt });

  test('the key is the earliest play by playedAt, then id, whatever order the plays are given in', () => {
    expect(earliestKey([play('b', '2026-01-02'), play('a', '2026-01-03'), play('c', '2026-01-01')])).toEqual({ play: 'c', at: '2026-01-01' });
    expect(earliestKey([play('z', '2026-01-01'), play('y', '2026-01-01')])).toEqual({ play: 'y', at: '2026-01-01' });
    expect(earliestKey([play('q', '2026-01-05')], 'world')).toEqual({ play: 'q', at: '2026-01-05', piece: 'world' });
    expect(earliestKey([])).toBeNull();
  });

  function Shared(props: { plays: readonly { id: string; playedAt: string }[]; seen: (HTMLElement | null)[] }) {
    const host = useRef<HTMLDivElement>(null);
    const slot = useSharedBand(host, 'thrown', props.plays);
    props.seen.push(slot);
    return <div ref={host} />;
  }

  test("one slot for all the plays, placed by the earliest, kept for the effect's life as plays come and go", () => {
    const seen: (HTMLElement | null)[] = [];
    const { rerender, unmount } = render(<div data-kb-content-area="" data-testid="area"><Shared plays={[play('b', '2026-01-02'), play('a', '2026-01-01')]} seen={seen} /></div>);
    const slot = seen[seen.length - 1]!;
    expect(slot.getAttribute('data-kb-play')).toBe('a');
    rerender(<div data-kb-content-area="" data-testid="area"><Shared plays={[play('b', '2026-01-02'), play('c', '2026-01-03')]} seen={seen} /></div>);
    expect(seen[seen.length - 1], 'the earliest play gone (run out, reversed): the slot stays').toBe(slot);
    rerender(<div data-kb-content-area="" data-testid="area"><Shared plays={[play('0', '2025-12-31'), play('b', '2026-01-02')]} seen={seen} /></div>);
    expect(seen[seen.length - 1], 'an earlier play arriving later moves nothing').toBe(slot);
    expect(screen.getByTestId('area').querySelectorAll('[data-kb-band-slot]')).toHaveLength(1);
    unmount();
    expect(slot.isConnected).toBe(false);
  });

  test('with no play there is no slot, and the first play to come places it', () => {
    const seen: (HTMLElement | null)[] = [];
    const { rerender } = render(<div data-kb-content-area=""><Shared plays={[]} seen={seen} /></div>);
    expect(seen[seen.length - 1]).toBeNull();
    rerender(<div data-kb-content-area=""><Shared plays={[play('d', '2026-01-04')]} seen={seen} /></div>);
    expect(seen[seen.length - 1]!.getAttribute('data-kb-play')).toBe('d');
  });

  test("among other plays' slots in the band, the shared slot stands where its earliest play does", () => {
    const area = document.body.appendChild(document.createElement('div'));
    area.setAttribute('data-kb-content-area', '');
    const other = bandSlot(area, 'thrown', { play: 'h', at: '2026-01-02' });
    const seen: (HTMLElement | null)[] = [];
    render(<Shared plays={[play('late', '2026-01-03'), play('early', '2026-01-01')]} seen={seen} />, { container: area.appendChild(document.createElement('div')) });
    const layer = other.parentElement!;
    expect(Array.from(layer.children).map((c) => c.getAttribute('data-kb-play'))).toEqual(['early', 'h']);
    cleanup();
    dropSlot(other);
    area.remove();
  });
});

describe('what the engine lifts over the ink, among the bands (#1911)', () => {
  const z = (css: string, selector: string) => {
    const body = new RegExp(`(?:^|\\n)${selector.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}\\s*\\{([^}]*)\\}`, 'u').exec(css)?.[1] ?? '';
    return Number(/z-index:\s*(-?\d+)/u.exec(body)?.[1]);
  };
  test('a lifted thing stands over surface and under thrown: a stain or a sticker never hides it, and a chair, a head, smoke and the tape pass over it', () => {
    const lifted = z(threadCss, '[data-kb-content-area] [data-kb-over-ink]');
    expect(lifted).toBeGreaterThan(BAND_Z.surface);
    expect(lifted).toBeLessThan(BAND_Z.thrown);
  });
  test('the ORIGIN box stands over air and under screen: falling effects pass under it, as the rest of the opening post does, and the tape is over it (the owner, #1911)', () => {
    const box = z(threadCss, '[data-kb-content-area] :where(.kb-origin)[data-kb-over-ink]');
    expect(box).toBeGreaterThan(BAND_Z.air);
    expect(box).toBeLessThan(BAND_Z.screen);
  });
  test('what a reader catches or presses (`reach`) stands over the ORIGIN box and under the tape: a head passing over the box is on top of it (the owner, #1911)', () => {
    const box = z(threadCss, '[data-kb-content-area] :where(.kb-origin)[data-kb-over-ink]');
    expect(BAND_Z.reach).toBeGreaterThan(box);
    expect(BAND_Z.reach).toBeLessThan(BAND_Z.screen);
  });
  test("the moment's ring, its tag and its list stand just over what is lifted, and under thrown too", () => {
    const lifted = z(threadCss, '[data-kb-content-area] [data-kb-over-ink]');
    for (const sel of ['.kb-moment-ring', '.kb-moment-tag', '[data-kb-content-area] .kb-moment-tag[data-kb-over-ink]', '.kb-moment-list']) {
      expect(z(momentCss, sel), sel).toBeGreaterThan(lifted);
      expect(z(momentCss, sel), sel).toBeLessThan(BAND_Z.thrown);
    }
  });
});
