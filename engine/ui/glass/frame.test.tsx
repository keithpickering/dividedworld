/**
 * One frame for every glass dialog (Frame.tsx; the glass polish plan, "Modals"). jsdom paints nothing, so what the frame is
 * is held two ways: the markup every dialog is rendered through (Overlay and Float, the two things that stand a dialog, each
 * through Frame.tsx's FRAME, DialogBar and CloseCross), and the shell's stylesheet, read as text: the chamfer's size and the
 * border's width are set once (base.css). That no other component or stylesheet, the instance's included, draws a frame of its
 * own is web/src/dialog-frames.test.ts (the engine does not read an instance's files). The computed result, on every real
 * dialog, is e2e/glass-dialogs.spec.ts.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { act, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { renderInWorld } from '../test-world.tsx';
import { Float } from './Float.tsx';
import { FRAME, FRAME_SCROLL } from './Frame.tsx';
import { Overlay } from './Overlay.tsx';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

describe('the markup: every dialog stands in the one frame', () => {
  test('an overlay is the frame, with its bar and the one Close', () => {
    renderInWorld(<Overlay title="Anything" surface="turn" onClose={() => undefined}><p>Body</p></Overlay>);
    const box = screen.getByRole('dialog');
    for (const c of FRAME.split(' ')) expect(box).toHaveClass(c);
    const bar = box.querySelector('.kb-glass-dialog-bar');
    expect(bar).not.toBeNull();
    const close = bar!.querySelector('button.kb-glass-dialog-close');
    expect(close).not.toBeNull();
    expect(close!.querySelector('.kb-visually-hidden')).toHaveTextContent('Close');
    expect(close).not.toHaveAttribute('data-kb-look');
  });

  test('a float (the Lens) is the same frame', () => {
    const anchor = { current: document.body };
    renderInWorld(<Float label="Cards" surface="effect" anchor={anchor} sheet={false} onClose={() => undefined}><p>Body</p></Float>);
    const box = screen.getByRole('dialog');
    for (const c of FRAME.split(' ')) expect(box).toHaveClass(c);
  });
});

/*
 * The frame is a pane (the glass look plan, Task 3): its face and edge are the dialog's own first two children, so they stand on the frame
 * and never on what scrolls. What scrolls is a part inside it (`FRAME_SCROLL`, the overlay's bar and body), never the frame: a face that
 * was the scroller's child would scroll away with the words, and the air under the rest of the frame would be bare.
 */
