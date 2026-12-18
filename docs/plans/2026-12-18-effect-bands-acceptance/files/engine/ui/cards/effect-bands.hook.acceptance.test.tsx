/**
 * Acceptance (the effect bands plan, Task 2): `useBand`, the hook that gives a piece its slot in the content area it
 * stands in. Under Vitest with jsdom, with no stylesheet.
 */
import { createPortal } from 'react-dom';
import { useRef, useState, type ReactNode } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { bandSlot, dropSlot, useBand, type EffectBand, type SlotKey } from './effect-bands.ts';

afterEach(cleanup);

const KEY: SlotKey = { play: 'p1', at: '2026-01-01T00:00:00Z' };
const layersIn = (el: Element, band: string) => Array.from(el.children).filter((c) => c.getAttribute('data-kb-band') === band);

/** Mounts `useBand` on a host, and records every value it returns on a commit. */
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

const area = (children: ReactNode) => <div data-kb-content-area="" data-testid="area">{children}</div>;
const last = <T,>(xs: T[]) => xs[xs.length - 1];

describe('useBand', () => {
  test('after the first commit gives the slot bandSlot would give, a child of the area air layer', () => {
    const seen: (HTMLElement | null)[] = [];
    render(area(<Probe band="air" k={KEY} seen={seen} />));
    const el = screen.getByTestId('area');
    const slot = last(seen)!;
    expect(slot).not.toBeNull();
    const layer = layersIn(el, 'air');
    expect(layer).toHaveLength(1);
    expect(slot.parentElement).toBe(layer[0]!);
    expect(bandSlot(el, 'air', KEY)).toBe(slot);
  });

  test('a host outside any content area gets its slot in the host element itself', () => {
    const seen: (HTMLElement | null)[] = [];
    render(<Probe band="air" k={KEY} seen={seen} />);
    const host = screen.getByTestId('host');
    expect(last(seen)).not.toBeNull();
    expect(layersIn(host, 'air')).toHaveLength(1);
    expect(last(seen)!.parentElement).toBe(layersIn(host, 'air')[0]!);
  });

  test('a host in a kb-row-layer or kb-row-cover inside the area gets its slot in the host element', () => {
    for (const cls of ['kb-row-layer', 'kb-row-cover']) {
      const seen: (HTMLElement | null)[] = [];
      render(area(<div className={cls}><Probe band="air" k={KEY} seen={seen} /></div>));
      const el = screen.getByTestId('area');
      expect(layersIn(el, 'air')).toHaveLength(0);
      expect(layersIn(screen.getByTestId('host'), 'air')).toHaveLength(1);
      expect(last(seen)).not.toBeNull();
      cleanup();
    }
  });

  test('a host in a row layer or cover with no area above it gets its slot in the host element', () => {
    for (const cls of ['kb-row-layer', 'kb-row-cover']) {
      const seen: (HTMLElement | null)[] = [];
      render(<div className={cls}><Probe band="air" k={KEY} seen={seen} /></div>);
      expect(layersIn(screen.getByTestId('host'), 'air')).toHaveLength(1);
      expect(last(seen)).not.toBeNull();
      cleanup();
    }
  });

  test('two components with the same band and key share one slot, held twice', () => {
    const a: (HTMLElement | null)[] = [];
    const b: (HTMLElement | null)[] = [];
    function Two(p: { one: boolean; two: boolean }) {
      return area(<>{p.one ? <Probe band="air" k={KEY} seen={a} id="h1" /> : null}{p.two ? <Probe band="air" k={KEY} seen={b} id="h2" /> : null}</>);
    }
    const { rerender } = render(<Two one two />);
    const el = screen.getByTestId('area');
    expect(last(a)).not.toBeNull();
    expect(last(a)).toBe(last(b));
    const slot = last(a)!;
    rerender(<Two one={false} two />);
    expect(el.contains(slot)).toBe(true);
    rerender(<Two one={false} two={false} />);
    expect(el.contains(slot)).toBe(false);
    expect(layersIn(el, 'air')).toHaveLength(0);
  });

  test('unmounting removes the slot and its layer', () => {
    const seen: (HTMLElement | null)[] = [];
    const { unmount } = render(area(<Probe band="air" k={KEY} seen={seen} />));
    const el = screen.getByTestId('area');
    const slot = last(seen)!;
    unmount();
    expect(slot.isConnected).toBe(false);
    expect(el.contains(slot)).toBe(false);
  });

  test('a null key returns null and makes no layer', () => {
    const seen: (HTMLElement | null)[] = [];
    render(area(<Probe band="air" k={null} seen={seen} />));
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((s) => s === null)).toBe(true);
    expect(layersIn(screen.getByTestId('area'), 'air')).toHaveLength(0);
    cleanup();
    const control: (HTMLElement | null)[] = [];
    render(area(<Probe band="air" k={KEY} seen={control} />));
    expect(last(control)).not.toBeNull();
  });

  test('a key that goes from null to a key gives a slot, and back to null drops it', () => {
    const seen: (HTMLElement | null)[] = [];
    const { rerender } = render(area(<Probe band="air" k={null} seen={seen} />));
    const el = screen.getByTestId('area');
    rerender(area(<Probe band="air" k={KEY} seen={seen} />));
    const slot = last(seen)!;
    expect(slot).not.toBeNull();
    expect(el.contains(slot)).toBe(true);
    rerender(area(<Probe band="air" k={null} seen={seen} />));
    expect(last(seen)).toBeNull();
    expect(el.contains(slot)).toBe(false);
    expect(layersIn(el, 'air')).toHaveLength(0);
  });

  test('changing the band gives a new slot in the new layer and drops the old', () => {
    const seen: (HTMLElement | null)[] = [];
    const { rerender } = render(area(<Probe band="air" k={KEY} seen={seen} />));
    const el = screen.getByTestId('area');
    const old = last(seen)!;
    rerender(area(<Probe band="thrown" k={KEY} seen={seen} />));
    const now = last(seen)!;
    expect(now).not.toBe(old);
    expect(now.parentElement).toBe(layersIn(el, 'thrown')[0]!);
    expect(el.contains(old)).toBe(false);
    expect(layersIn(el, 'air')).toHaveLength(0);
  });

  test('changing key.play or key.piece drops the old slot, returns a new one, and none committed after is null', () => {
    for (const next of [{ ...KEY, play: 'p2' }, { ...KEY, piece: 'lid' }]) {
      const seen: (HTMLElement | null)[] = [];
      const { rerender } = render(area(<Probe band="air" k={KEY} seen={seen} />));
      const el = screen.getByTestId('area');
      const old = last(seen)!;
      const before = seen.length;
      rerender(area(<Probe band="air" k={next} seen={seen} />));
      const after = seen.slice(before);
      expect(after.length).toBeGreaterThan(0);
      expect(after.every((s) => s !== null)).toBe(true);
      expect(last(seen)).not.toBe(old);
      expect(el.contains(old)).toBe(false);
      expect(el.contains(last(seen)!)).toBe(true);
      cleanup();
    }
  });

  test('a change to at or beneath alone keeps the same element', () => {
    const seen: (HTMLElement | null)[] = [];
    const { rerender } = render(area(<Probe band="air" k={KEY} seen={seen} />));
    const el = screen.getByTestId('area');
    const slot = last(seen)!;
    const before = seen.length;
    rerender(area(<Probe band="air" k={{ ...KEY, at: '2030-01-01T00:00:00Z', beneath: true }} seen={seen} />));
    expect(seen.slice(before).every((s) => s === slot)).toBe(true);
    expect(last(seen)).toBe(slot);
    expect(el.contains(slot)).toBe(true);
    expect(layersIn(el, 'air')).toHaveLength(1);
    rerender(area(null));
    expect(el.contains(slot)).toBe(false);
  });

  test('the slot is held by the hook: it outlives another holder dropping its own hold', () => {
    const seen: (HTMLElement | null)[] = [];
    render(area(<Probe band="air" k={KEY} seen={seen} />));
    const el = screen.getByTestId('area');
    const slot = last(seen)!;
    const again = bandSlot(el, 'air', KEY);
    expect(again).toBe(slot);
    dropSlot(again);
    expect(el.contains(slot)).toBe(true);
  });

  test('a piece portaled into the slot is in the band layer, and a click reaches the portal parent onClick', () => {
    const onClick = vi.fn();
    function Wrap() {
      const [n, setN] = useState(0);
      return (
        <div onClick={() => { onClick(); setN(n + 1); }}>
          {area(<Probe band="air" k={KEY} portal />)}
        </div>
      );
    }
    render(<Wrap />);
    const piece = screen.getByTestId('piece');
    const layer = layersIn(screen.getByTestId('area'), 'air')[0]!;
    expect(layer.contains(piece)).toBe(true);
    fireEvent.click(piece);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
