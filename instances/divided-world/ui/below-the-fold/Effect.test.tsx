/**
 * Below the Fold's effect (docs/plans/2026-11-11-below-the-fold-plan.md, Task 3): a post that wears it is one bar until a reader
 * presses it. Read here: folded at mount, a press opens and a second folds, the keyboard presses the same button, the Lens is
 * told each state in the plan's words, a play's moment draws it as the thread does, and the effect clears its view when it goes.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Act } from '../../../../engine/ui/data/api.ts';
import type { CardPlay, CardView, EffectProps } from '../../../../engine/ui/cards/types.ts';
import { viewProblems } from '../../../../engine/ui/cards/lens-words.ts';
import { BelowTheFoldEffect } from './Effect.tsx';
import { NO_INK } from '../../../../engine/ui/cards/claims.ts';
import { jolt } from '../../../../engine/ui/frame/jolt.ts';

/* `useSound` is faked and records each `play(key, opts)`; `jolt` is mocked, so a test sees what plays and shakes (docs/plans/2026-11-29-below-the-fold-sounds-design.md). */
const played = vi.hoisted(() => [] as Array<[string, unknown]>);
vi.mock('../../../../engine/ui/audio/sound.ts', async (original) => {
  const actual = await original<typeof import('../../../../engine/ui/audio/sound.ts')>();
  return { ...actual, useSound: () => ({ play: async (key: string, opts: unknown) => { played.push([key, opts]); return null; }, loop: () => ({ setGain() {}, stop() {} }), caption() {} }) };
});
vi.mock('../../../../engine/ui/frame/jolt.ts', () => ({ jolt: vi.fn() }));

const post: Act = { id: 'p1', character: 'c1', kind: 'post', thread: 't1', targetActId: null, seq: 1, createdAt: '2026-11-11T12:00:00Z', payload: { body: 'hi' }, currentPayload: { body: 'hi' }, editedAt: null } as unknown as Act;
const play: CardPlay = { id: 'f1', card: 'below-the-fold', layer: 1, caster: 'c2', message: '', config: {}, playedAt: '2026-11-11T12:00:00Z', post: 'p1' };

/** The effect's props, with `show` and `met` spies; `over` changes any of them. */
function setup(over: Partial<EffectProps> = {}) {
  const show = vi.fn<(view: CardView | null) => void>();
  const met = vi.fn();
  const props: EffectProps = {
    covered: false, obscure: () => {},
    post, plays: [play], states: {}, released: new Set(), written: new Map(), reader: { author: false, caster: false }, place: 'thread', reach: 'post', still: false, moment: null,
    show, met, ink: NO_INK, holdScreen: () => {}, marks: null, save: async () => ({ ok: false, error: 'no' }), release: async () => ({ ok: false, error: 'no' }), nameOf: () => 'Spritey', give: async () => ({ ok: false, error: 'no' }), moreGifts: async () => {}, wallet: null,
    children: <p>The words of the post.</p>, ...over,
  };
  const rendered = render(<BelowTheFoldEffect {...props} />);
  return { show, met, props, ...rendered };
}
const bar = () => screen.getByRole('button', { name: /Show post|Hide post/u });
const last = (show: ReturnType<typeof setup>['show']): CardView => show.mock.calls.filter((c) => c[0] !== null).at(-1)![0]!;

