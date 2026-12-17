/**
 * Below the Fold's effect (docs/plans/2026-11-11-below-the-fold-plan.md, Task 3): a post that wears it is one bar until a reader
 * presses it. Read here: folded at mount, a press opens and a second folds, the keyboard presses the same button, the Lens is
 * told each state in the plan's words, a play's moment draws it as the thread does, and the effect clears its view when it goes.
 */
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Act } from '../../../../engine/ui/data/api.ts';
import type { CardPlay, CardView, EffectProps } from '../../../../engine/ui/cards/types.ts';
import { viewProblems } from '../../../../engine/ui/cards/lens-words.ts';
import { BelowTheFoldEffect } from './Effect.tsx';
import { NO_INK } from '../../../../engine/ui/cards/claims.ts';
import { jolt } from '../../../../engine/ui/frame/jolt.ts';
import { threadWorld } from '../../../../engine/ui/composer/support.tsx';
import { LoadedThread } from '../../../../engine/ui/loaded.tsx';
import { renderIn, testInstance } from '../../../../engine/ui/test-world.tsx';
import { landsOn, type CardRules } from '../../../../engine/rules/cards.ts';
import type { Instance } from '../../../../engine/rules/types.ts';
import type { CardUi } from '../../../../engine/ui/cards/types.ts';

/* `useSound` is faked and records each `play(key, opts)`; `jolt` is mocked, so a test sees what plays and shakes (docs/plans/2026-11-29-below-the-fold-sounds-design.md). */
const played = vi.hoisted(() => [] as Array<[string, unknown]>);
vi.mock('../../../../engine/ui/audio/sound.ts', async (original) => {
  const actual = await original<typeof import('../../../../engine/ui/audio/sound.ts')>();
  return { ...actual, useSound: () => ({ play: async (key: string, opts: unknown) => { played.push([key, opts]); return null; }, loop: () => ({ setGain() {}, stop() {} }), caption() {} }) };
});
vi.mock('../../../../engine/ui/frame/jolt.ts', () => ({ jolt: vi.fn() }));

const post: Act = { id: 'p1', character: 'c1', kind: 'post', thread: 't1', targetActId: null, seq: 1, createdAt: '2026-11-11T12:00:00Z', payload: { body: 'hi' }, currentPayload: { body: 'hi' }, editedAt: null } as unknown as Act;
const play: CardPlay = { id: 'f1', card: 'below-the-fold', layer: 1, caster: 'c2', message: '', config: {}, playedAt: '2026-11-11T12:00:00Z', post: 'p1' };

/** The effect's props, with `show` and `followed` spies; `over` changes any of them. */
function setup(over: Partial<EffectProps> = {}) {
  const show = vi.fn<(view: CardView | null) => void>();
  const followed = vi.fn();
  const props: EffectProps = {
    covered: false, settling: () => {}, obscure: () => {},
    post, plays: [play], states: {}, released: new Set(), written: new Map(), tally: null, reader: { author: false, caster: false }, place: 'thread', reach: 'post', still: false, moment: null,
    show, followed, ink: NO_INK, holdScreen: () => {}, holdLandings: () => {}, marks: null, save: async () => ({ ok: false, error: 'no' }), release: async () => ({ ok: false, error: 'no' }), nameOf: () => 'Spritey', give: async () => ({ ok: false, error: 'no' }), moreGifts: async () => {}, wallet: null,
    children: <p>The words of the post.</p>, ...over,
  };
  const rendered = render(<BelowTheFoldEffect {...props} />);
  return { show, followed, props, ...rendered };
}
const last = (show: ReturnType<typeof setup>['show']): CardView => show.mock.calls.filter((c) => c[0] !== null).at(-1)![0]!;

