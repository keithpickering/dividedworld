/**
 * Tune It Out's effect on a post (the plan's Task 10): the engine draws the set over the row (Cover.tsx), so the effect draws the words alone and tells the Lens what the set
 * shows and how it ends, and says the reader has met the card. Where a post has no row it draws the words alone, and the Lens says so.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { CardPlay, CardView, EffectProps } from '../../../../engine/ui/cards/types.ts';
import { viewProblems } from '../../../../engine/ui/cards/lens-words.ts';
import { NO_INK } from '../../../../engine/ui/cards/claims.ts';
import { renderInWorld } from '../../../../engine/ui/test-world.tsx';
import { readerMemory } from '../../../../engine/ui/cards/reader-memory.ts';
import { REVEAL_MS } from './Cover.tsx';
import { LENS_ENDS, TuneItOutEffect } from './Effect.tsx';
import { setSetWords } from './status.ts';

const play: CardPlay = { id: 'play-9', card: 'tune-it-out', layer: 1, caster: 'c2', message: '', config: {}, playedAt: '2026-11-28T10:00:00.000Z', post: 'p1' };
const props = (over: Partial<EffectProps> = {}): EffectProps => ({
  covered: false, post: { id: 'p1' } as never, plays: [play], states: {}, released: new Set(), written: new Map(), reader: { author: false, caster: false }, place: 'thread', reach: 'post', still: false, moment: null,
  show: () => {}, obscure: () => {}, met: () => {}, holdScreen: () => {}, ink: NO_INK, marks: null, save: async () => ({ ok: false, error: 'no' }), release: async () => ({ ok: false, error: 'no' }), nameOf: () => 'Spritey', give: async () => ({ ok: false, error: 'no' }), moreGifts: async () => {}, wallet: null,
  children: <p>the words</p>, ...over,
});
const forget = () => { localStorage.clear(); readerMemory('play-9', () => null).clear(); };
const row = (shut: number) => ({ shut, total: 1, open: vi.fn(), encore: vi.fn() });
afterEach(() => { cleanup(); setSetWords('play-9', null); });

describe('on a post with a row', () => {
  test('draws the words alone, over which the engine draws the set', () => {
    const { container } = render(<TuneItOutEffect {...props({ cover: row(1) })} />);
    expect(container.innerHTML).toBe('<p>the words</p>');
  });

  test('tells the Lens what the set shows, as it changes, with the way out while it is shut, and no controls of its own', () => {
    const show = vi.fn<(v: CardView | null) => void>();
    render(<TuneItOutEffect {...props({ cover: row(1), show })} />);
    expect(show.mock.calls.at(-1)![0]).toMatchObject({ state: 'Static on the screen', ends: LENS_ENDS, yours: true, controls: [] });
    act(() => { setSetWords('play-9', 'Static heavy, picture rolling'); });
    expect(show.mock.calls.at(-1)![0]!.state).toBe('Static heavy, picture rolling');
    act(() => { setSetWords('play-9', 'Static light, picture steady'); });
    expect(show.mock.calls.at(-1)![0]!.state).toBe('Static light, picture steady');
    for (const v of show.mock.calls.map((c) => c[0]).filter((v): v is CardView => v !== null)) expect(viewProblems(v, { holds: false, covers: true })).toEqual([]);
  });

  test('once the row is open, or the reader released, the Lens says tuned in and the reader holds nothing', () => {
    const open = vi.fn<(v: CardView | null) => void>();
    render(<TuneItOutEffect {...props({ cover: row(0), show: open })} />);
    expect(open.mock.calls.at(-1)![0]).toMatchObject({ state: 'Tuned in', yours: false });
    cleanup();
    const gone = vi.fn<(v: CardView | null) => void>();
    render(<TuneItOutEffect {...props({ cover: row(1), released: new Set(['play-9']), show: gone })} />);
    expect(gone.mock.calls.at(-1)![0]).toMatchObject({ state: 'Tuned in', yours: false });
  });

  test('clears its view when it goes, and says the reader has met the card once', () => {
    const show = vi.fn<(v: CardView | null) => void>();
    const met = vi.fn();
    const { unmount, rerender } = render(<TuneItOutEffect {...props({ cover: row(1), show, met })} />);
    rerender(<TuneItOutEffect {...props({ cover: row(1), show, met })} />);
    expect(met).toHaveBeenCalledTimes(1);
    unmount();
    expect(show.mock.calls.at(-1)![0]).toBeNull();
  });
});

describe('where a post has no row (the ORIGIN box, a moment, History)', () => {
  const keep = (dials: { x: number; y: number }) => localStorage.setItem('kb-reader:play-9', JSON.stringify({ station: { x: 0.6, y: 0.4 }, dials, channels: [] }));
  const quiet = { settings: { cardSettings: { 'tuneItOut.channels': 0 } } as never };
  const area = (c: HTMLElement) => c.querySelector('[data-dw-tune-host]')!;
  beforeEach(() => { forget(); vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } }); HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never; });
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

  test('covers the content area it stands in with the set, and its words are covered and out of reach', () => {
    keep({ x: 0.3, y: 0.1 });
    const { container } = renderInWorld(<TuneItOutEffect {...props()} />, quiet);
    expect(area(container).querySelector('.dw-tune-overlay [data-dw-tune]')).not.toBeNull();
    expect(screen.getByRole('slider', { name: 'Fine tuning' })).toBeInTheDocument();
    expect(area(container).querySelector('[data-dw-words]')).toHaveAttribute('inert');
    expect(area(container)).toHaveAttribute('data-dw-tune-room');
  });

  test('tuning shows the words: the set goes and the words are no longer inert, and the reader is released', () => {
    vi.useFakeTimers();
    keep({ x: 0.57, y: 0.4 });
    const release = vi.fn(async () => ({ ok: true as const, value: { play: 'play-9', releasedAt: 'now' } }));
    const { container } = renderInWorld(<TuneItOutEffect {...props({ release })} />, quiet);
    fireEvent.keyDown(screen.getByRole('slider', { name: 'Fine tuning' }), { key: 'ArrowRight' });
    expect(release).toHaveBeenCalledWith('play-9');
    act(() => { vi.advanceTimersByTime(REVEAL_MS + 100); });
    expect(container.querySelector('[data-dw-tune]')).toBeNull();
    expect(screen.getByText('the words').closest('[inert]')).toBeNull();
    expect(container.querySelector('[data-dw-tune-host]')).not.toHaveAttribute('data-dw-tune-room');
  });

  test('a release of this very play, mid-reveal, does not cut the reveal: the set stays until it has finished', () => {
    vi.useFakeTimers();
    keep({ x: 0.57, y: 0.4 });
    let hear: (heard: boolean) => void = () => {};
    const Page = () => { const [heard, set] = useState(false); hear = set; return <TuneItOutEffect {...props({ released: new Set(heard ? ['play-9'] : []) })} />; };
    const { container } = renderInWorld(<Page />, quiet);
    fireEvent.keyDown(screen.getByRole('slider', { name: 'Fine tuning' }), { key: 'ArrowRight' });
    /* The page hears the release and hands the effect a set that holds it. */
    act(() => { hear(true); });
    act(() => { vi.advanceTimersByTime(REVEAL_MS / 2); });
    expect(container.querySelector('[data-dw-tune]')).not.toBeNull();
    act(() => { vi.advanceTimersByTime(REVEAL_MS); });
    expect(container.querySelector('[data-dw-tune]')).toBeNull();
  });

  test('one play drawn twice keeps two sets of words: the row\'s are not this set\'s', () => {
    keep({ x: 0.3, y: 0.1 });
    const show = vi.fn<(v: CardView | null) => void>();
    renderInWorld(<TuneItOutEffect {...props({ show })} />, quiet);
    const own = show.mock.calls.at(-1)![0]!.state;
    expect(own).toMatch(/^Static \w+, picture \w+$/u);
    act(() => { setSetWords('play-9', 'the row\'s words'); });
    expect(show.mock.calls.at(-1)![0]!.state).toBe(own);
  });

  test('a released reader is never covered', () => {
    const { container } = renderInWorld(<TuneItOutEffect {...props({ released: new Set(['play-9']) })} />, quiet);
    expect(container.querySelector('[data-dw-tune]')).toBeNull();
    expect(screen.getByText('the words').closest('[inert]')).toBeNull();
  });

  test('in a moment it is covered as it is on the post, meets nothing, and says what the set shows', () => {
    keep({ x: 0.3, y: 0.1 });
    const [met, show] = [vi.fn(), vi.fn()];
    const { container } = renderInWorld(<TuneItOutEffect {...props({ met, show, moment: { at: 0 } as never })} />, quiet);
    expect(container.querySelector('[data-dw-tune]')).not.toBeNull();
    expect(met).not.toHaveBeenCalled();
    expect(show.mock.calls.at(-1)![0]).toMatchObject({ yours: true, ends: LENS_ENDS });
  });

  test('a moment starts as it landed and keeps nothing: a reader who tuned the live post in finds static, and their live set is untouched', () => {
    vi.useFakeTimers();
    /* The reader tuned the live post in: their kept dials sit on their station. */
    keep({ x: 0.6, y: 0.4 });
    const before = localStorage.getItem('kb-reader:play-9');
    const release = vi.fn(async () => ({ ok: false as const, error: 'no' }));
    const { container } = renderInWorld(<TuneItOutEffect {...props({ release, moment: { at: 0 } as never })} />, quiet);
    act(() => { vi.advanceTimersByTime(REVEAL_MS + 100); });
    expect(container.querySelector('[data-dw-tune]'), 'the moment\'s set is still on static').not.toBeNull();
    expect(release).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByRole('slider', { name: 'Fine tuning' }), { key: 'ArrowRight' });
    act(() => { vi.advanceTimersByTime(1000); });
    cleanup();
    expect(localStorage.getItem('kb-reader:play-9'), 'the reader\'s live set is as they left it').toBe(before);
  });

  test('tuning a moment\'s set in opens it and releases nothing', () => {
    vi.useFakeTimers();
    /* A tolerance this wide locks the moment's fresh set wherever it is dealt. */
    const wide = { settings: { cardSettings: { 'tuneItOut.channels': 0, 'tuneItOut.tolerance': 2 } } as never };
    const release = vi.fn(async () => ({ ok: true as const, value: { play: 'play-9', releasedAt: 'now' } }));
    const { container } = renderInWorld(<TuneItOutEffect {...props({ release, moment: { at: 0 } as never })} />, wide);
    act(() => { vi.advanceTimersByTime(REVEAL_MS + 100); });
    expect(container.querySelector('[data-dw-tune]')).toBeNull();
    expect(release).not.toHaveBeenCalled();
    expect(localStorage.getItem('kb-reader:play-9')).toBeNull();
  });
});
