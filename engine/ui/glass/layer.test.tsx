/**
 * What a closed overlay, float or modal does (layer.tsx; glass polish design, section 9, "What motion may never do"). The caller wraps the layer
 * in `<Layers>{open && <Overlay />}</Layers>`; at full motion a close keeps React's own tree on the page, `inert` and `aria-hidden` from the
 * render that closes it, while its exit plays, and removes it when the exit ends. Under Off the exit has nothing to play and the layer goes at once.
 * Its own effects (focus back to the opener, the page behind made live again) happen at the start of the close. Motion runs in jsdom on
 * requestAnimationFrame, so the tests look right after the close and then wait for the layer to go.
 */
import { act, cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRef, useState } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { Modal } from '../modal.tsx';
import { renderInWorld } from '../test-world.tsx';
import { Float } from './Float.tsx';
import { LAYER_RESTED, Layers, useLayer } from './layer.tsx';
import { modal, overlay, useFeel, type ActiveFeel } from './motion.ts';
import { Overlay } from './Overlay.tsx';

const root = document.documentElement;
const at = (motion: 'full' | 'reduce') => { root.setAttribute('data-kb-motion', motion); };
beforeEach(() => at('full'));
afterEach(() => { cleanup(); root.removeAttribute('data-kb-motion'); });

const leaving = () => Array.from(document.querySelectorAll<HTMLElement>('[data-kb-exiting]'));
const dialog = (name: string) => screen.queryByRole('dialog', { name, hidden: true });

function Opener({ kind, onClosed }: { readonly kind: 'overlay' | 'float' | 'modal'; readonly onClosed?: () => void }) {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const close = () => { onClosed?.(); setOpen(false); };
  return (
    <>
      <button ref={opener} type="button" onClick={() => setOpen(true)}>Open it</button>
      <Layers>
        {open && kind === 'overlay' && <Overlay title="Over" surface="turn" onClose={close}><button type="button">Inside</button></Overlay>}
        {open && kind === 'float' && <Float label="Floating" surface="turn" onClose={close} anchor={opener} sheet={false}><button type="button">Inside</button></Float>}
        {open && kind === 'modal' && <Modal title="Boxed" onClose={close}><button type="button">Inside</button></Modal>}
      </Layers>
    </>
  );
}

const KINDS = [['overlay', 'Over'], ['float', 'Floating'], ['modal', 'Boxed']] as const;

describe.each(KINDS)('a closed %s', (kind, name) => {
  test('at full motion stays on the page, inert and hidden, as the same tree, until its exit ends', async () => {
    renderInWorld(<Opener kind={kind} />, { path: '/characters' });
    await userEvent.click(screen.getByRole('button', { name: 'Open it' }));
    const open = screen.getByRole('dialog', { name });
    await userEvent.keyboard('{Escape}');
    await act(async () => {});
    /* The very element that was open, still React's own, held out of every tree from the render that closed it. */
    expect(dialog(name)).toBe(open);
    const layer = open.closest('[data-kb-exiting]');
    expect(layer).not.toBeNull();
    expect(layer).toHaveAttribute('inert');
    expect(layer).toHaveAttribute('aria-hidden', 'true');
    expect(leaving()).toHaveLength(1);
    await waitFor(() => expect(dialog(name)).toBeNull(), { timeout: 3000 });
    expect(leaving()).toHaveLength(0);
  });

  test('under Off is removed at once', async () => {
    at('reduce');
    renderInWorld(<Opener kind={kind} />, { path: '/characters' });
    await userEvent.click(screen.getByRole('button', { name: 'Open it' }));
    await userEvent.keyboard('{Escape}');
    await act(async () => {});
    expect(dialog(name)).toBeNull();
    expect(leaving()).toHaveLength(0);
  });

  test('gives focus back to its opener at the start of the close, not at the end of the exit', async () => {
    renderInWorld(<Opener kind={kind} />, { path: '/characters' });
    const open = screen.getByRole('button', { name: 'Open it' });
    await userEvent.click(open);
    await userEvent.keyboard('{Escape}');
    await act(async () => {});
    expect(leaving()).toHaveLength(1);
    expect(open).toHaveFocus();
    await waitFor(() => expect(dialog(name)).toBeNull(), { timeout: 3000 });
  });
});

describe('a modal layer that is leaving', () => {
  test.each([['overlay'], ['modal']] as const)('a %s answers no Esc, and the page behind is live again', async (kind) => {
    const closed = vi.fn();
    renderInWorld(<Opener kind={kind} onClosed={closed} />, { path: '/characters' });
    await userEvent.click(screen.getByRole('button', { name: 'Open it' }));
    await userEvent.keyboard('{Escape}');
    await act(async () => {});
    expect(leaving()).toHaveLength(1);
    await userEvent.keyboard('{Escape}');
    expect(closed).toHaveBeenCalledTimes(1);
    /* Nothing behind it is inert but the leaving layer itself. */
    expect(screen.getByRole('button', { name: 'Open it' }).closest('[inert]')).toBeNull();
    await waitFor(() => expect(leaving()).toHaveLength(0), { timeout: 3000 });
  });
});

