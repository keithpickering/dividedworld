/**
 * Tune It Out's effect on a post (the plan's Task 10): the engine draws the set over the row (Cover.tsx) wherever a post has one, so the effect draws the words alone and tells the Lens what the set
 * shows and how it ends, and follows nothing on sight. Where a post has no row (History) it draws the words alone and says nothing.
 */
import { useEffect } from 'react';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { CardPlay, CardView, EffectProps } from '../../../../engine/ui/cards/types.ts';
import { viewProblems } from '../../../../engine/ui/cards/lens-words.ts';
import { NO_INK } from '../../../../engine/ui/cards/claims.ts';
import { renderInWorld } from '../../../../engine/ui/test-world.tsx';
import { LENS_ENDS, TuneItOutEffect } from './Effect.tsx';
import { dialTurned, setSetWords } from './status.ts';

const play: CardPlay = { id: 'play-9', card: 'tune-it-out', layer: 1, caster: 'c2', message: '', config: {}, playedAt: '2026-11-28T10:00:00.000Z', post: 'p1' };
const props = (over: Partial<EffectProps> = {}): EffectProps => ({
  covered: false, post: { id: 'p1' } as never, plays: [play], states: {}, released: new Set(), written: new Map(), tally: null, reader: { author: false, caster: false }, place: 'thread', reach: 'post', still: false, moment: null,
  show: () => {}, settling: () => {}, obscure: () => {}, followed: () => {}, holdScreen: () => {}, holdLandings: () => {}, ink: NO_INK, marks: null, save: async () => ({ ok: false, error: 'no' }), release: async () => ({ ok: false, error: 'no' }), nameOf: () => 'Spritey', give: async () => ({ ok: false, error: 'no' }), moreGifts: async () => {}, wallet: null,
  children: <p>the words</p>, ...over,
});
const row = (shut: number) => ({ shut, total: 1, open: vi.fn(), encore: vi.fn() });
afterEach(() => { cleanup(); setSetWords('play-9', null); });

/** Counts the times it is mounted: a mount is what a moment's landing runs again on (`MomentEffects` arrives its play on each mount). */
function Mounted({ mounts }: { readonly mounts: () => void }) {
  useEffect(() => { mounts(); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once, as it mounts
  return <p>the words</p>;
}

describe('the words under the effect', () => {
  test('are never mounted again when the engine gives the cover after the first draw (a moment whose play is still landing)', () => {
    const mounts = vi.fn();
    const children = <Mounted mounts={mounts} />;
    const { rerender } = render(<TuneItOutEffect {...props({ children })} />);
    expect(mounts).toHaveBeenCalledTimes(1);
    rerender(<TuneItOutEffect {...props({ children, cover: row(1) })} />);
    rerender(<TuneItOutEffect {...props({ children, cover: row(0) })} />);
    rerender(<TuneItOutEffect {...props({ children })} />);
    expect(mounts).toHaveBeenCalledTimes(1);
  });

  test('say nothing to the Lens while the engine gives no cover', () => {
    const show = vi.fn<(v: CardView | null) => void>();
    render(<TuneItOutEffect {...props({ show })} />);
    expect(show).not.toHaveBeenCalled();
  });
});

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

  test('clears its view when it goes, and follows nothing on sight', () => {
    const show = vi.fn<(v: CardView | null) => void>();
    const followed = vi.fn();
    const { unmount, rerender } = render(<TuneItOutEffect {...props({ cover: row(1), show, followed })} />);
    rerender(<TuneItOutEffect {...props({ cover: row(1), show, followed })} />);
    expect(followed).not.toHaveBeenCalled();
    unmount();
    expect(show.mock.calls.at(-1)![0]).toBeNull();
  });
});

describe('followed: a dial turns', () => {
  test('a dial of this set turned follows the cue once; the set\'s words changing, mounting, or another play\'s dial does not', () => {
    const followed = vi.fn();
    render(<TuneItOutEffect {...props({ cover: row(1), followed })} />);
    act(() => { setSetWords('play-9', 'Static heavy, picture rolling'); });
    act(() => { dialTurned('play-8'); });
    expect(followed).not.toHaveBeenCalled();
    act(() => { dialTurned('play-9'); });
    expect(followed).toHaveBeenCalledTimes(1);
    act(() => { dialTurned('play-9'); });
    expect(followed).toHaveBeenCalledTimes(1);
  });

  test('in a moment a turned dial follows nothing', () => {
    const followed = vi.fn();
    render(<TuneItOutEffect {...props({ cover: row(1), followed, moment: { at: 0 } })} />);
    act(() => { dialTurned('play-9'); });
    expect(followed).not.toHaveBeenCalled();
  });
});

describe('where a post has no row (History, which draws no row card)', () => {
  test('draws the words alone, with no set, nothing inert and nothing said to the Lens', () => {
    const [followed, show] = [vi.fn(), vi.fn()];
    const { container } = renderInWorld(<TuneItOutEffect {...props({ followed, show })} />);
    expect(container.innerHTML).toBe('<p>the words</p>');
    expect(show).not.toHaveBeenCalled();
    expect(followed).not.toHaveBeenCalled();
  });
});
