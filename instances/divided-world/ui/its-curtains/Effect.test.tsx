/**
 * It's Curtains' effect (docs/plans/2026-11-23-its-curtains-plan.md, Task 6). In a thread's post the engine draws the cover over the row and gives the effect `cover`: it
 * draws the words alone and only tells the Lens. The ORIGIN box, the front door and a moment have the row too, so it is given `cover` there as well; where a post has none (History) it
 * draws the words alone and says nothing.
 */
import { useEffect, useState } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Act } from '../../../../engine/ui/data/api.ts';
import type { CardPlay, CardView, EffectProps, RowCover } from '../../../../engine/ui/cards/types.ts';
import { viewProblems } from '../../../../engine/ui/cards/lens-words.ts';
import { NO_INK } from '../../../../engine/ui/cards/claims.ts';
import { ShutCardsCtx, useCovered } from '../../../../engine/ui/thread/cover.tsx';
import { renderInWorld } from '../../../../engine/ui/test-world.tsx';
import { __stopConfetti } from '../confetti/canvas.ts';
import { __resetPointer } from './Curtain.tsx';
import { ItsCurtainsEffect, stateOf } from './Effect.tsx';

vi.mock('../../../../engine/ui/audio/sound.ts', async (original) => {
  const actual = await original<typeof import('../../../../engine/ui/audio/sound.ts')>();
  return { ...actual, useSound: () => ({ play: async () => null, loop: () => ({ setGain() {}, stop() {} }), caption() {} }) };
});

const post = { id: 'p1', character: 'c1', kind: 'post', thread: 't1', targetActId: null, seq: 1, createdAt: '2026-11-25T12:00:00Z', payload: { body: 'hi' }, currentPayload: { body: 'hi' }, editedAt: null } as unknown as Act;
const play = (id: string, layer: number, fabric = 'red'): CardPlay => ({ id, card: 'its-curtains', layer, caster: 'c2', message: '', config: { fabric }, playedAt: '2026-11-25T12:00:00Z', post: 'p1' });

/** What the words under the curtain are told: whether they are covered. */
function Probe() {
  return <p data-covered={String(useCovered())}>The words of the post.</p>;
}

function mount(over: Partial<EffectProps> = {}) {
  const show = vi.fn<(view: CardView | null) => void>();
  const followed = vi.fn();
  const props: EffectProps = {
    covered: false, settling: () => {}, obscure: () => {},
    post, plays: [play('a', 1)], states: {}, released: new Set(), written: new Map(), tally: null, reader: { author: false, caster: false }, place: 'thread', reach: 'post', still: false, moment: null,
    show, followed, ink: NO_INK, holdScreen: () => {}, holdLandings: () => {}, marks: null, save: async () => ({ ok: false, error: 'no' }), release: async () => ({ ok: false, error: 'no' }), nameOf: () => 'Spritey', give: async () => ({ ok: false, error: 'no' }), moreGifts: async () => {}, wallet: null,
    children: <Probe />, ...over,
  };
  const view = renderInWorld(<div data-kb-content-area=""><ItsCurtainsEffect {...props} /></div>);
  return { show, followed, props, ...view };
}
const last = (show: ReturnType<typeof mount>['show']): CardView => show.mock.calls.filter((c) => c[0] !== null).at(-1)![0]!;
const rowCover = (shut: number, total: number): RowCover => ({ shut, total, open: vi.fn(), encore: vi.fn() });
const words = () => screen.getByText('The words of the post.');

beforeEach(() => {
  __resetPointer();
  document.documentElement.setAttribute('data-kb-motion', 'reduce');
  HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never;
});
afterEach(() => {
  cleanup();
  __stopConfetti();
  vi.restoreAllMocks();
  for (const k of ['clientWidth', 'clientHeight', 'clientLeft', 'clientTop']) delete (HTMLElement.prototype as unknown as Record<string, unknown>)[k];
  document.documentElement.removeAttribute('data-kb-motion');
});