describe('a layer mounted without the wrapper', () => {
  test('is present, and is removed at once when its caller removes it', async () => {
    function Bare() {
      const [open, setOpen] = useState(true);
      return <>{open && <Overlay title="Bare" surface="turn" onClose={() => setOpen(false)}>x</Overlay>}</>;
    }
    renderInWorld(<Bare />, { path: '/characters' });
    expect(screen.getByRole('dialog', { name: 'Bare' })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await act(async () => {});
    expect(dialog('Bare')).toBeNull();
  });
});

describe('a modal opened as another closes', () => {
  test('does not take an opener inside the layer that is leaving: focus goes to its fallback', async () => {
    function Swap() {
      const [which, setWhich] = useState<'a' | 'b' | null>(null);
      return (
        <>
          <button type="button" onClick={() => setWhich('a')}>Open A</button>
          <button type="button">Fallback</button>
          <Layers>
            {which === 'a' && <Modal key="a" title="Alpha" onClose={() => setWhich(null)}><button type="button" onClick={() => setWhich('b')}>Swap to B</button></Modal>}
            {which === 'b' && <Modal key="b" title="Beta" onClose={() => setWhich(null)} returnFocusTo={() => screen.getByRole('button', { name: 'Fallback' })}>b</Modal>}
          </Layers>
        </>
      );
    }
    renderInWorld(<Swap />, { path: '/characters' });
    await userEvent.click(screen.getByRole('button', { name: 'Open A' }));
    await userEvent.click(screen.getByRole('button', { name: 'Swap to B' }));
    await act(async () => {});
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(dialog('Beta')).toBeNull(), { timeout: 3000 });
    expect(screen.getByRole('button', { name: 'Fallback' })).toHaveFocus();
  });
});

describe('a layer\'s exit origin', () => {
  test('is measured again at the start of the close, from where the anchor stands then', async () => {
    let anchorLeft = 10;
    const spy = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const isAnchor = this.tagName === 'BUTTON' && this.textContent === 'Open it';
      const left = isAnchor ? anchorLeft : 0;
      const [width, height] = isAnchor ? [20, 20] : [200, 100];
      return { left, top: 0, right: left + width, bottom: height, width, height, x: left, y: 0, toJSON: () => ({}) } as DOMRect;
    });
    try {
      renderInWorld(<Opener kind="float" />, { path: '/characters' });
      await userEvent.click(screen.getByRole('button', { name: 'Open it' }));
      const originOf = (root: Element) => [root, ...Array.from(root.querySelectorAll<HTMLElement>('*'))].map((e) => (e as HTMLElement).style.transformOrigin).find((o) => o) ?? '';
      const open = originOf(screen.getByRole('dialog', { name: 'Floating' }).closest('[class]')!.parentElement!);
      anchorLeft = 300;
      await userEvent.keyboard('{Escape}');
      await act(async () => {});
      const layer = leaving()[0]!;
      expect(open).not.toBe('');
      expect(originOf(layer)).toBe('310px 10px');
      expect(originOf(layer)).not.toBe(open);
      await waitFor(() => expect(leaving()).toHaveLength(0), { timeout: 3000 });
    } finally { spy.mockRestore(); }
  });
});

/* The kept layer (docs/plans/2026-11-20-kept-layers-design.md): the dialog's box carries its preset's mark, so it keeps its compositor layer for its life. */
describe.each(KINDS)('an open %s', (kind, name) => {
  test('marks its box to keep its layer at full motion', async () => {
    renderInWorld(<Opener kind={kind} />, { path: '/characters' });
    await userEvent.click(screen.getByRole('button', { name: 'Open it' }));
    expect(screen.getByRole('dialog', { name })).toHaveAttribute('data-kb-layer', 'kept');
  });

  test('marks nothing under Off', async () => {
    at('reduce');
    renderInWorld(<Opener kind={kind} />, { path: '/characters' });
    await userEvent.click(screen.getByRole('button', { name: 'Open it' }));
    expect(screen.getByRole('dialog', { name })).not.toHaveAttribute('data-kb-layer');
  });
});

/*
 * The dialog's box holds the cut-off mark from Motion's start to its complete (cutoff.ts; docs/plans/2026-12-17-glass-stand-in-design.md, section 1.4);
 * the dim never does. The callbacks are driven by hand.
 */
