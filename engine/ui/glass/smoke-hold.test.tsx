/**
 * The smoke's hold (#1495, the owner's answer of 2026-12-08: pause the haze under overlays): while a modal layer covers
 * the page, the root says so (`data-kb-smoke-held`, which base.css turns into the page's still haze hidden), and the
 * haze's canvases hold their frames (which layer a hold holds, below).
 */
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, test } from 'vitest';
import { Modal, useModalLayer } from '../modal.tsx';
import { renderInWorld } from '../test-world.tsx';
import { Overlay } from './Overlay.tsx';
import { HELD, holdSmoke, isFullyHeld, isLayerHeld, PAGE_LAYER } from './smoke-hold.ts';

const held = () => document.documentElement.hasAttribute(HELD);

afterEach(cleanup);

describe('the root\'s mark', () => {
  test('holds nest: it is held until the last release, and a release is made once', () => {
    const a = holdSmoke();
    const b = holdSmoke();
    a(); a();
    expect(held()).toBe(true);
    b();
    expect(held()).toBe(false);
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
    test(`${glass ? "the glass's overlay" : "the board's modal"}: held while open, free after`, async () => {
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
