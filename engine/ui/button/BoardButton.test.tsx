import { createRef } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { RouterProvider } from '../router.tsx';
import { BoardButton } from './BoardButton.tsx';
import { GLYPHS, type GlyphName } from './glyphs.tsx';
import { PHOSPHOR_BOLD, type PhosphorName } from './phosphor/paths.ts';

afterEach(cleanup);

describe('BoardButton', () => {
  test('the accessible name is the label alone, and the glyph is hidden from it', () => {
    render(<BoardButton glyph="quote">Quote</BoardButton>);
    const b = screen.getByRole('button', { name: 'Quote' });
    expect(b.classList.contains('kb-button')).toBe(true);
    const glyph = b.querySelector('.kb-button-glyph')!;
    expect(glyph.getAttribute('aria-hidden')).toBe('true');
    expect(glyph.querySelector('svg')?.getAttribute('focusable')).toBe('false');
    expect(b.querySelector('.kb-button-label')?.textContent).toBe('Quote');
  });

  test('no glyph element is written when none is named', () => {
    render(<BoardButton>Plain</BoardButton>);
    expect(document.querySelector('.kb-button-glyph')).toBeNull();
    expect(document.querySelector('.kb-button-label')?.textContent).toBe('Plain');
  });

  test('an accent is written as data-kb-accent, and a button with none carries no such attribute', () => {
    render(<><BoardButton accent="create">Make</BoardButton><BoardButton accent="search" primary>Find</BoardButton><BoardButton>Plain</BoardButton></>);
    expect(screen.getByRole('button', { name: 'Make' })).toHaveAttribute('data-kb-accent', 'create');
    const find = screen.getByRole('button', { name: 'Find' });
    expect(find).toHaveAttribute('data-kb-accent', 'search');
    expect(find).toHaveAttribute('data-kb-primary', '');
    expect(screen.getByRole('button', { name: 'Plain' })).not.toHaveAttribute('data-kb-accent');
  });

  test('className follows kb-button', () => {
    render(<BoardButton className="mine">X</BoardButton>);
    expect(screen.getByRole('button').className).toBe('kb-button mine');
  });

  test('`to` renders a link and as="span" a span', () => {
    render(<RouterProvider><BoardButton to="/somewhere">Go</BoardButton><BoardButton as="span">Tag</BoardButton></RouterProvider>);
    const link = screen.getByRole('link', { name: 'Go' });
    expect(link.tagName).toBe('A');
    expect(link.getAttribute('href')).toBe('/somewhere');
    expect(link.classList.contains('kb-button')).toBe(true);
    const span = screen.getByText('Tag').closest('.kb-button')!;
    expect(span.tagName).toBe('SPAN');
  });

  test('aria attributes, type, disabled and a ref reach the element', () => {
    const ref = createRef<HTMLButtonElement>();
    render(<BoardButton ref={ref} aria-pressed="true" aria-expanded="false" aria-current="page" type="submit" disabled>Send</BoardButton>);
    const b = screen.getByRole('button', { name: 'Send' });
    expect(ref.current).toBe(b);
    expect(b.getAttribute('aria-pressed')).toBe('true');
    expect(b.getAttribute('aria-expanded')).toBe('false');
    expect(b.getAttribute('aria-current')).toBe('page');
    expect(b.getAttribute('type')).toBe('submit');
    expect((b as HTMLButtonElement).disabled).toBe(true);
  });

  test('a link takes a ref too', () => {
    const ref = createRef<HTMLAnchorElement>();
    render(<RouterProvider><BoardButton to="/x" ref={ref}>Go</BoardButton></RouterProvider>);
    expect(ref.current).toBe(screen.getByRole('link'));
  });

  test('size and primary write their data attributes', () => {
    render(<BoardButton size="small" primary>Hi</BoardButton>);
    const b = screen.getByRole('button');
    expect(b.getAttribute('data-kb-size')).toBe('small');
    expect(b.hasAttribute('data-kb-primary')).toBe(true);
    cleanup();
    render(<BoardButton>Hi</BoardButton>);
    expect(screen.getByRole('button').hasAttribute('data-kb-size')).toBe(false);
    expect(screen.getByRole('button').hasAttribute('data-kb-primary')).toBe(false);
  });
});

describe('BoardButton passes a site\'s own attributes through', () => {
  test('onClick, title, data-* and a second class reach every kind of element', () => {
    for (const kind of ['button', 'link', 'span'] as const) {
      const onClick = vi.fn();
      const own = { onClick, title: 't', 'data-testid': 'it', 'data-kb-size': 'kept', className: 'a b' };
      render(
        <RouterProvider>
          {kind === 'button' ? <BoardButton {...own}>Hi</BoardButton> : kind === 'link' ? <BoardButton to="/x" {...own}>Hi</BoardButton> : <BoardButton as="span" aria-current="page" {...own}>Hi</BoardButton>}
        </RouterProvider>,
      );
      const el = screen.getByTestId('it');
      expect(el.className, kind).toBe('kb-button a b');
      expect(el.getAttribute('title'), kind).toBe('t');
      expect(el.getAttribute('data-kb-size'), kind).toBe('kept');
      if (kind === 'span') expect(el.getAttribute('aria-current')).toBe('page');
      fireEvent.click(el);
      expect(onClick, kind).toHaveBeenCalledTimes(1);
      cleanup();
    }
  });
});

describe('glyphs', () => {
  const names: GlyphName[] = ['quote', 'spin', 'edit', 'history', 'report', 'send', 'save', 'cancel', 'preview', 'start', 'refresh', 'down', 'follow', 'unfollow', 'search', 'boards', 'play', 'appeal', 'vote', 'embed', 'go', 'sound'];
  test('every named glyph is one 16 by 16 SVG in currentColor', () => {
    expect(Object.keys(GLYPHS).sort()).toEqual([...names].sort());
    for (const n of names) {
      const { container, unmount } = render(<BoardButton glyph={n}>{n}</BoardButton>);
      const svg = container.querySelector('svg')!;
      expect(svg.getAttribute('viewBox'), n).toBe('0 0 16 16');
      expect(svg.outerHTML, n).toContain('currentColor');
      unmount();
    }
  });

  // The pick for each glyph (docs/plans/2026-12-06-phosphor-glyphs-design.md, section 2), stated here apart from glyphs.tsx.
  const picks: Record<GlyphName, PhosphorName> = {
    start: 'plus', send: 'paper-plane-right', quote: 'quotes', spin: 'arrows-split', edit: 'pencil-simple', history: 'clock-counter-clockwise',
    report: 'flag', save: 'check', cancel: 'x', preview: 'eye', refresh: 'arrows-clockwise', down: 'arrow-down', follow: 'bell',
    unfollow: 'bell-slash', search: 'magnifying-glass', boards: 'squares-four', play: 'play', appeal: 'scales', vote: 'envelope-simple',
    embed: 'code', go: 'arrow-right', sound: 'speaker-high',
  };
  test('every glyph is one path, the drawing Phosphor\'s Bold weight has for it', () => {
    for (const n of names) {
      const { container, unmount } = render(<BoardButton glyph={n}>{n}</BoardButton>);
      const paths = container.querySelectorAll('svg path');
      expect(paths.length, n).toBe(1);
      expect(paths[0]!.getAttribute('d'), n).toBe(PHOSPHOR_BOLD[picks[n]]);
      unmount();
    }
  });
});
