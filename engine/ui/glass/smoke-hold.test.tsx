/**
 * The smoke's hold (#1495, the owner's answer of 2026-12-08: pause the haze under overlays): while a modal layer covers
 * the page, the root says so (`data-kb-smoke-held`, which base.css turns into `animation-play-state: paused`), and the
 * smoke's clock stands still with it, so a window that mounts after a hold is in phase with the layers that were
 * paused and resumed ("the drift is one clock", Smoke.tsx).
 */
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { Modal, useModalLayer } from '../modal.tsx';
import { renderInWorld } from '../test-world.tsx';
import { Overlay } from './Overlay.tsx';
import { driftOffset, HELD, holdSmoke, isFullyHeld, isLayerHeld, PAGE_LAYER, smokeClock, useSmokeHeld } from './smoke-hold.ts';

const held = () => document.documentElement.hasAttribute(HELD);

afterEach(cleanup);

describe('the smoke clock', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(0); vi.spyOn(performance, 'now').mockImplementation(() => Date.now()); });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  test('runs with the page, stands still while held, and carries on from where it stood', () => {
    const before = smokeClock();
    vi.advanceTimersByTime(1000);
    expect(smokeClock() - before).toBeCloseTo(1, 3);
    const release = holdSmoke();
    expect(held()).toBe(true);
    const at = smokeClock();
    vi.advanceTimersByTime(7000);
    expect(smokeClock()).toBeCloseTo(at, 3);
    release();
    expect(held()).toBe(false);
    expect(smokeClock()).toBeCloseTo(at, 3);
    vi.advanceTimersByTime(2000);
    expect(smokeClock() - at).toBeCloseTo(2, 3);
  });

  test('holds nest: it is held until the last release, and a release is made once', () => {
    const a = holdSmoke();
    const b = holdSmoke();
    a(); a();
    expect(held()).toBe(true);
    b();
    expect(held()).toBe(false);
  });
});

describe('where a held layer stands (#1505)', () => {
  test('is the drift\'s own curve: ease-in-out there and back, a layer\'s phase being the clock modulo its two runs', () => {
    const at = (clock: number) => driftOffset(28, 120, clock);
    expect(at(0)).toBeCloseTo(0, 9);
    expect(at(28)).toBeCloseTo(120, 9);
    expect(at(56)).toBeCloseTo(0, 9);
    expect(at(14)).toBeCloseTo(60, 6);
    /* The curve at a quarter of the run, solved apart from the code (cubic-bezier(.42, 0, .58, 1)): 0.12916 of the travel. */
    expect(at(7)).toBeCloseTo(120 * 0.1291619, 4);
    expect(at(21)).toBeCloseTo(120 * 0.8708381, 4);
    /* Back is there played backward, and the clock goes round. */
    expect(at(28 + 7)).toBeCloseTo(at(28 - 7), 9);
    expect(at(56 * 5 + 7)).toBeCloseTo(at(7), 6);
    expect(at(-49)).toBeCloseTo(at(7), 6);
  });

  test('the hook follows the hold', async () => {
    function Probe() { return <p>{useSmokeHeld() ? 'held' : 'free'}</p>; }
    render(<Probe />);
    expect(screen.getByText('free')).toBeTruthy();
    let release = () => {};
    act(() => { release = holdSmoke(); });
    expect(screen.getByText('held')).toBeTruthy();
    act(() => { release(); });
    expect(screen.getByText('free')).toBeTruthy();
  });
});

function Opener({ glass = true }: { readonly glass?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Open</button>
      {open && (glass
        ? <Overlay title="Turn Pipewrench" surface="turn" onClose={() => setOpen(false)}><button type="button">Inside</button></Overlay>
        : <Modal title="A dialog" onClose={() => setOpen(false)}><button type="button">Inside</button></Modal>)}
    </>
  );
}

describe('a modal layer holds the smoke', () => {
  for (const glass of [true, false]) {
    test(`${glass ? "the glass's overlay" : "the board's modal"}: held while open, drifting again after`, async () => {
      renderInWorld(<Opener glass={glass} />, { path: '/characters' });
      expect(held()).toBe(false);
      await userEvent.click(await screen.findByRole('button', { name: 'Open' }));
      expect(held()).toBe(true);
      await userEvent.keyboard('{Escape}');
      await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
      expect(held()).toBe(false);
    });
  }
});

describe('which layer a hold holds', () => {
  const releases: (() => void)[] = [];
  const hold = (h?: Parameters<typeof holdSmoke>[0]) => { const f = holdSmoke(h); releases.push(f); return f; };
  afterEach(() => { for (const f of releases.splice(0)) f(); });

  test('holds nothing with no hold, everything under a full hold, and all but the newest modal\'s own layer under modal holds', () => {
    expect(isLayerHeld(PAGE_LAYER)).toBe(false);
    const a = hold({ kind: 'modal', layer: 'a' });
    expect([isLayerHeld(PAGE_LAYER), isLayerHeld('a'), isFullyHeld()]).toEqual([true, false, false]);
    hold({ kind: 'modal', layer: 'b' });
    expect([isLayerHeld('a'), isLayerHeld('b')]).toEqual([true, false]);
    a();
    expect([isLayerHeld('a'), isLayerHeld('b')]).toEqual([true, false]);
    hold();
    expect([isLayerHeld('b'), isFullyHeld()]).toEqual([true, true]);
  });
});

describe('what a layer says it holds', () => {
  function Probe({ smoke, seen }: { readonly smoke?: 'modal' | 'full'; readonly seen: { layer: string } }) {
    const l = useModalLayer({ onClose: () => {}, ...(smoke ? { smoke } : {}) });
    seen.layer = l.smokeLayer;
    return <div ref={l.overlay}><div ref={l.box} tabIndex={-1} /></div>;
  }
  const standing = (layer: string) => ({ full: isFullyHeld(), page: isLayerHeld(PAGE_LAYER), own: isLayerHeld(layer) });

  test('useModalLayer holds as a modal by default, and names its own layer, which that hold leaves moving', () => {
    const seen = { layer: '' };
    render(<Probe seen={seen} />);
    expect(standing(seen.layer)).toEqual({ full: false, page: true, own: false });
  });

  test('useModalLayer({ smoke: \'full\' }) holds every layer', () => {
    const seen = { layer: '' };
    render(<Probe smoke="full" seen={seen} />);
    expect(standing(seen.layer)).toEqual({ full: true, page: true, own: true });
  });

  test('the glass\'s overlay passes its smoke through: a modal hold by default, a full one when it says so', async () => {
    const view = renderInWorld(<Overlay title="Turn Pipewrench" surface="turn" onClose={() => {}}><button type="button">Inside</button></Overlay>, { path: '/characters' });
    await screen.findByRole('dialog');
    expect([isFullyHeld(), isLayerHeld(PAGE_LAYER)]).toEqual([false, true]);
    view.unmount();
    expect(isLayerHeld(PAGE_LAYER)).toBe(false);
    renderInWorld(<Overlay title="Turn Pipewrench" surface="turn" smoke="full" onClose={() => {}}><button type="button">Inside</button></Overlay>, { path: '/characters' });
    await screen.findByRole('dialog');
    expect(isFullyHeld()).toBe(true);
  });

  test('the board\'s modal holds as a modal', async () => {
    renderInWorld(<Modal title="A dialog" onClose={() => {}}><button type="button">Inside</button></Modal>, { path: '/characters' });
    await screen.findByRole('dialog');
    expect([isFullyHeld(), isLayerHeld(PAGE_LAYER)]).toEqual([false, true]);
  });
});