/** Counts the times it is mounted: a mount is what a moment's landing runs again on (`MomentEffects` arrives its play on each mount). */
function Mounted({ mounts }: { readonly mounts: () => void }) {
  useEffect(() => { mounts(); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once, as it mounts
  return <p>The words of the post.</p>;
}

describe('the words under the effect', () => {
  test('are never mounted again when the engine gives the cover after the first draw (a moment whose play is still landing): the landing would run again, and again', () => {
    const mounts = vi.fn();
    let set!: (cover: RowCover | undefined) => void;
    function Host({ props }: { readonly props: EffectProps }) {
      const [cover, setCover] = useState<RowCover | undefined>(undefined);
      set = setCover;
      return <ItsCurtainsEffect {...props} {...(cover ? { cover } : {})} />;
    }
    const { props } = mount({ children: <Mounted mounts={mounts} /> });
    cleanup();
    mounts.mockClear();
    renderInWorld(<div data-kb-content-area=""><Host props={props} /></div>);
    expect(mounts).toHaveBeenCalledTimes(1);
    mounts.mockClear();
    act(() => set(rowCover(1, 1)));
    act(() => set(rowCover(0, 1)));
    act(() => set(undefined));
    expect(mounts).not.toHaveBeenCalled();
  });

  test('say nothing to the Lens while the engine gives no cover', () => {
    const { show } = mount();
    expect(show).not.toHaveBeenCalled();
  });
});

describe('with the engine\'s cover (a post in a thread)', () => {
  test('draws the words alone: no curtain of its own, nothing made inert', () => {
    const { container } = mount({ cover: rowCover(1, 1) });
    expect(screen.queryByRole('button')).toBeNull();
    expect(container.querySelector('[inert]')).toBeNull();
    expect(words()).toBeVisible();
  });

  test('tells the Lens the cover\'s state: one curtain shut, with Open as the control', () => {
    const c = rowCover(1, 1);
    const { show } = mount({ cover: c });
    const view = last(show);
    expect(view.state).toBe('Shut for you');
    expect(view.yours).toBe(true);
    expect(view.controls).toEqual([{ kind: 'press', label: 'Open the curtain', run: c.open }]);
    expect(viewProblems(view, { holds: false, covers: true })).toEqual([]);
  });

  test('tells which of a stack the reader is at, and ends in Encore once all are open', () => {
    const c = rowCover(2, 3);
    const { show, unmount } = mount({ cover: c, plays: [play('b', 2), play('a', 1)] });
    expect(last(show).state).toBe('2 of 3 shut for you');
    expect(viewProblems(last(show), { holds: false, covers: true })).toEqual([]);
    unmount();
    const open = rowCover(0, 3);
    const again = mount({ cover: open });
    expect(last(again.show).state).toBe('Open for you');
    expect(last(again.show).yours).toBe(false);
    expect(last(again.show).controls).toEqual([{ kind: 'press', label: 'Encore', run: open.encore }]);
  });

  test('follows nothing on sight, live or in a moment: the gesture is the engine\'s cover\'s', () => {
    const live = mount({ cover: rowCover(1, 1) });
    expect(live.followed).not.toHaveBeenCalled();
    live.unmount();
    const moment = mount({ cover: rowCover(1, 1), moment: { at: 0 } });
    expect(moment.followed).not.toHaveBeenCalled();
  });

  test('follows the cue once when the curtain opens (fewer of its own shut, of the same total), and not on a total that changes, a curtain shut again, or a moment', () => {
    const row = (props: EffectProps, own: number, shut: number, total: number) => (
      <ShutCardsCtx.Provider value={Array<string>(own).fill('its-curtains')}>
        <div data-kb-content-area=""><ItsCurtainsEffect {...props} cover={rowCover(shut, total)} /></div>
      </ShutCardsCtx.Provider>
    );
    const { followed, props, ...first } = mount();
    first.unmount();
    const { rerender } = render(row(props, 3, 3, 3));
    expect(followed).not.toHaveBeenCalled();
    rerender(row(props, 2, 2, 2));
    expect(followed, 'a play going is no gesture').not.toHaveBeenCalled();
    rerender(row(props, 2, 2, 2));
    expect(followed).not.toHaveBeenCalled();
    rerender(row(props, 1, 1, 2));
    expect(followed).toHaveBeenCalledTimes(1);
    rerender(row(props, 2, 2, 2));
    rerender(row(props, 0, 0, 2));
    expect(followed).toHaveBeenCalledTimes(1);
    const inMoment = mount({ moment: { at: 0 } });
    inMoment.unmount();
    const moment = render(row(inMoment.props, 1, 1, 1));
    moment.rerender(row(inMoment.props, 0, 0, 1));
    expect(inMoment.followed).not.toHaveBeenCalled();
  });

  test('another card\'s cover opening over the curtain is not the curtain opening: its cue is still to follow (#2410)', () => {
    const row = (props: EffectProps, cards: readonly string[]) => (
      <ShutCardsCtx.Provider value={cards}>
        <div data-kb-content-area=""><ItsCurtainsEffect {...props} cover={rowCover(cards.length, 2)} /></div>
      </ShutCardsCtx.Provider>
    );
    const { followed, props, ...first } = mount();
    first.unmount();
    const { rerender } = render(row(props, ['tune-it-out', 'its-curtains']));
    rerender(row(props, ['its-curtains']));
    expect(followed, 'the set over it went').not.toHaveBeenCalled();
    rerender(row(props, []));
    expect(followed).toHaveBeenCalledTimes(1);
  });

  test('clears the Lens\'s view when it goes', () => {
    const { show, unmount } = mount({ cover: rowCover(1, 1) });
    unmount();
    expect(show).toHaveBeenLastCalledWith(null);
  });
});

describe('the Lens it shows to changes', () => {
  test('the old one is cleared when the show function changes, and the new one when the card goes', () => {
    const a = vi.fn<(view: CardView | null) => void>();
    const b = vi.fn<(view: CardView | null) => void>();
    const probe = mount({ cover: rowCover(1, 1) });
    const { props } = probe;
    probe.unmount();
    let swap = () => {};
    function Host() {
      const [second, setSecond] = useState(false);
      swap = () => setSecond(true);
      return <ItsCurtainsEffect {...props} cover={rowCover(1, 1)} show={second ? b : a} />;
    }
    const { unmount } = renderInWorld(<div data-kb-content-area=""><Host /></div>);
    expect(a).toHaveBeenLastCalledWith(expect.objectContaining({ state: expect.anything() }));
    act(() => swap());
    expect(a).toHaveBeenLastCalledWith(null);
    expect(b).toHaveBeenLastCalledWith(expect.objectContaining({ state: expect.anything() }));
    unmount();
    expect(b).toHaveBeenLastCalledWith(null);
  });
});

describe('without a cover (History, which draws no row card)', () => {
  test('draws the words alone: no curtain, no overlay, no host, nothing inert, nothing said to the words about being covered, and nothing said to the Lens', () => {
    const { container, show, followed } = mount();
    expect(container.innerHTML).toBe('<div data-kb-content-area=""><p data-covered="false">The words of the post.</p></div>');
    expect(screen.queryByRole('button')).toBeNull();
    expect(show.mock.calls.filter((c) => c[0] !== null)).toEqual([]);
    expect(followed).not.toHaveBeenCalled();
  });
});

describe('the Lens\'s state counts what is shut, not where the reader stands', () => {
  test('3 shut of 3 says 3, and 1 shut of 3 says 1', () => {
    expect(stateOf(3, 3)).toBe('3 of 3 shut for you');
    expect(stateOf(1, 3)).toBe('1 of 3 shut for you');
    expect(stateOf(0, 3)).toBe('Open for you');
    expect(stateOf(1, 1)).toBe('Shut for you');
  });
});