beforeEach(() => { played.length = 0; vi.mocked(jolt).mockClear(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

/** The row's fold, as the engine gives it: closed or open, with a toggle the test holds. */
const folded = (open = false, moves = false) => ({ fold: { open, toggle: vi.fn(), moves } });

describe('Below the Fold', () => {
  test('given the row\'s fold it draws `children` alone: no bar, no wrapper, and the words are not hidden by this effect', () => {
    const { container } = setup(folded());
    expect(container.innerHTML).toBe('<p>The words of the post.</p>');
    expect(screen.getByText('The words of the post.')).toBeVisible();
  });

  test('without a fold (a place that has no row) it draws `children` alone and says nothing to the Lens', () => {
    const { container, show, followed } = setup();
    expect(container.innerHTML).toBe('<p>The words of the post.</p>');
    expect(screen.queryByRole('button')).toBeNull();
    expect(show.mock.calls.filter((c) => c[0] !== null)).toEqual([]);
    expect(followed).not.toHaveBeenCalled();
  });

  test('tells the Lens the row\'s state with the row\'s press as its one control, and follows nothing until the bar is pressed', () => {
    const toggle = vi.fn();
    const { show, followed, rerender, props } = setup({ fold: { open: false, toggle, moves: false } });
    const closed = last(show);
    expect(closed).toMatchObject({ progress: null, state: 'Folded for you', ends: 'Ends when you press Show post.', yours: true, notes: {} });
    expect(closed.controls).toHaveLength(1);
    expect(closed.controls[0]).toMatchObject({ kind: 'press', label: 'Show post', run: toggle });
    expect(followed).not.toHaveBeenCalled();
    rerender(<BelowTheFoldEffect {...props} fold={{ open: true, toggle, moves: false }} />);
    const open = last(show);
    expect(open).toMatchObject({ state: 'Open for you', yours: false });
    expect(open.controls[0]).toMatchObject({ kind: 'press', label: 'Hide post', run: toggle });
    /* The row's open state changing is the bar pressed: that, and only that, follows the cue (below). */
    expect(followed).toHaveBeenCalledTimes(1);
    expect(viewProblems(closed, { holds: false, covers: true })).toEqual([]);
    expect(viewProblems(open, { holds: false, covers: false })).toEqual([]);
  });

  test('the bar pressed follows the cue once: a change of the row\'s open state is the press, mounting is not', () => {
    const toggle = vi.fn();
    const { followed, rerender, props } = setup({ fold: { open: false, toggle, moves: false } });
    expect(followed).not.toHaveBeenCalled();
    rerender(<BelowTheFoldEffect {...props} fold={{ open: true, toggle, moves: false }} />);
    expect(followed).toHaveBeenCalledTimes(1);
    rerender(<BelowTheFoldEffect {...props} fold={{ open: false, toggle, moves: false }} />);
    rerender(<BelowTheFoldEffect {...props} fold={{ open: true, toggle, moves: false }} />);
    expect(followed).toHaveBeenCalledTimes(1);
  });

  test('in a moment nothing is followed, whatever the row does', () => {
    const toggle = vi.fn();
    const { followed, rerender, props } = setup({ moment: { at: 1 }, fold: { open: false, toggle, moves: false } });
    rerender(<BelowTheFoldEffect {...props} fold={{ open: true, toggle, moves: false }} />);
    expect(followed).not.toHaveBeenCalled();
  });

  test('mounted already open (the reader pressed the bar before the effect loaded) follows the cue once, plays and jolts nothing, and a later press follows nothing more', () => {
    const toggle = vi.fn();
    const { followed, rerender, props } = setup({ fold: { open: true, toggle, moves: false } });
    expect(followed).toHaveBeenCalledTimes(1);
    expect(played).toEqual([]);
    expect(jolt).not.toHaveBeenCalled();
    rerender(<BelowTheFoldEffect {...props} fold={{ open: false, toggle, moves: false }} />);
    expect(followed).toHaveBeenCalledTimes(1);
  });

  test('mounted already open in a moment follows nothing', () => {
    const { followed } = setup({ moment: { at: 1 }, fold: { open: true, toggle: vi.fn(), moves: false } });
    expect(followed).not.toHaveBeenCalled();
  });

  test('clears its view when it goes', () => {
    const { show, unmount } = setup(folded());
    unmount();
    expect(show).toHaveBeenLastCalledWith(null);
  });

  describe('sounds and the jolt', () => {
    const OPTS = { group: 'below-the-fold', voices: 1 };
    const keys = () => played.map((p) => p[0]);
    const row = (open: boolean, moves: boolean) => ({ fold: { open, toggle: () => {}, moves } });

    test('mount, folded or open, plays nothing and jolts nothing', () => {
      vi.useFakeTimers();
      setup(row(false, false));
      setup(row(false, true));
      setup(row(true, true));
      act(() => { vi.advanceTimersByTime(1000); });
      expect(played).toEqual([]);
      expect(jolt).not.toHaveBeenCalled();
    });

    test("the Lens's press control is the row's press: it plays nothing itself, so a press sounds once, from the row's change", () => {
      vi.useFakeTimers();
      const toggle = vi.fn();
      const { show } = setup({ fold: { open: false, toggle, moves: false } });
      act(() => { (last(show).controls[0] as { run: () => void }).run(); });
      expect(toggle).toHaveBeenCalledTimes(1);
      expect(played).toEqual([]);
    });

    test('a row that moves: opening plays the open; closing plays the close and jolts once, at 410 ms', () => {
      vi.useFakeTimers();
      const { rerender, props } = setup(row(false, true));
      rerender(<BelowTheFoldEffect {...props} {...row(true, true)} />);
      expect(played).toEqual([['below-the-fold.open', OPTS]]);
      rerender(<BelowTheFoldEffect {...props} {...row(false, true)} />);
      expect(keys()).toEqual(['below-the-fold.open', 'below-the-fold.close']);
      expect(played[1]![1]).toEqual(OPTS);
      act(() => { vi.advanceTimersByTime(409); });
      expect(jolt).not.toHaveBeenCalled();
      act(() => { vi.advanceTimersByTime(1); });
      expect(jolt).toHaveBeenCalledTimes(1);
      act(() => { vi.advanceTimersByTime(2000); });
      expect(jolt).toHaveBeenCalledTimes(1);
    });

    test('a row that moves: closing, then reopening at 200 ms, plays the open and never jolts', () => {
      vi.useFakeTimers();
      const { rerender, props } = setup(row(true, true));
      rerender(<BelowTheFoldEffect {...props} {...row(false, true)} />);
      act(() => { vi.advanceTimersByTime(200); });
      rerender(<BelowTheFoldEffect {...props} {...row(true, true)} />);
      expect(keys()).toEqual(['below-the-fold.close', 'below-the-fold.open']);
      act(() => { vi.advanceTimersByTime(2000); });
      expect(jolt).not.toHaveBeenCalled();
    });

    test('a row that does not move: a close plays the slam and jolts at once', () => {
      vi.useFakeTimers();
      const { rerender, props } = setup(row(true, false));
      rerender(<BelowTheFoldEffect {...props} {...row(false, false)} />);
      expect(played).toEqual([['below-the-fold.slam', OPTS]]);
      expect(jolt).toHaveBeenCalledTimes(1);
    });

    describe('a landing (the play arriving on this screen: not the reader\'s press)', () => {
      const landing = { play: 'f1', phase: 'covered' as const };

      test('given `landing`, a change of `open` to shut plays the close take, jolts at 410 ms, and does not call `followed`', () => {
        vi.useFakeTimers();
        const { rerender, props, followed } = setup({ landing, ...row(true, true) });
        rerender(<BelowTheFoldEffect {...props} {...row(false, true)} />);
        expect(keys()).toEqual(['below-the-fold.close']);
        expect(played[0]![1]).toEqual(OPTS);
        act(() => { vi.advanceTimersByTime(410); });
        expect(jolt).toHaveBeenCalledTimes(1);
        expect(followed).not.toHaveBeenCalled();
      });

      test('given `landing`, a change of `open` to shut on a row that does not move plays the slam and jolts at once, and calls no `followed`', () => {
        const { rerender, props, followed } = setup({ landing, ...row(true, false) });
        rerender(<BelowTheFoldEffect {...props} {...row(false, false)} />);
        expect(played).toEqual([['below-the-fold.slam', OPTS]]);
        expect(jolt).toHaveBeenCalledTimes(1);
        expect(followed).not.toHaveBeenCalled();
      });

      test('mounted open while `landing` is given calls no `followed`, plays nothing and jolts nothing', () => {
        const { followed } = setup({ landing, ...row(true, true) });
        expect(followed).not.toHaveBeenCalled();
        expect(played).toEqual([]);
        expect(jolt).not.toHaveBeenCalled();
      });

      test('a reader\'s press while `landing` is still given at `opened`, after the landing\'s own shut, follows the cue once', () => {
        const { rerender, props, followed } = setup({ landing, ...row(true, false) });
        rerender(<BelowTheFoldEffect {...props} {...row(false, false)} />);
        expect(followed).not.toHaveBeenCalled();
        rerender(<BelowTheFoldEffect {...props} landing={{ play: 'f1', phase: 'opened' }} {...row(false, false)} />);
        rerender(<BelowTheFoldEffect {...props} landing={{ play: 'f1', phase: 'opened' }} {...row(true, false)} />);
        expect(followed).toHaveBeenCalledTimes(1);
      });

      test('a close the reader presses while the same landing is still given at `opened`, after its own shut and its own reopening, follows the cue once', () => {
        const { rerender, props, followed } = setup({ landing, ...row(true, false) });
        rerender(<BelowTheFoldEffect {...props} {...row(false, false)} />);
        rerender(<BelowTheFoldEffect {...props} {...row(true, false)} />);
        expect(followed).not.toHaveBeenCalled();
        rerender(<BelowTheFoldEffect {...props} landing={{ play: 'f1', phase: 'opened' }} {...row(false, false)} />);
        expect(followed).toHaveBeenCalledTimes(1);
      });

      test('a second landing on the same post, its own shut included, follows nothing either', () => {
        const { rerender, props, followed } = setup({ landing, ...row(true, false) });
        rerender(<BelowTheFoldEffect {...props} {...row(false, false)} />);
        rerender(<BelowTheFoldEffect {...props} landing={undefined} {...row(false, false)} />);
        rerender(<BelowTheFoldEffect {...props} landing={{ play: 'f2', phase: 'covered' }} {...row(true, false)} />);
        rerender(<BelowTheFoldEffect {...props} landing={{ play: 'f2', phase: 'opened' }} {...row(false, false)} />);
        expect(followed).not.toHaveBeenCalled();
      });

      test('the reader\'s press after the landing still follows the cue once', () => {
        const { rerender, props, followed } = setup({ landing, ...row(true, false) });
        rerender(<BelowTheFoldEffect {...props} {...row(false, false)} />);
        rerender(<BelowTheFoldEffect {...props} landing={undefined} {...row(true, false)} />);
        expect(followed).toHaveBeenCalledTimes(1);
      });
    });

    test('unmounting with a slam pending jolts nothing afterwards', () => {
      vi.useFakeTimers();
      const { rerender, props, unmount } = setup(row(true, true));
      rerender(<BelowTheFoldEffect {...props} {...row(false, true)} />);
      unmount();
      act(() => { vi.advanceTimersByTime(2000); });
      expect(jolt).not.toHaveBeenCalled();
    });
  });
});

/*
 * One sound per press, everywhere (docs/plans/2026-11-29-origin-row-plan.md, Task 5): the ORIGIN box and a moment draw the post's row, whose bar is the engine's, so a press there
 * sounds as it does in a thread, once, from this effect's own hanging on the row's `open`.
 */
describe('Below the Fold in the ORIGIN box and in a moment: the row\'s bar, one sound per press', () => {
  const art = { color: '#000000', ink: '#ffffff', canvas: '', mark: '', credit: 'Test' };
  const rules = (key: string): CardRules => ({ ...testInstance.cards[0]!, key, name: key, stack: 3, reaches: ['post'], lasts: { unit: 'day', count: 7 }, canApply: (t, e, _c, now) => landsOn({ key, reaches: ['post'], stack: 3 }, t, e, now) });
  const world: Instance = { ...testInstance, cards: [...testInstance.cards, rules('below-the-fold'), rules('hold')] };
  const cards: CardUi[] = [
    { key: 'below-the-fold', art, summary: 'x', describe: () => 'x', Effect: BelowTheFoldEffect, foldsRow: true },
    { key: 'hold', art, summary: 'x', describe: () => 'x', Effect: ({ children }: EffectProps) => <>{children}</>, takeover: true },
  ];
  const open = async (w: ReturnType<typeof threadWorld>, origin: string) => {
    const made = await w.fake.spin(origin, w.zed, 'Spun off', 'Taking this elsewhere.');
    if (!made.ok) throw new Error(made.error);
    renderIn(w.fake, <LoadedThread thread={made.value.thread.id} />, { path: `/t/${made.value.thread.id}`, instance: world, cards });
    return screen.findByRole('group', { name: 'Origin' });
  };
  const press = async (box: HTMLElement, name: RegExp) => {
    const bar = await waitFor(() => { const b = box.querySelector<HTMLElement>('.kb-fold-bar'); expect(b).not.toBeNull(); return b!; });
    await userEvent.click(within(bar).getByRole('button', { name }));
  };

  test('a live fold in the ORIGIN box: a press plays the open once, the second plays the slam once and jolts once', async () => {
    const w = threadWorld(3);
    w.fake.seed.card(w.spritey, w.ids[1]!, 'below-the-fold', { message: 'fold' });
    const box = await open(w, w.ids[1]!);
    await press(box, /^Show post/u);
    await waitFor(() => expect(played.map((p) => p[0])).toEqual(['below-the-fold.open']));
    await press(box, /^Hide post/u);
    await waitFor(() => expect(played.map((p) => p[0])).toEqual(['below-the-fold.open', 'below-the-fold.slam']));
    expect(jolt).toHaveBeenCalledTimes(1);
  });

  test('a fold in a moment (a box spun from a play whose moment held it) sounds the same, once per press', async () => {
    const w = threadWorld(3);
    w.fake.seed.card(w.spritey, w.ids[1]!, 'below-the-fold', { message: 'fold' });
    w.fake.clock.advance(60_000);
    const hold = w.fake.seed.card(w.spritey, w.ids[1]!, 'hold', { message: 'read it' });
    const box = await open(w, hold);
    expect(box.querySelector('.kb-origin-row')).toHaveAttribute('hidden');
    await press(box, /^Show post/u);
    await waitFor(() => expect(played.map((p) => p[0])).toEqual(['below-the-fold.open']));
    await press(box, /^Hide post/u);
    await waitFor(() => expect(played.map((p) => p[0])).toEqual(['below-the-fold.open', 'below-the-fold.slam']));
  });
});