describe('the frame is a pane, and what scrolls is inside it', () => {
  const faceAndEdge = (box: HTMLElement) => {
    expect(box).toHaveAttribute('data-kb-pane', 'pane');
    expect(box).toHaveAttribute('data-kb-cut', 'dialog');
    const [face, edge] = [...box.children];
    expect(face).toHaveClass('kb-glass-pane-face');
    expect(edge).toHaveClass('kb-glass-pane-edge');
    expect(face).toHaveAttribute('aria-hidden', 'true');
    expect(edge).toHaveAttribute('aria-hidden', 'true');
  };
  test('an overlay\'s frame holds its face and edge, and its bar and body stand in the part that scrolls, beside them', () => {
    renderInWorld(<Overlay title="Anything" surface="turn" onClose={() => undefined}><p>Body</p></Overlay>);
    const box = screen.getByRole('dialog');
    faceAndEdge(box);
    const scroll = box.querySelector(`:scope > .${FRAME_SCROLL}`);
    expect(scroll).not.toBeNull();
    expect(scroll!.querySelector(':scope > .kb-glass-dialog-bar')).not.toBeNull();
    expect(scroll!.querySelector(':scope > .kb-glass-dialog-body')).toHaveTextContent('Body');
    expect(scroll!.querySelector('.kb-glass-pane-face, .kb-glass-pane-edge, [data-kb-pane]')).toBeNull();
    /* Its own window of the field, over the frame's ground, is the frame's too: the face's backdrop is that air and nothing a player reads. */
    expect(box.querySelector(':scope > .kb-smoke')).not.toBeNull();
    expect(box).not.toHaveClass('kb-glass-cut-dialog');
  });
  test('a float\'s frame (the Lens\'s) holds its face and edge, and what it holds scrolls itself', () => {
    const anchor = { current: document.body };
    renderInWorld(<Float label="Cards" surface="effect" anchor={anchor} sheet={false} onClose={() => undefined}><p>Body</p></Float>);
    const box = screen.getByRole('dialog');
    faceAndEdge(box);
    expect(box.querySelector(':scope > .kb-smoke')).not.toBeNull();
    expect(box).not.toHaveClass('kb-glass-cut-dialog');
  });
  test('focus that comes to a float\'s box goes on to the part that scrolls in it (the Lens\'s body), as an overlay\'s does', () => {
    const anchor = { current: document.body };
    renderInWorld(<Float label="Cards" surface="effect" anchor={anchor} sheet={false} onClose={() => undefined}><div data-kb-frame-scrolls="" tabIndex={-1}>Body</div></Float>);
    act(() => { screen.getByRole('dialog').focus(); });
    expect(screen.getByText('Body')).toHaveFocus();
  });
  test('the stylesheet: no frame scrolls, the overlay\'s placed dialog scrolls its inner part, and the face and edge are laid over the frame\'s ground and smoke', () => {
    const shell = fs.readFileSync(path.join(root, 'engine/ui/glass/shell.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');
    const rules = [...shell.matchAll(/([^{}]+)\{([^{}]*)\}/gu)].map((m) => ({ selectors: m[1]!.split(',').map((x) => x.trim()), body: m[2]! }));
    /* No rule lets the frame itself scroll: a placed dialog or a float's box. */
    for (const r of rules) {
      const frame = r.selectors.some((x) => /^\.kb-glass-dialog(\[data-kb-place(='\w+')?\])?$|^\.kb-float > \.kb-float-box$/u.test(x));
      if (frame) expect(r.body, r.selectors.join(', ')).not.toMatch(/overflow(-y)?:\s*(auto|scroll)/u);
    }
    expect(rules.some((r) => r.selectors.includes(`.kb-glass-dialog[data-kb-place] > .${FRAME_SCROLL}`) && /overflow-y:\s*auto/u.test(r.body))).toBe(true);
    expect(rules.some((r) => r.selectors.includes('.kb-float > .kb-float-box') && /overflow:\s*hidden/u.test(r.body))).toBe(true);
    /* The frame's smoke stands under the face: below the face's -1. */
    const smoke = rules.find((r) => r.selectors.includes('.kb-glass-dialog > .kb-smoke'));
    expect(smoke?.body).toMatch(/z-index:\s*-2/u);
  });
});

/*
 * The bar writes where it stands when stuck from its holders' padding, which a breakpoint (the root's layout) or a Float's place changes
 * with the bar's own size unchanged. jsdom lays out nothing, so the bar's sticky offset is stubbed, and the padding is the holder's inline style.
 */
describe('the bar re-measures when its holders\' padding changes', () => {
  afterEach(() => { vi.restoreAllMocks(); document.documentElement.removeAttribute('data-kb-layout'); });
  const settle = () => act(() => new Promise<void>((r) => { setTimeout(r, 0); }));
  function stub() {
    const real = window.getComputedStyle.bind(window);
    vi.spyOn(window, 'getComputedStyle').mockImplementation((el: Element, pseudo?: string | null) => {
      const style = real(el, pseudo);
      return el.classList.contains('kb-glass-dialog-bar') ? ({ top: '12px' } as CSSStyleDeclaration) : style;
    });
  }
  /* The holder the bar stands in: an overlay's part that scrolls, inside the frame. */
  const holder = () => screen.getByRole('dialog').querySelector<HTMLElement>(`:scope > .${FRAME_SCROLL}`)!;
  test('a padding change on the part the bar stands in, the bar unchanged in size, is followed', async () => {
    stub();
    renderInWorld(<Overlay title="Anything" surface="turn" onClose={() => undefined}><p>Body</p></Overlay>);
    const box = holder();
    expect(box.style.getPropertyValue('--kb-dialog-bar-stuck')).toBe('16px');
    box.style.paddingTop = '24px';
    await settle();
    expect(box.style.getPropertyValue('--kb-dialog-bar-stuck')).toBe('40px');
  });
  test('a padding change on the overlay around the frame is followed', async () => {
    stub();
    renderInWorld(<Overlay title="Anything" surface="turn" onClose={() => undefined}><p>Body</p></Overlay>);
    const around = screen.getByRole('dialog').parentElement!;
    expect(around).toHaveClass('kb-glass-overlay');
    expect(around.style.getPropertyValue('--kb-dialog-bar-stuck')).not.toBe('');
    around.style.paddingTop = '40px';
    await settle();
    expect(around.style.getPropertyValue('--kb-dialog-bar-stuck')).toBe('56px');
  });
  test('a change of the root\'s layout (the breakpoint that swaps the padding) is followed', async () => {
    stub();
    renderInWorld(<Overlay title="Anything" surface="turn" onClose={() => undefined}><p>Body</p></Overlay>);
    const box = holder();
    box.style.paddingTop = '10px';
    document.documentElement.setAttribute('data-kb-layout', 'phone');
    await settle();
    expect(box.style.getPropertyValue('--kb-dialog-bar-stuck')).toBe('26px');
  });
});

describe('the stylesheets: the shell holds the frame', () => {
  test('the shell sets the cut once, to the fifth chamfer, and the border once, 1.5px', () => {
    const base = fs.readFileSync(path.join(root, 'engine/ui/glass/base.css'), 'utf8');
    expect(base).toMatch(/:where\(\.kb-glass-pane\[data-kb-cut='dialog'\]\) \{ --kb-cut: var\(--kb-glass-chamfer-5\); \}/u);
    expect(base).toMatch(/--kb-border: 1\.5px;/u);
  });
});