beforeEach(() => { played.length = 0; vi.mocked(jolt).mockClear(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('Below the Fold', () => {
  test('is folded at mount: the bar says Show post, and the post\'s words are not visible', () => {
    setup();
    expect(bar()).toHaveTextContent('Show post');
    expect(bar()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByText('The words of the post.')).not.toBeVisible();
  });

  test('a press opens it and a second press folds it', async () => {
    const user = userEvent.setup();
    setup();
    await user.click(bar());
    expect(bar()).toHaveAttribute('aria-expanded', 'true');
    expect(bar()).toHaveTextContent('Hide post');
    expect(screen.getByText('The words of the post.')).toBeVisible();
    await user.click(bar());
    expect(bar()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByText('The words of the post.')).not.toBeVisible();
  });

  test('the bar names the region it controls, and the arrow is hidden from a screen reader', () => {
    const { container } = setup();
    const id = bar().getAttribute('aria-controls')!;
    expect(id).not.toBe('');
    expect(container.querySelector(`#${CSS.escape(id)}`)).toContainElement(screen.getByText('The words of the post.', { selector: 'p' }));
    expect(bar().querySelector('[aria-hidden="true"]')).not.toBeNull();
  });

  test('the keyboard opens it: Enter and Space on the focused button', async () => {
    const user = userEvent.setup();
    setup();
    await user.tab();
    expect(bar()).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(bar()).toHaveAttribute('aria-expanded', 'true');
    await user.keyboard(' ');
    expect(bar()).toHaveAttribute('aria-expanded', 'false');
    await user.keyboard(' ');
    expect(bar()).toHaveAttribute('aria-expanded', 'true');
  });

  test('says the folded view at mount and the open view after a press, and the view\'s control toggles it too', async () => {
    const user = userEvent.setup();
    const { show } = setup();
    const folded = last(show);
    expect(folded).toMatchObject({ progress: null, state: 'Folded for you', ends: 'Ends when you press Show post.', yours: true, notes: {} });
    expect(folded.controls).toHaveLength(1);
    expect(folded.controls[0]).toMatchObject({ kind: 'press', label: 'Show post' });
    await user.click(bar());
    const open = last(show);
    expect(open).toMatchObject({ progress: null, state: 'Open for you', ends: 'Ends when you press Show post.', yours: false, notes: {} });
    expect(open.controls[0]).toMatchObject({ kind: 'press', label: 'Hide post' });
    expect(viewProblems(folded, { holds: false, covers: true })).toEqual([]);
    expect(viewProblems(open, { holds: false, covers: false })).toEqual([]);
    /* The Lens's own control folds it again, and opens it again. */
    act(() => { (last(show).controls[0] as { run: () => void }).run(); });
    expect(bar()).toHaveAttribute('aria-expanded', 'false');
    act(() => { (last(show).controls[0] as { run: () => void }).run(); });
    expect(bar()).toHaveAttribute('aria-expanded', 'true');
  });

  test('meets the card once, when the bar is first drawn, and not again on a press', async () => {
    const user = userEvent.setup();
    const { met } = setup();
    expect(met).toHaveBeenCalledTimes(1);
    await user.click(bar());
    await user.click(bar());
    expect(met).toHaveBeenCalledTimes(1);
  });

  test('in a play\'s moment it starts folded with an enabled bar; a press shows the words and a second press folds them again', async () => {
    const user = userEvent.setup();
    setup({ still: false, moment: { at: 1 } });
    expect(bar()).toBeEnabled();
    expect(bar()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByText('The words of the post.')).not.toBeVisible();
    await user.click(bar());
    expect(bar()).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('The words of the post.')).toBeVisible();
    await user.click(bar());
    expect(bar()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByText('The words of the post.')).not.toBeVisible();
  });

  test('in a moment the Lens is given the press control, and it works', () => {
    const { show } = setup({ still: false, moment: { at: 1 } });
    expect(last(show).state).toBe('Folded for you');
    expect(last(show).controls[0]).toMatchObject({ kind: 'press', label: 'Show post' });
    act(() => { (last(show).controls[0] as { run: () => void }).run(); });
    expect(bar()).toHaveAttribute('aria-expanded', 'true');
  });

  test('the live form does not depend on `still`: even handed still: true with no moment, the bar is enabled, opens and says its press control', async () => {
    const user = userEvent.setup();
    const { show } = setup({ still: true, moment: null });
    expect(bar()).toBeEnabled();
    expect(last(show).controls).toHaveLength(1);
    await user.click(bar());
    expect(bar()).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('The words of the post.')).toBeVisible();
  });

  test('in a moment nothing is met, however the reader opens and folds it', async () => {
    const user = userEvent.setup();
    const { met } = setup({ still: false, moment: { at: 1 } });
    await user.click(bar());
    await user.click(bar());
    expect(met).not.toHaveBeenCalled();
  });

  test('in the ORIGIN box it behaves as in the thread', async () => {
    const user = userEvent.setup();
    setup({ place: 'origin' });
    expect(bar()).toHaveAttribute('aria-expanded', 'false');
    await user.click(bar());
    expect(screen.getByText('The words of the post.')).toBeVisible();
  });

  test('it is folded for everyone alike: the author and the caster see the same bar', () => {
    for (const reader of [{ author: true, caster: false }, { author: false, caster: true }]) {
      const { unmount } = setup({ reader });
      expect(bar()).toHaveAttribute('aria-expanded', 'false');
      expect(bar()).not.toBeDisabled();
      unmount();
    }
  });

  test('the bar is one of the pieces a post keeps over its ink (`data-kb-over-ink`), so Whoops! starts no scrub from a press on it, and the press still reaches everything above', () => {
    const { container } = setup();
    expect(bar().closest('[data-kb-over-ink]')).toBe(bar());
    const reached = vi.fn();
    for (const type of ['pointerdown', 'touchstart']) container.addEventListener(type, reached);
    fireEvent.pointerDown(bar());
    fireEvent.touchStart(bar());
    expect(reached).toHaveBeenCalledTimes(2);
  });

  test('clears its view when it goes', () => {
    const { show, unmount } = setup();
    unmount();
    expect(show).toHaveBeenLastCalledWith(null);
  });

  test('in a post\'s row (given `fold`) it draws the children and no bar of its own, and tells the Lens the row\'s state with the row\'s press', () => {
    const toggle = vi.fn();
    const { container, show, met, rerender, props } = setup({ fold: { open: false, toggle, moves: false } });
    expect(container.querySelector('.dw-fold-bar')).toBeNull();
    expect(screen.getByText('The words of the post.')).toBeVisible();
    const folded = last(show);
    expect(folded).toMatchObject({ progress: null, state: 'Folded for you', ends: 'Ends when you press Show post.', yours: true, notes: {} });
    expect(folded.controls).toHaveLength(1);
    expect(folded.controls[0]).toMatchObject({ kind: 'press', label: 'Show post', run: toggle });
    expect(met).toHaveBeenCalledTimes(1);
    rerender(<BelowTheFoldEffect {...props} fold={{ open: true, toggle, moves: false }} />);
    const open = last(show);
    expect(open).toMatchObject({ state: 'Open for you', yours: false });
    expect(open.controls[0]).toMatchObject({ kind: 'press', label: 'Hide post', run: toggle });
    expect(met).toHaveBeenCalledTimes(1);
    expect(viewProblems(folded, { holds: false, covers: true })).toEqual([]);
    expect(viewProblems(open, { holds: false, covers: false })).toEqual([]);
  });

  test('without `fold` the bar shows its words first and a chevron after them', () => {
    setup();
    const el = bar();
    expect(el.firstElementChild).toHaveTextContent('Show post');
    expect(el.lastElementChild?.tagName.toLowerCase()).toBe('svg');
    expect(el.lastElementChild).toHaveAttribute('aria-hidden', 'true');
  });

  describe('sounds and the jolt', () => {
    const OPTS = { group: 'below-the-fold', voices: 1 };
    const keys = () => played.map((p) => p[0]);
    const row = (open: boolean, moves: boolean) => ({ fold: { open, toggle: () => {}, moves } });

    test('mount, folded or open, plays nothing and jolts nothing', () => {
      vi.useFakeTimers();
      setup();
      setup(row(false, true));
      setup(row(true, true));
      act(() => { vi.advanceTimersByTime(1000); });
      expect(played).toEqual([]);
      expect(jolt).not.toHaveBeenCalled();
    });

    test('the in-words bar: a press plays the open, a second plays the slam and jolts once, at once', () => {
      vi.useFakeTimers();
      setup();
      fireEvent.click(bar());
      expect(played).toEqual([['below-the-fold.open', OPTS]]);
      expect(jolt).not.toHaveBeenCalled();
      fireEvent.click(bar());
      expect(keys()).toEqual(['below-the-fold.open', 'below-the-fold.slam']);
      expect(played[1]![1]).toEqual(OPTS);
      expect(jolt).toHaveBeenCalledTimes(1);
    });

    test("the Lens's press control sounds once per press, as the bar does", () => {
      vi.useFakeTimers();
      const { show } = setup();
      act(() => { (last(show).controls[0] as { run: () => void }).run(); });
      expect(played).toEqual([['below-the-fold.open', OPTS]]);
      act(() => { (last(show).controls[0] as { run: () => void }).run(); });
      expect(keys()).toEqual(['below-the-fold.open', 'below-the-fold.slam']);
      expect(jolt).toHaveBeenCalledTimes(1);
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
