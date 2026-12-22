import { createRef } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { boardClick } from '../audio/test-sound.ts';
import { resetSound } from '../audio/sound.ts';
import { NavClick } from '../frame/NavClick.tsx';
import { RouterProvider, useNavigate } from '../router.tsx';
import { renderInWorld } from '../test-world.tsx';
import { BoardButton } from './BoardButton.tsx';
import { GLYPHS, type GlyphName } from './glyphs.tsx';
import { PHOSPHOR_BOLD, type PhosphorName } from './phosphor/paths.ts';

/* The options of every play the page's mixer is asked for, in the order asked. */
const seen = vi.hoisted(() => ({ plays: [] as unknown[] }));
vi.mock('../audio/mixer.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('../audio/mixer.ts')>();
  return {
    ...real,
    createMixer: (deps: Parameters<typeof real.createMixer>[0]) => {
      const mixer = real.createMixer(deps);
      const play = mixer.play.bind(mixer);
      return { ...mixer, play: (slot: Parameters<typeof play>[0], opts: Parameters<typeof play>[1]) => { seen.plays.push(opts); return play(slot, opts); } };
    },
  };
});

afterEach(() => { cleanup(); resetSound(); seen.plays.length = 0; });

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

describe('the board\'s click', () => {
  test('a press plays the instance\'s key once, with the move\'s own group, before the site\'s onClick', async () => {
    const click = boardClick();
    const order: string[] = [];
    renderInWorld(<BoardButton type="button" onClick={() => order.push(`onClick after ${seen.plays.length}`)}>Go</BoardButton>, click.world);
    await userEvent.click(screen.getByText('Go'));
    expect(await click.heard()).toBe(1);
    expect(seen.plays).toEqual([{ group: 'board.navigate', voices: 1, fadeMs: 5, caption: null }]);
    expect(order).toEqual(['onClick after 1']);
  });

  test('aria-disabled, true or "true", says nothing, and aria-disabled={false} clicks', async () => {
    const click = boardClick();
    renderInWorld(<><BoardButton type="button" aria-disabled={true}>A</BoardButton><BoardButton type="button" aria-disabled="true">B</BoardButton><BoardButton type="button" aria-disabled={false}>C</BoardButton></>, click.world);
    await userEvent.click(screen.getByText('A'));
    await userEvent.click(screen.getByText('B'));
    expect(await click.heard()).toBe(0);
    await userEvent.click(screen.getByText('C'));
    expect(await click.heard()).toBe(1);
  });

  test('with no provider a press is silent and still runs its onClick', async () => {
    const click = boardClick();
    const onClick = vi.fn();
    render(<BoardButton type="button" onClick={onClick}>Bare</BoardButton>);
    await userEvent.click(screen.getByText('Bare'));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(await click.heard()).toBe(0);
  });

  test('press never reaches the DOM, and the ref is still given', () => {
    const ref = createRef<HTMLButtonElement>();
    render(<BoardButton ref={ref} press="quiet">Hi</BoardButton>);
    expect(ref.current).toBe(screen.getByRole('button'));
    expect(ref.current!.hasAttribute('press')).toBe(false);
  });

  test('a link and a span take no press', () => {
    /* Held by the type check: the lines below must each be an error. */
    const never = () => [
      // @ts-expect-error a link does not click itself: its move does
      <BoardButton key="a" to="/x" press="quiet">Go</BoardButton>,
      // @ts-expect-error a span is no press
      <BoardButton key="b" as="span" press="loads">Tag</BoardButton>,
    ];
    expect(never).toBeTypeOf('function');
  });

  test('Enter in a form\'s text box, which submits it, is one click', async () => {
    const click = boardClick();
    const onSubmit = vi.fn((e: { preventDefault(): void }) => e.preventDefault());
    renderInWorld(<form onSubmit={onSubmit}><input aria-label="Words" /><BoardButton type="submit">Send</BoardButton></form>, click.world);
    await userEvent.type(screen.getByLabelText('Words'), 'hi{Enter}');
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(await click.heard()).toBe(1);
  });

  test('a press whose form moves as it submits is one click, the press\'s', async () => {
    const click = boardClick();
    function Form() {
      const navigate = useNavigate();
      return <><NavClick isGlass={() => false} /><form onSubmit={(e) => { e.preventDefault(); navigate('/search?q=x'); }}><BoardButton type="submit">Search</BoardButton></form></>;
    }
    renderInWorld(<Form />, click.world);
    await userEvent.click(screen.getByText('Search'));
    expect(await click.heard()).toBe(1);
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