describe('the cut-off mark on a layer', () => {
  let lifted: ReturnType<typeof useLayer>;
  function Probe() {
    const box = useRef<HTMLDivElement>(null);
    lifted = useLayer({ box, kind: 'modal' });
    return <div data-testid="dim"><div ref={box} data-testid="box" /></div>;
  }
  const call = (name: 'onAnimationStart' | 'onAnimationComplete') => act(() => { ((lifted.box as Record<string, unknown>)[name] as ((d: unknown) => void) | undefined)?.('x'); });

  test('the box wears it from start to complete, and the dim never does', () => {
    renderInWorld(<Probe />, { path: '/characters' });
    const box = screen.getByTestId('box');
    call('onAnimationStart');
    expect(box).toHaveAttribute('data-kb-cut-off');
    expect(screen.getByTestId('dim')).not.toHaveAttribute('data-kb-cut-off');
    expect(lifted.root).not.toHaveProperty('onAnimationStart');
    call('onAnimationStart');
    call('onAnimationComplete');
    expect(box).not.toHaveAttribute('data-kb-cut-off');
  });

  test('the box says it has come to rest as its move completes, once, and not as it starts (issue #2691)', () => {
    renderInWorld(<Probe />, { path: '/characters' });
    const heard = vi.fn();
    window.addEventListener(LAYER_RESTED, heard);
    try {
      call('onAnimationStart');
      expect(heard).not.toHaveBeenCalled();
      call('onAnimationComplete');
      expect(heard).toHaveBeenCalledTimes(1);
      expect((heard.mock.calls[0]![0] as Event).target, 'from the box, so a listener can tell whose move it was').toBe(screen.getByTestId('box'));
    } finally { window.removeEventListener(LAYER_RESTED, heard); }
  });

  test('under Off the box has no callbacks and never wears it', () => {
    at('reduce');
    renderInWorld(<Probe />, { path: '/characters' });
    expect(lifted.box).not.toHaveProperty('onAnimationStart');
    expect(lifted.box).not.toHaveProperty('onAnimationComplete');
    call('onAnimationStart');
    expect(screen.getByTestId('box')).not.toHaveAttribute('data-kb-cut-off');
  });

  test('the box lets go when the layer unmounts while holding', () => {
    const { unmount } = renderInWorld(<Probe />, { path: '/characters' });
    const box = screen.getByTestId('box');
    call('onAnimationStart');
    unmount();
    expect(box).not.toHaveAttribute('data-kb-cut-off');
  });

  test('the box carries its own kind\'s move, a modal\'s or an overlay\'s, with the mark\'s pair beside it', () => {
    let feel: ActiveFeel = null;
    const got: Record<string, ReturnType<typeof useLayer>> = {};
    function Kind({ kind }: { readonly kind: 'modal' | 'overlay' }) {
      const box = useRef<HTMLDivElement>(null);
      feel = useFeel();
      got[kind] = useLayer({ box, kind });
      return <div ref={box} />;
    }
    renderInWorld(<><Kind kind="modal" /><Kind kind="overlay" /></>, { path: '/characters' });
    const own = (p: Record<string, unknown>) => ({ initial: p.initial, animate: p.animate, exit: p.exit });
    const strip = (t: unknown) => { if (!t || typeof t !== 'object') return t; const { transformOrigin: _o, ...rest } = t as Record<string, unknown>; return rest; };
    for (const [kind, make] of [['modal', modal], ['overlay', overlay]] as const) {
      const p = make(feel) as Record<string, unknown>;
      expect(own(got[kind]!.box as Record<string, unknown>), kind).toEqual({ initial: strip(p.initial), animate: strip(p.animate), exit: strip(p.exit) });
      expect(got[kind]!.box, kind).toHaveProperty('onAnimationStart');
    }
    expect(own(got.modal!.box as Record<string, unknown>)).not.toEqual(own(got.overlay!.box as Record<string, unknown>));
  });

  test('the box follows the feel when it changes while the layer is open: Off takes the move and the mark\'s pair away', async () => {
    renderInWorld(<Probe />, { path: '/characters' });
    expect(lifted.box).toHaveProperty('onAnimationStart');
    act(() => { at('reduce'); });
    await waitFor(() => { expect(lifted.box).not.toHaveProperty('onAnimationStart'); });
    expect((lifted.box as Record<string, unknown>).initial).toBeUndefined();
  });

  test('the box object is stable across renders', async () => {
    function Again() {
      const [, bump] = useState(0);
      return <><button type="button" onClick={() => bump((n) => n + 1)}>again</button><Probe /></>;
    }
    renderInWorld(<Again />, { path: '/characters' });
    const first = lifted.box;
    await userEvent.click(screen.getByRole('button', { name: 'again' }));
    expect(lifted.box).toBe(first);
  });
});
