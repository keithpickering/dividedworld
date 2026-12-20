/**
 * Stick Around's view on the page, with the in-memory backend (cards plan, Task 4 as amended 2026-10-30, and the owner's
 * answer on the view's story, #74): when a held post takes the reader over, what the full-screen view does with a scroll, a
 * press of BREAK FREE and an Esc, where it puts the reader when the bar fills, and who is never held. The rules themselves
 * (the bar's step, the press gap, the sides) are tested on plain numbers in cards/stick-around/hold.test.ts; this is the
 * view that feeds them and acts on what comes back.
 *
 * Nothing here has a layout: jsdom measures every box as zero, so the window, the held post's box and the view's scroller
 * are given sizes (`geometry`), and time is a fake clock whose frames and timers the test steps. That is why a frame is
 * 16 ms here and a "screen" is 500 px.
 */
import { act, fireEvent, screen, within } from '@testing-library/react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { useBand } from '../../../../engine/ui/cards/effect-bands.ts';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ThreadScreen } from '../../../../engine/ui/thread/Thread.tsx';
import { TipsProvider, useTipsStore } from '../../../../engine/ui/tips/Tips.tsx';

import { buildWorld, renderIn } from '../../../../engine/ui/test-world.tsx';
import { instanceUi } from '../index.ts';
import { TUNING } from '../../cards/stick-around/hold.ts';
import type { Act } from '../../../../engine/ui/data/api.ts';
import type { CardPlay, CardUi, EffectProps } from '../../../../engine/ui/cards/types.ts';
import { viewProblems } from '../../../../engine/ui/cards/lens-words.ts';
import { HoldStage, StickAroundEffect } from './Effect.tsx';
import { ESC_QUIET_MS } from './takeover.ts';
import { LoadedThread } from '../../../../engine/ui/loaded.tsx';
import { NO_INK } from '../../../../engine/ui/cards/claims.ts';

const SENTENCE = 'I have read every word of Spritey\'s changelog and I feel changed.';
const WINDOW = 800;
const SCREEN = 500;
const FRAME = 1000 / 60;

/* Where the window, the held post and the view's scroller are: the page has no layout in jsdom. */
const geometry = { post: { top: 200, bottom: 520 }, content: 2000 };
const scrolled = new WeakMap<Element, number>();
const isScroller = (el: Element) => el.classList.contains('kb-hold-scroll');
/** The most the post can scroll in the view. */
const MAX = () => geometry.content - SCREEN;

let boxes: ReturnType<typeof vi.spyOn>;
let scrollBy: ReturnType<typeof vi.fn>;

beforeEach(() => {
  document.documentElement.setAttribute('data-kb-motion', 'reduce');
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: WINDOW });
  scrollBy = vi.fn();
  window.scrollBy = scrollBy as unknown as typeof window.scrollBy;
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  geometry.post = { top: 200, bottom: 520 };
  geometry.content = 2000;
  boxes = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    /* The held post's words, and the post's own article around them (what the reader is put beside). */
    const held = this.classList.contains('kb-hold') || (this.matches('article') && this.id === 'post-2');
    const rect = held ? geometry.post : { top: 0, bottom: 0 };
    return { ...rect, left: 0, right: 100, width: 100, height: rect.bottom - rect.top, x: 0, y: rect.top, toJSON: () => ({}) } as DOMRect;
  });
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) { return isScroller(this) ? SCREEN : 0; });
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (this: HTMLElement) { return isScroller(this) ? geometry.content : 0; });
  vi.spyOn(HTMLElement.prototype, 'scrollTop', 'get').mockImplementation(function (this: HTMLElement) { return scrolled.get(this) ?? 0; });
  vi.spyOn(HTMLElement.prototype, 'scrollTop', 'set').mockImplementation(function (this: HTMLElement, value: number) { scrolled.set(this, value); });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.documentElement.removeAttribute('data-kb-motion');
  boxes.mockRestore();
});

/* ------------------------------------------------------------------------------ the world ---- */
/* A breaking free is kept in the page's memory by the post's id, so each world's held post is a different one. */
let worlds = 0;

function world(who: 'reader' | 'author' | 'caster' = 'reader') {
  const fake = buildWorld();
  for (let i = 0; i < worlds; i++) fake.seed.account(`filler-${i}`);
  worlds++;
  const reader = fake.seed.account('thwompson');
  const other = fake.seed.account('other');
  const third = fake.seed.account('third');
  const thwompson = fake.seed.character(reader, 'Thwompson', 'heel');
  const spritey = fake.seed.character(other, 'Spritey', 'face');
  const gloomba = fake.seed.character(third, 'Gloomba', 'face');
  const { thread, act: first } = fake.seed.thread('general', spritey, 'Level editor 2.3', 'Level editor 2.3: the full changelog');
  const held = fake.seed.post(thread, spritey, 'Every one of these was requested in this forum. You\'re welcome. Please read it this time.');
  const play = fake.seed.card(gloomba, held, 'stick-around', { message: 'required reading', config: { sentence: SENTENCE } });
  fake.signInAs({ reader, author: other, caster: third }[who]);
  return { fake, thread, held, first, play, thwompson, spritey, gloomba };
}
type World = ReturnType<typeof world>;

/**
 * The thread open, the held post off the window (so the card has not taken the reader over yet). The page is found on real
 * time, which a find needs, and the card's first settle timer (set as the page mounts, finding the post off the window and
 * doing nothing) is let run out; from there the clock is a fake that only the test advances, so no run is a hair different.
 */
async function openThread(w: World, cards: readonly CardUi[] = instanceUi.cards) {
  vi.useRealTimers();
  geometry.post = { top: 5000, bottom: 5320 };
  const rendered = renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}?page=1`, cards });
  await screen.findByText(/Please read it this time/u);
  /* Inside act, so React's own pending work (a render the page's reaction-row scope restarted when it reported its row) is flushed while the clock runs: outside act it waits for the next act, and the card would mount after the test's scrolls. */
  await act(async () => { await new Promise((r) => setTimeout(r, TUNING.settleMs + 60)); });
  vi.useFakeTimers();
  return rendered;
}

const scrollWindow = () => act(() => { window.dispatchEvent(new Event('scroll')); });
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
/** The reader scrolls the page to the post and stops: the scroll settles after the card's settle time. */
async function settleOn(post: { top: number; bottom: number }) {
  geometry.post = post;
  await scrollWindow();
  await wait(TUNING.settleMs + 20);
}
const view = () => screen.queryByRole('dialog', { name: 'Stick Around' });
const bar = () => within(view()!).getByRole('progressbar', { name: 'Break free' });
/* The bar as the eye reads it, to the percent; what a screen reader is told (`aria-valuenow`) is stepped, and tested as such. */
const level = () => Number(within(view()!).getByText(/^\d+%$/u).textContent!.replace('%', ''));
const scroller = () => view()!.querySelector<HTMLElement>('.kb-hold-scroll')!;

/** The thread open and the reader taken over: the view is up with its bar empty. */
async function openView(w: World = world(), cards: readonly CardUi[] = instanceUi.cards) {
  const rendered = await openThread(w, cards);
  await settleOn(geometry.post = { top: 200, bottom: 520 });
  expect(view()).not.toBeNull();
  return { ...rendered, w };
}

/** Frames of the clock with the reader doing `each` at the start of every one. */
async function frames(count: number, each?: (frame: number) => void) {
  for (let i = 0; i < count; i++) {
    each?.(i);
    await act(() => vi.advanceTimersByTimeAsync(FRAME));
  }
}
/** The reader pushes `px` past an end of the post (positive down) in each of `count` frames. */
const pushing = (el: Element, px: number) => () => { fireEvent.wheel(el, { deltaY: px }); };
const atEnd = (end: 'bottom' | 'top') => { scrolled.set(scroller(), end === 'bottom' ? MAX() : 0); };

/* ---------------------------------------------------------------------------------- taking over ---- */
describe('the take-over', () => {
  test('a scroll that does not settle never takes over, and a settled one with the post mostly in view does', async () => {
    await openThread(world());
    geometry.post = { top: 200, bottom: 520 };
    /* The reader scrolls on, a little each moment: the page never goes quiet for the settle time. */
    for (let i = 0; i < 12; i++) {
      await scrollWindow();
      await wait(TUNING.settleMs - 60);
    }
    expect(view()).toBeNull();
    await wait(TUNING.settleMs + 20);
    expect(view()).not.toBeNull();
  });

  test('held in its thread, the post\'s 2003 body holds only the post\'s words: no glass and no control (the owner\'s notes on #80)', async () => {
    await openThread(world());
    const held = document.querySelector('.kb-hold') as HTMLElement;
    expect(held).not.toBeNull();
    expect(held.querySelector('.kb-glass, button, [role="button"], a[href]')).toBeNull();
    /* The post's body holds no glass at all: the marks stand in its date row. */
    expect(held.closest('.kb-act-main')?.querySelector('.kb-glass')).toBeNull();
  });

  test('a settled scroll with the post mostly out of the window does not take over; once it is mostly in, it does', async () => {
    await openThread(world());
    await settleOn({ top: 700, bottom: 1020 });
    expect(view()).toBeNull();
    await settleOn({ top: 300, bottom: 620 });
    expect(view()).not.toBeNull();
  });

  test('the view is a dialog with the held post in it, the thread dimmed and inert behind it, and no Close', async () => {
    const { container } = await openView();
    const dialog = view()!;
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(within(dialog).getByRole('article', { name: /^Held post: Spritey/u })).toHaveTextContent('Please read it this time.');
    expect(container).toHaveAttribute('inert');
    expect(within(dialog).queryByRole('button', { name: 'Close' })).toBeNull();
    expect(dialog.querySelector('.kb-smoke')).toHaveAttribute('data-kb-surface', 'effect');
  });

  test('the author and the card\'s caster are never held', async () => {
    for (const who of ['author', 'caster'] as const) {
      await openThread(world(who));
      await settleOn({ top: 200, bottom: 520 });
      expect(view(), who).toBeNull();
      document.body.innerHTML = '';
    }
  });

  test('with reduced motion the pull is instant, and still happens', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    /* The post is off-centre and the page has room to scroll, so there is a pull to make. */
    Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, value: 4000 });
    await openThread(world());
    await settleOn({ top: 500, bottom: 820 });
    expect(view()).not.toBeNull();
    expect(window.scrollBy).toHaveBeenCalledTimes(1);
    expect(window.scrollTo).not.toHaveBeenCalled();
    Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, value: 0 });
  });

  test('while the view holds the reader the screen is held for the tips (no tip is shown over it), and only then', async () => {
    vi.useRealTimers();
    const w = world();
    geometry.post = { top: 5000, bottom: 5320 };
    function Held() {
      const tips = useTipsStore();
      return <p data-testid="held">{useSyncExternalStore(tips.subscribe, tips.holding, tips.holding) ? 'held' : 'free'}</p>;
    }
    renderIn(w.fake, <TipsProvider><Held /><LoadedThread thread={w.thread} /></TipsProvider>, { path: `/t/${w.thread}?page=1`, cards: instanceUi.cards });
    await screen.findByText(/Please read it this time/u);
    await new Promise((r) => setTimeout(r, TUNING.settleMs + 60));
    vi.useFakeTimers();
    expect(screen.getByTestId('held')).toHaveTextContent('free');
    await settleOn(geometry.post = { top: 200, bottom: 520 });
    expect(view()).not.toBeNull();
    expect(screen.getByTestId('held')).toHaveTextContent('held');
  });

  test('a certified release holds after a reload, and the view never opens for the reader again', async () => {
    const w = world();
    await openView(w);
    fireEvent.click(within(view()!).getByRole('checkbox', { name: /Check to be released/u }));
    await wait(50);
    expect(view()).toBeNull();
    expect((await w.fake.myReleases([w.play])).includes(w.play)).toBe(true);
    /* A reload: the page's memory is gone, the server's is not. */
    document.body.innerHTML = '';
    await openThread(w);
    await settleOn({ top: 200, bottom: 520 });
    expect(view()).toBeNull();
    expect(document.querySelector('.kb-hold')).toBeNull();
  });
});

/* ------------------------------------------------------------------------------- the bar ---- */
describe('the bar', () => {
  test('scrolling inside a long post fills nothing until an end is reached, then a push past the end fills it', async () => {
    await openView();
    const el = scroller();
    /* Reading down the post by the keyboard's page-down: the post scrolls and the bar stays empty. */
    el.focus();
    for (let i = 0; i < 3; i++) {
      await frames(3, (f) => { if (f === 0) fireEvent.keyDown(el, { key: 'PageDown' }); });
      expect(level()).toBe(0);
    }
    expect(el.scrollTop).toBeGreaterThan(0);
    expect(el.scrollTop).toBeLessThan(MAX());
    /* The wheel, partway: the browser would scroll the post, and nothing is pushed. */
    await frames(5, pushing(el, 40));
    expect(level()).toBe(0);
    /* At the end, the next page-down is pushed past it. */
    atEnd('bottom');
    await frames(2, (f) => { if (f === 0) fireEvent.keyDown(el, { key: 'PageDown' }); });
    expect(level()).toBeGreaterThan(0);
  });

  test('a slow push past an end never fills the bar against the drain, and a sustained fast one frees the reader', async () => {
    const slow = await openView();
    atEnd('bottom');
    /* 5 px a frame is 300 px a second: 0.6 screens a second, under the 1.5 the drain asks. */
    await frames(60 * 8, pushing(scroller(), 5));
    expect(level()).toBeLessThan(10);
    expect(view()).not.toBeNull();
    slow.unmount();
    document.body.innerHTML = '';

    await openView();
    atEnd('bottom');
    /* 30 px a frame is 3.6 screens a second. */
    await frames(60 * 8, pushing(scroller(), 30));
    expect(view()).toBeNull();
  });

  test('the bar drains to empty when the input stops', async () => {
    await openView();
    atEnd('bottom');
    await frames(40, pushing(scroller(), 30));
    const filled = level();
    expect(filled).toBeGreaterThan(20);
    expect(view()).not.toBeNull();
    await wait(1000);
    expect(level()).toBeLessThan(filled);
    await wait(Math.ceil(1000 / TUNING.drainPerSecond));
    expect(level()).toBe(0);
  });

  test('one huge jump of the wheel fills no more than a hard push for that moment would', async () => {
    await openView();
    atEnd('bottom');
    fireEvent.wheel(scroller(), { deltaY: 20 * SCREEN });
    await frames(2);
    expect(level()).toBeLessThan(10);
    expect(view()).not.toBeNull();
  });

  test('the BREAK FREE button fills against the same drain, and pressing slowly never frees', async () => {
    const slow = await openView();
    const press = () => fireEvent.click(within(view()!).getByRole('button', { name: 'Break free' }));
    const breakEvenMs = (TUNING.fillPerPress / TUNING.drainPerSecond) * 1000;
    /* Every 1.5 times the break-even gap: the drain wins. */
    for (let i = 0; i < 40; i++) {
      press();
      await wait(breakEvenMs * 1.5);
    }
    expect(view()).not.toBeNull();
    expect(level()).toBeLessThan(30);
    slow.unmount();
    document.body.innerHTML = '';

    await openView();
    for (let i = 0; i < 40 && view() !== null; i++) {
      fireEvent.click(within(view()!).getByRole('button', { name: 'Break free' }));
      await wait(breakEvenMs * 0.5);
    }
    expect(view()).toBeNull();
  });
});

/* -------------------------------------------------------------------------------- Esc ---- */
describe('Esc', () => {
  /* The level reached by `count` presses `gap` ms apart, with the view otherwise left alone. */
  async function reached(count: number, gap: number, press: 'button' | 'escape', init: { repeat?: boolean } = {}) {
    const { unmount } = await openView();
    for (let i = 0; i < count && view() !== null; i++) {
      if (press === 'button') fireEvent.click(within(view()!).getByRole('button', { name: 'Break free' }));
      else fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape', ...init });
      await wait(gap);
    }
    const now = view() === null ? 100 : level();
    unmount();
    document.body.innerHTML = '';
    return now;
  }

  test('each Esc press fills the bar exactly as one press of BREAK FREE does, against the same drain', async () => {
    expect(await reached(1, 40, 'button')).toBeGreaterThan(0);
    for (const count of [1, 3, 5]) {
      const button = await reached(count, 250, 'button');
      const escape = await reached(count, 250, 'escape');
      expect(escape, `${count} presses`).toBe(button);
      expect(escape).toBeGreaterThan(0);
    }
  });

  test('pressing Esc slowly never frees, and pressing it fast does, as the button does', async () => {
    const breakEvenMs = (TUNING.fillPerPress / TUNING.drainPerSecond) * 1000;
    expect(await reached(40, breakEvenMs * 1.5, 'escape')).toBeLessThan(30);
    expect(await reached(40, breakEvenMs * 0.5, 'escape')).toBe(100);
  });

  test('a held Esc, its auto-repeat arriving a few milliseconds apart, fills no faster than the button pressed as often, or than tapping 8 times a second', async () => {
    /* Eighteen repeats of a held key, 30 a second: 0.6 s, not long enough to fill the bar either way. */
    const heldKey = await reached(18, 1000 / 30, 'escape', { repeat: true });
    const heldButton = await reached(18, 1000 / 30, 'button');
    expect(heldKey).toBe(heldButton);
    /* The press gap lets one in 120 ms through: tapping every 125 ms for the same 0.6 s counts the same. */
    const tapping = await reached(5, 125, 'escape');
    expect(heldKey).toBeGreaterThan(0);
    /* Within half a press of it, since the two arrive at different moments of the drain. */
    expect(heldKey).toBeLessThanOrEqual(tapping + (TUNING.fillPerPress * 100) / 2);
  });

  test('the view never closes on Esc alone before the bar is full, has no Close, and says what Esc does', async () => {
    await openView();
    const ways = within(view()!).getByRole('status');
    expect(ways).toHaveTextContent('');
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    await wait(40);
    expect(view()).not.toBeNull();
    expect(ways).toHaveTextContent(/Esc breaks free, like the Break free button/u);
    expect(ways).not.toHaveTextContent(/does not close/u);
    expect(within(view()!).queryByRole('button', { name: 'Close' })).toBeNull();
    expect(window.scrollBy).not.toHaveBeenCalled();
  });

  test('pressing the dimmed page behind does not close the view either, and says which ways out there are', async () => {
    await openView();
    const backdrop = view()!.parentElement!;
    fireEvent.mouseDown(backdrop);
    await wait(40);
    expect(view()).not.toBeNull();
    expect(within(view()!).getByRole('status')).toHaveTextContent(/does not close this/u);
    expect(within(view()!).getByRole('status')).toHaveTextContent(/Scroll past either end of the post, press Break free, or check the box/u);
  });
});

/* ----------------------------------------------------------------------- where the reader lands ---- */
describe('where a full bar puts the reader', () => {
  test('a release pushed down lands after the post, and the view and its dimming are gone', async () => {
    const { container } = await openView();
    atEnd('bottom');
    await frames(60 * 6, pushing(scroller(), 40));
    await wait(50);
    expect(view()).toBeNull();
    expect(container).not.toHaveAttribute('inert');
    /* Just past the post's end: its bottom (520) less the sliver, scrolled to the top of the window. */
    expect(scrollBy).toHaveBeenCalledTimes(1);
    expect(scrollBy.mock.calls[0]![0].top).toBe(geometry.post.bottom - 24);
  });

  test('a release pushed up lands before the post', async () => {
    await openView();
    atEnd('top');
    await frames(60 * 6, pushing(scroller(), -40));
    await wait(50);
    expect(view()).toBeNull();
    expect(scrollBy).toHaveBeenCalledTimes(1);
    /* The post's start at the bottom of the window, a sliver of it in view. */
    expect(scrollBy.mock.calls[0]![0].top).toBe(geometry.post.top - (WINDOW - 24));
  });

  test('breaking free lasts the visit: the post is not taken again, and a fresh visit holds it again', async () => {
    const w = world();
    const first = await openView(w);
    atEnd('bottom');
    await frames(60 * 6, pushing(scroller(), 40));
    await wait(50);
    expect(view()).toBeNull();
    await settleOn({ top: 200, bottom: 520 });
    expect(view()).toBeNull();
    /* The server heard nothing of it: the reader certified nothing. */
    expect(await w.fake.myReleases([w.play])).toEqual([]);
    first.unmount();
  });
});

/* ------------------------------------------------------------------------------ the keys ---- */
describe('for a keyboard and a screen reader', () => {
  test('the checkbox at the end of the post is reached in the view, named by the caster\'s sentence, and the button says how it works', async () => {
    await openView();
    const dialog = view()!;
    const release = within(dialog).getByRole('region', { name: 'Release' });
    const checkbox = within(release).getByRole('checkbox', { name: new RegExp(SENTENCE.replace(/[.*+?^${}()|[\]\\']/gu, '.')) });
    expect(checkbox).not.toBeChecked();
    /* After the post's words, in reading order, in the same region the keyboard scrolls. */
    const post = within(dialog).getByRole('article', { name: /^Held post/u });
    expect(post.compareDocumentPosition(checkbox) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(scroller().contains(checkbox)).toBe(true);
    const button = within(dialog).getByRole('button', { name: 'Break free' });
    expect(button).toHaveAccessibleDescription(/Press it again and again to fill the bar, as fast scrolling does\. The bar drains whenever you stop\./u);
    expect(within(dialog).getByRole('progressbar', { name: 'Break free' })).toHaveAttribute('aria-valuenow', '0');
  });

  test('the release check is a Pane label', async () => {
    await openView();
    const dialog = view()!;
    const check = within(dialog).getByRole('checkbox', { name: /Check to be released/u }).closest('label')!;
    expect(check).toHaveClass('kb-hold-check', 'kb-glass-pane');
    expect(check).toHaveAttribute('data-kb-pane', 'pane');
    expect(check).not.toHaveClass('kb-glass-cut-panel');
  });

  test('the Break free bar is a Pane', async () => {
    await openView();
    const foot = within(view()!).getByRole('progressbar', { name: 'Break free' }).closest('.kb-glass-pane')!;
    expect(foot).toHaveClass('kb-hold-bar');
    expect(foot).toHaveAttribute('data-kb-pane', 'pane');
    expect(foot).not.toHaveClass('kb-glass-cut-panel');
  });

  test('Break free is a gold primary GlassButton that keeps its name and its description', async () => {
    await openView();
    const button = within(view()!).getByRole('button', { name: 'Break free' });
    expect(button).toHaveClass('kb-glass-button', 'kb-hold-button');
    expect(button).not.toHaveClass('kb-glass-cut-button');
    expect(button).toHaveAttribute('data-kb-kind', 'primary');
    expect(button).toHaveAttribute('data-kb-tone', 'ready');
    expect(document.getElementById(button.getAttribute('aria-describedby') ?? '')).toHaveTextContent(/Press it again and again/u);
  });

  test('certifying calls the server, releases the reader, and a refusal leaves the view up with its words', async () => {
    const w = world();
    await openView(w);
    vi.spyOn(w.fake, 'releaseEffect').mockResolvedValueOnce({ ok: false, error: 'the server would not' });
    fireEvent.click(within(view()!).getByRole('checkbox'));
    await wait(50);
    expect(within(view()!).getByRole('alert')).toHaveTextContent('The server would not');
    expect(within(view()!).getByRole('checkbox')).not.toBeChecked();
    fireEvent.click(within(view()!).getByRole('checkbox'));
    await wait(50);
    expect(view()).toBeNull();
  });
});

/* ------------------------------------------------------------------- two plays on one post ---- */
describe('two plays stacked on one post (#325)', () => {
  const SECOND = 'I read it twice, since I was asked twice.';
  const WORDS = /Please read it this time/u;

  test.each(['reduce', 'full'] as const)('with motion %s, the second view holds the post\'s words, drawn once, and the last release puts them back in the thread', async (motion) => {
    document.documentElement.setAttribute('data-kb-motion', motion);
    const w = world();
    const fourth = w.fake.seed.character(w.fake.seed.account('fourth'), 'Shyguy', 'face');
    w.fake.seed.card(fourth, w.held, 'stick-around', { message: 'and again', config: { sentence: SECOND } });
    await openView(w);
    const first = view()!;
    expect(within(first).getByRole('checkbox')).toHaveAccessibleName(new RegExp(SENTENCE.replace(/[.']/gu, '.'), 'u'));
    expect(within(first).getByText(WORDS)).toBeInTheDocument();

    fireEvent.click(within(first).getByRole('checkbox'));
    await wait(50);
    const second = view();
    expect(second).not.toBeNull();
    expect(within(second!).getByRole('checkbox')).toHaveAccessibleName(new RegExp(SECOND.replace(/[.']/gu, '.'), 'u'));
    expect(within(second!).getByRole('checkbox')).not.toBeChecked();
    /* The post's words are in the second view, and nowhere else: one drawing, moved. */
    expect(within(second!).getByText(WORDS)).toBeInTheDocument();
    expect(screen.getAllByText(WORDS)).toHaveLength(1);

    fireEvent.click(within(second!).getByRole('checkbox'));
    await wait(50);
    expect(view()).toBeNull();
    expect(within(document.getElementById('post-2')!).getByText(WORDS)).toBeInTheDocument();
    expect(screen.getAllByText(WORDS)).toHaveLength(1);
  });
});

/* --------------------------------------------------------------------------- touch ---- */
describe('touch', () => {
  /** A finger down on the view, and a function that moves it `px` up the screen (a drag that pushes the post down). */
  const finger = (el: Element, px: number) => {
    let y = 700;
    const touch = (clientY: number) => ({ touches: [{ clientX: 50, clientY }], targetTouches: [{ clientX: 50, clientY }], changedTouches: [{ clientX: 50, clientY }] });
    fireEvent.touchStart(el, touch(y));
    return () => { y -= px; fireEvent.touchMove(el, touch(y)); };
  };
  const inner = () => view()!.querySelector('.kb-hold-inner')!;

  test('a hard drag past the end of the post fills the bar against the drain, and a slow one does not', async () => {
    const slow = await openView();
    atEnd('bottom');
    await frames(60 * 6, ((move) => () => move())(finger(inner(), 5)));
    expect(level()).toBeLessThan(10);
    expect(view()).not.toBeNull();
    slow.unmount();
    document.body.innerHTML = '';

    await openView();
    atEnd('bottom');
    await frames(60 * 6, ((move) => () => move())(finger(inner(), 30)));
    expect(view()).toBeNull();
  });

  test('a drag that the post can take fills nothing', async () => {
    await openView();
    await frames(30, ((move) => () => move())(finger(inner(), 10)));
    expect(level()).toBe(0);
    expect(scroller().scrollTop).toBe(0);
  });

  test('a finger down while the scroll settles holds the take-over back until it lifts', async () => {
    await openThread(world());
    geometry.post = { top: 200, bottom: 520 };
    act(() => { window.dispatchEvent(new Event('touchstart')); });
    await scrollWindow();
    await wait(TUNING.settleMs * 3);
    expect(view()).toBeNull();
    act(() => { window.dispatchEvent(new Event('touchend')); });
    await wait(TUNING.settleMs + 20);
    expect(view()).not.toBeNull();
  });
});

/* ---------------------------------------------------------------- the pull, and the wheel ---- */
describe('the pull', () => {
  test('a wheel during the pull takes the page back: the pull stops where it is, and waits for the reader to settle again', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'full');
    Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, value: 4000 });
    await openThread(world());
    await settleOn({ top: 500, bottom: 820 });
    expect(view()).toBeNull();
    await wait(300);
    const scrollTo = window.scrollTo as unknown as ReturnType<typeof vi.fn>;
    expect(scrollTo.mock.calls.length).toBeGreaterThan(0);
    act(() => { window.dispatchEvent(new Event('wheel')); });
    const during = scrollTo.mock.calls.length;
    await wait(TUNING.settleMs - 60);
    expect(scrollTo.mock.calls.length, 'the pull drew no more frames').toBe(during);
    expect(view()).toBeNull();
    /* Settled again, the page is pulled once more and the post taken. */
    await wait(TUNING.pullMaxMs + TUNING.settleMs + 200);
    expect(view()).not.toBeNull();
    Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, value: 0 });
  });

  test('two held posts on a page share one set of listeners', async () => {
    /* Counted against the same page with one held post: the rest of the page (the thread's opening post is Spritey's debut, whose band listens for its own scroll) listens as it does there. */
    const scrollsOf = async (held: 1 | 2): Promise<number> => {
      const w = world();
      if (held === 2) w.fake.seed.card(w.gloomba, w.fake.seed.post(w.thread, w.spritey, 'A second post, held too.'), 'stick-around', { config: { sentence: SENTENCE } });
      const add = vi.spyOn(window, 'addEventListener');
      const { unmount } = await openThread(w);
      expect(document.querySelectorAll('.kb-hold')).toHaveLength(held);
      const count = add.mock.calls.filter(([type]) => type === 'scroll').length;
      add.mockRestore();
      unmount();
      document.body.innerHTML = '';
      vi.useRealTimers();
      return count;
    };
    const one = await scrollsOf(1);
    expect(one).toBeGreaterThanOrEqual(1);
    expect(await scrollsOf(2)).toBe(one);
  });
});

/* ---------------------------------------------------------------------- the view's input ---- */
describe('what the view counts', () => {
  /** The bar's level after a wheel event in each of twelve frames at the end of the post, with the view otherwise left alone. */
  async function afterOneWheel(init: { deltaY: number; deltaMode?: number }) {
    const { unmount } = await openView();
    atEnd('bottom');
    await frames(12, () => { fireEvent.wheel(scroller(), init); });
    const now = level();
    unmount();
    document.body.innerHTML = '';
    return now;
  }

  test('a wheel in lines or pages counts by the distance it would scroll', async () => {
    /* Three lines are 48 px a frame; a tenth of the view's 500 px is 50. Both are under what a frame can fill, so they are told apart from the raw numbers. */
    const lines = await afterOneWheel({ deltaY: 48 });
    expect(lines).toBeGreaterThan(10);
    expect(await afterOneWheel({ deltaY: 3, deltaMode: 1 })).toBe(lines);
    const pages = await afterOneWheel({ deltaY: 50 });
    expect(await afterOneWheel({ deltaY: 0.1, deltaMode: 2 })).toBe(pages);
    expect(await afterOneWheel({ deltaY: 3 }), 'the same number in pixels is a small push').toBe(0);
  });

  test('a key with alt, control or meta is the browser\'s, not a scroll of the post', async () => {
    await openView();
    const el = scroller();
    for (const mod of [{ altKey: true }, { ctrlKey: true }, { metaKey: true }]) {
      const untouched = fireEvent.keyDown(el, { key: 'PageDown', ...mod });
      expect(untouched, JSON.stringify(mod)).toBe(true);
      expect(el.scrollTop).toBe(0);
    }
    expect(fireEvent.keyDown(el, { key: 'PageDown' })).toBe(false);
    expect(el.scrollTop).toBeGreaterThan(0);
  });

  test('Space on the button or the checkbox presses it, and on the post scrolls it', async () => {
    await openView();
    const dialog = view()!;
    for (const control of [within(dialog).getByRole('button', { name: 'Break free' }), within(dialog).getByRole('checkbox')]) {
      expect(fireEvent.keyDown(control, { key: ' ' }), control.tagName).toBe(true);
      expect(scroller().scrollTop).toBe(0);
    }
    expect(fireEvent.keyDown(scroller(), { key: ' ' })).toBe(false);
    expect(scroller().scrollTop).toBeGreaterThan(0);
  });

  test('the bar is announced in steps of ten, while the bar itself fills smoothly', async () => {
    await openView();
    atEnd('bottom');
    const heard = new Set<string>();
    const widths = new Set<string>();
    for (let i = 0; i < 40; i++) {
      fireEvent.wheel(scroller(), { deltaY: 40 });
      await frames(1);
      if (view() === null) break;
      heard.add(bar().getAttribute('aria-valuenow')!);
      widths.add(view()!.querySelector<HTMLElement>('.kb-hold-fill')!.style.width);
    }
    expect(heard.size).toBeGreaterThan(1);
    for (const now of heard) expect(Number(now) % 10, `aria-valuenow ${now}`).toBe(0);
    expect(widths.size, 'the fill moves in more steps than the announcement').toBeGreaterThan(heard.size);
  });
});

describe('the view\'s words and its place in the thread', () => {
  test('the tag names the card\'s caster and carries their message', async () => {
    await openView();
    await wait(50);
    expect(view()!.querySelector('.kb-hold-tag')).toHaveTextContent('Gloomba: “required reading”');
  });

  test('the thread keeps a space as tall as the post while the post is lifted into the view', async () => {
    await openView();
    const away = document.querySelector<HTMLElement>('.kb-hold-away')!;
    expect(away).not.toBeNull();
    expect(away.style.height).toBe(`${geometry.post.bottom - geometry.post.top}px`);
  });
});

describe('Esc after the release', () => {
  test('an Esc right after breaking free is swallowed, not the board\'s Menu; one a moment later is the board\'s', async () => {
    await openView();
    atEnd('bottom');
    /* Push until the bar fills and the view goes, and stop at that frame: the reader's next Esc is the one after. */
    for (let i = 0; i < 60 * 6 && view() !== null; i++) await frames(1, pushing(scroller(), 40));
    expect(view()).toBeNull();
    const board = vi.fn();
    document.addEventListener('keydown', board);
    try {
      fireEvent.keyDown(document.body, { key: 'Escape' });
      expect(board, 'the reader is still mashing').not.toHaveBeenCalled();
      await wait(ESC_QUIET_MS + 50);
      fireEvent.keyDown(document.body, { key: 'Escape' });
      expect(board).toHaveBeenCalledTimes(1);
    } finally {
      document.removeEventListener('keydown', board);
    }
  });
});

/* ---------------------------------------------------------------- a stack of plays ---- */
describe('an effect given more than one play', () => {
  let directs = 0;
  const act1 = (): Act => ({ id: `direct-${directs}`, character: null, kind: 'post', thread: 't', targetActId: null, seq: 2, createdAt: '2026-10-30T12:00:00Z', payload: {}, currentPayload: {}, editedAt: null, shownEditedAt: null }) as Act;
  const playOf = (id: string, sentence: string): CardPlay => ({ id, card: 'stick-around', layer: 1, caster: null, message: '', config: { sentence }, playedAt: '2026-10-30T12:00:00Z', post: `direct-${directs}` });

  function Host({ plays, expose }: { plays: CardPlay[]; expose: (set: (ids: string[]) => void) => void }) {
    const [released, setReleased] = useState<ReadonlySet<string>>(new Set());
    expose((ids) => setReleased(new Set(ids)));
    return (
      <HoldStage.Provider value={{ mode: 'view', level: 0 }}>
        <StickAroundEffect
          covered={false} settling={() => {}}
          post={act1()} plays={plays} states={{}} released={released} written={new Map()} tally={null} reader={{ author: false, caster: false }} place="thread" reach="post" still={false} moment={null} save={vi.fn()} show={() => {}} obscure={() => {}} followed={() => {}} ink={NO_INK} holdScreen={() => {}} holdLandings={() => {}} marks={null} nameOf={() => 'A character'}
          release={async (id) => { setReleased((r) => new Set([...r, id])); return { ok: true, value: { play: id, releasedAt: 'now' } } as never; }}
          give={async () => ({ ok: false, error: 'no' })} moreGifts={async () => {}} wallet={null}
        >
          <p>the post</p>
        </StickAroundEffect>
      </HoldStage.Provider>
    );
  }

  test('the next play\'s checkbox is unchecked and asks its own sentence, and a later play opens no view by itself', async () => {
    directs++;
    let set: (ids: string[]) => void = () => undefined;
    renderIn(buildWorld(), <Host plays={[playOf('p1', 'First sentence.'), playOf('p2', 'Second sentence.')]} expose={(s) => { set = s; }} />);
    vi.useFakeTimers();
    const box = () => within(view()!).getByRole('checkbox');
    expect(view()).toHaveTextContent('First sentence.');
    fireEvent.click(box());
    await wait(50);
    expect(view()).toHaveTextContent('Second sentence.');
    expect(box()).not.toBeChecked();
    /* Both released: the view is gone with the post held no more. */
    fireEvent.click(box());
    await wait(50);
    expect(view()).toBeNull();
    /* A play that arrives later is not shown in a view that was open for the one before. */
    act(() => { set([]); });
    expect(view()).toBeNull();
  });
});

/* ---------------------------------------------------------------------- under a curtain ---- */
describe('a held post under a curtain', () => {
  let flip: (covered: boolean) => void = () => undefined;
  function Covered({ covered }: { covered: boolean }) {
    const [shut, setShut] = useState(covered);
    flip = setShut;
    return (
      <StickAroundEffect
        covered={shut} settling={() => {}}
        post={{ id: 'curtained', character: null, kind: 'post', thread: 't', targetActId: null, seq: 2, createdAt: '2026-10-30T12:00:00Z', payload: {}, currentPayload: {}, editedAt: null, shownEditedAt: null } as Act}
        plays={[{ id: 'c1', card: 'stick-around', layer: 1, caster: null, message: '', config: { sentence: SENTENCE }, playedAt: '2026-10-30T12:00:00Z', post: 'curtained' }]}
        states={{}} released={new Set()} written={new Map()} tally={null} reader={{ author: false, caster: false }} place="thread" reach="post" still={false} moment={null} save={vi.fn()} show={() => {}} obscure={() => {}} followed={() => {}} ink={NO_INK} holdScreen={() => {}} holdLandings={() => {}} marks={null}
        release={async () => ({ ok: false, error: 'no' }) as never}
        nameOf={() => 'Spritey'}
        give={async () => ({ ok: false, error: 'no' })} moreGifts={async () => {}} wallet={null}
      >
        <p>the post</p>
      </StickAroundEffect>
    );
  }

  test('a covered post on screen is not taken over, however long the page is still; uncovered, it is, once the page settles as if it had just scrolled in', async () => {
    vi.useFakeTimers();
    renderIn(buildWorld(), <Covered covered />);
    await scrollWindow();
    await wait(TUNING.settleMs * 3);
    expect(view(), 'covered: nothing is taken over').toBeNull();
    act(() => { flip(false); });
    await wait(TUNING.settleMs + 20);
    expect(view()).not.toBeNull();
  });

  test('a reader already held when a curtain shuts over the post is let go of, as a post out of view; opened, it is taken over again as if it had just scrolled in', async () => {
    vi.useFakeTimers();
    renderIn(buildWorld(), <Covered covered={false} />);
    await scrollWindow();
    await wait(TUNING.settleMs + 20);
    expect(view(), 'held first').not.toBeNull();
    act(() => { flip(true); });
    await wait(50);
    expect(view(), 'the curtain shuts: the view is let go').toBeNull();
    await wait(TUNING.settleMs * 3);
    expect(view(), 'and nothing takes the reader over while it stays shut').toBeNull();
    act(() => { flip(false); });
    await wait(TUNING.settleMs + 20);
    expect(view(), 'opened, the hold is taken again').not.toBeNull();
  });

  test('a curtain shut before the page settles stops the take-over that was coming', async () => {
    vi.useFakeTimers();
    renderIn(buildWorld(), <Covered covered={false} />);
    await scrollWindow();
    act(() => { flip(true); });
    await wait(TUNING.settleMs * 3);
    expect(view()).toBeNull();
  });
});

/* ------------------------------------------------- the takeover: marks, the Lens, nothing remounts ---- */
/*
 * Whoops! is played on the held post after Stick Around, with a small effect of its own in Whoops!'s place: one that keeps a
 * count in state (a reader's unsaved strokes), counts its mounts, and says a "Hold to scrub" control in its view. Whoops!'s own
 * canvas and observers across the same move are e2e/hold.spec.ts's, in a real browser.
 */
const probes = { mounts: 0, unmounts: 0, started: 0, stopped: 0 };
function Probe({ show, children }: EffectProps) {
  const [strokes, setStrokes] = useState(0);
  useEffect(() => { probes.mounts++; return () => { probes.unmounts++; }; }, []);
  useEffect(() => {
    show({
      progress: strokes / 10, state: `${strokes} strokes`, yours: false, notes: {},
      controls: [{ kind: 'hold', label: 'Hold to scrub', start: () => { probes.started++; }, stop: () => { probes.stopped++; } }],
    });
  }, [show, strokes]);
  return (
    <div data-testid="probe">
      <button type="button" onClick={() => setStrokes((n) => n + 1)}>Scrub</button>
      <output>{strokes}</output>
      {children}
    </div>
  );
}
const withProbe: readonly CardUi[] = instanceUi.cards.map((c) => (c.key === 'whoops' ? { ...c, Effect: Probe } : c));
/** An inner card that draws a piece in a band of the content area (engine/ui/cards/effect-bands.ts), as Whoops!'s ink and THIS's note do. */
function BandProbe({ children, plays }: EffectProps) {
  const host = useRef<HTMLDivElement>(null);
  const slot = useBand(host, 'surface', { play: plays[0]!.id, at: plays[0]!.playedAt });
  return <div ref={host} data-testid="band-host">{children}{slot ? createPortal(<i data-testid="band-piece" />, slot) : null}</div>;
}
const withBandProbe: readonly CardUi[] = instanceUi.cards.map((c) => (c.key === 'whoops' ? { ...c, Effect: BandProbe } : c));
const stuck = (): CardUi | undefined => withProbe.find((c) => c.key === 'stick-around');
function probed(who: 'reader' | 'author' | 'caster' = 'reader') {
  const w = world(who);
  w.fake.seed.card(w.gloomba, w.held, 'whoops', { message: 'oops', config: {} });
  probes.mounts = probes.unmounts = probes.started = probes.stopped = 0;
  return w;
}
const markIn = (root: HTMLElement, name: RegExp) => within(root).getByRole('button', { name });
const lensDialog = () => screen.getByRole('dialog', { name: 'Cards on this post' });

describe('the takeover', () => {
  test('Stick Around, played first, is the outermost element, and the card played after it is inside the lifted view', async () => {
    expect(stuck()?.takeover).toBe(true);
    await openThread(probed(), withProbe);
    const hold = document.querySelector<HTMLElement>('.kb-hold')!;
    expect(hold).toContainElement(screen.getByTestId('probe'));
    await settleOn({ top: 200, bottom: 520 });
    expect(view()).toContainElement(screen.getByTestId('probe'));
    expect(document.querySelector('.kb-hold')).not.toContainElement(screen.getByTestId('probe'));
    expect(view()).toContainElement(screen.getByText(/Please read it this time/u));
  });

  test("an inner effect's band piece goes up with the words into the view, and home with them on release (#1910)", async () => {
    await openThread(probed(), withBandProbe);
    const area = () => document.querySelector('article#post-2 [data-kb-content-area]')!;
    expect(area()).toContainElement(screen.getByTestId('band-piece'));
    await settleOn({ top: 200, bottom: 520 });
    expect(view()).toContainElement(screen.getByTestId('band-piece'));
    expect(screen.getByTestId('band-host')).toContainElement(screen.getByTestId('band-piece'));
    expect(screen.getAllByTestId('band-piece')).toHaveLength(1);
    expect(area().querySelector('[data-kb-band]'), 'nothing is left behind in the thread\'s area').toBeNull();
    atEnd('bottom');
    for (let i = 0; i < 60 * 6 && view() !== null; i++) await frames(1, pushing(scroller(), 40));
    expect(view()).toBeNull();
    expect(area()).toContainElement(screen.getByTestId('band-piece'));
    expect(screen.getByTestId('band-host').querySelector('[data-kb-band]'), 'nothing is left in the host').toBeNull();
  });

  test('an inner effect is mounted once across a lift and a release, and keeps its state and its very elements', async () => {
    await openThread(probed(), withProbe);
    expect(probes.mounts).toBe(1);
    const before = screen.getByTestId('probe');
    fireEvent.click(within(before).getByRole('button', { name: 'Scrub' }));
    fireEvent.click(within(before).getByRole('button', { name: 'Scrub' }));
    await settleOn({ top: 200, bottom: 520 });
    expect(view()).not.toBeNull();
    expect(screen.getByTestId('probe')).toBe(before);
    expect(before.querySelector('output')).toHaveTextContent('2');
    fireEvent.click(within(before).getByRole('button', { name: 'Scrub' }));
    atEnd('bottom');
    for (let i = 0; i < 60 * 6 && view() !== null; i++) await frames(1, pushing(scroller(), 40));
    expect(view()).toBeNull();
    expect(screen.getByTestId('probe')).toBe(before);
    expect(document.querySelector('article#post-2')).toContainElement(before);
    expect(document.querySelector('.kb-hold-away')).toBeNull();
    expect(before.querySelector('output')).toHaveTextContent('3');
    expect([probes.mounts, probes.unmounts]).toEqual([1, 0]);
  });

  test('the lifted post shows the marks, and a mark there opens the Lens inside the hold\'s dialog', async () => {
    await openView(probed(), withProbe);
    const mark = markIn(view()!, /^Whoops!, 1 play/u);
    fireEvent.click(mark);
    expect(view()!.closest('.kb-glass-overlay')).toContainElement(lensDialog());
    expect(lensDialog()).toHaveTextContent('0 strokes');
    expect(view()).toContainElement(markIn(view()!, /^stick-around, 1 play/u));
    /* The thread's own strip is under the inert page; the Lens is not. */
    expect(lensDialog().closest('[inert]')).toBeNull();
  });

  test('Hold to scrub works from that Lens, and nothing in the Lens pushes the post or fills the bar', async () => {
    await openView(probed(), withProbe);
    fireEvent.click(markIn(view()!, /^Whoops!, 1 play/u));
    const scrub = within(lensDialog()).getByRole('button', { name: 'Hold to scrub' });
    fireEvent.pointerDown(scrub);
    expect(probes.started).toBe(1);
    fireEvent.pointerUp(scrub);
    expect(probes.stopped).toBe(1);
    atEnd('bottom');
    await frames(10, () => {
      fireEvent.wheel(scrub, { deltaY: 400 });
      fireEvent.keyDown(scrub, { key: 'ArrowDown' });
    });
    expect(level()).toBe(0);
  });

  test('Esc in the Lens closes the Lens and not the hold, and counts no press; a second Esc is a press of Break free', async () => {
    await openView(probed(), withProbe);
    fireEvent.click(markIn(view()!, /^Whoops!, 1 play/u));
    expect(lensDialog()).toBeInTheDocument();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    await wait(60);
    expect(screen.queryByRole('dialog', { name: 'Cards on this post' })).toBeNull();
    expect(view()).not.toBeNull();
    expect(level()).toBe(0);
    expect(screen.queryByText(/Esc breaks free/u)).toBeNull();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    await wait(40);
    expect(level()).toBeGreaterThan(0);
    expect(view()).not.toBeNull();
  });
});

/*
 * A moment carried into the view (docs/plans/2026-12-19-moment-plate-plan.md, Task 4; the moment-plate flag is lit in tests): the view's post box gives the moment's plate its slot and wears the edge's mark,
 * as a post in its thread does (and the plate keeps no scroll of the page: the slot's `keep` is false, `moment.test.tsx`). Back to now takes both off.
 */
describe('a moment carried into the view', () => {
  async function landed() {
    await openView(probed(), withProbe);
    fireEvent.click(markIn(view()!, /^Whoops!, 1 play/u));
    fireEvent.click(within(lensDialog()).getByRole('button', { name: 'As it landed' }));
    await wait(60);
    return within(view()!).getByRole('article', { name: /^Held post/u });
  }

  test('draws the plate first in the view\'s post box, marks that box data-kb-moment with an edge around it, and takes them off on Back to now', async () => {
    const post = await landed();
    const plate = within(post).getByRole('group', { name: /^As it landed/u });
    expect(plate).toHaveClass('kb-moment-plate');
    expect(post.firstElementChild, 'the slot is first in the box').toHaveClass('kb-moment-plate-slot');
    expect(post.firstElementChild).toContainElement(plate);
    expect(post).toHaveAttribute('data-kb-moment', 'moment');
    expect(post.querySelectorAll(':scope > .kb-moment-edge')).toHaveLength(1);
    expect(document.querySelector('article#post-2')).not.toHaveAttribute('data-kb-moment');
    expect(document.querySelector('article#post-2 .kb-moment-plate'), 'the thread\'s post has no plate of its own while the words are in the view').toBeNull();
    fireEvent.click(within(plate).getByRole('button', { name: 'Back to now' }));
    await wait(60);
    expect(post).not.toHaveAttribute('data-kb-moment');
    expect(post.querySelector('.kb-moment-plate')).toBeNull();
  });
});

/*
 * The post's words are drawn by a portal into an element that is moved into the view, so a synthetic event from inside them follows
 * the fiber tree (the thread's) and never reaches the view; the view listens natively, where the DOM move is followed.
 */
describe('input over the post\'s words in the view', () => {
  test('a wheel, a drag and PageDown on the words count as they do on the scroller: pushed past the post\'s end they fill the bar', async () => {
    await openView(probed(), withProbe);
    const words = () => within(view()!).getByTestId('probe').querySelector('output')!;
    for (const [name, each] of [
      ['wheel', () => { fireEvent.wheel(words(), { deltaY: 60 }); }],
      ['PageDown', () => { fireEvent.keyDown(words(), { key: 'PageDown' }); }],
      ['touch', (() => { let y = 400; return () => { if (y === 400) fireEvent.touchStart(words(), { touches: [{ clientY: y }] }); y -= 40; fireEvent.touchMove(words(), { touches: [{ clientY: y }] }); }; })()],
    ] as const) {
      await wait(1500);
      expect(level(), `${name}: drained`).toBe(0);
      atEnd('bottom');
      await frames(6, each);
      expect(level(), name).toBeGreaterThan(0);
    }
  });
});

describe('a Lens hosted in the hold', () => {
  test('draws no Spin thread (its form would open behind the inert page) and says when spinning is possible', async () => {
    await openView(probed(), withProbe);
    fireEvent.click(markIn(view()!, /^Whoops!, 1 play/u));
    expect(within(lensDialog()).queryByRole('button', { name: 'Spin thread' })).toBeNull();
    expect(lensDialog()).toHaveTextContent('Spin a thread from this play once you are free of the hold.');
  });

  test('stands outside the dialog\'s clipped box, inside the overlay that is the top layer, and is reached by Tab without the view pulling focus away', async () => {
    await openView(probed(), withProbe);
    fireEvent.click(markIn(view()!, /^Whoops!, 1 play/u));
    const lens = lensDialog();
    expect(view()!.contains(lens)).toBe(false);
    expect(lens.closest('.kb-glass-overlay')).toBe(view()!.closest('.kb-glass-overlay'));
    expect(lens.closest('[inert]')).toBeNull();
    const tab = within(lens).getByRole('tab', { selected: true });
    tab.focus();
    expect(tab).toHaveFocus();
  });
});

describe('Tab around a Lens hosted in the hold', () => {
  test('Tab past its last stop lands inside the hold, and Shift+Tab before its first stop lands on the hold\'s mark', async () => {
    await openView(probed(), withProbe);
    const mark = markIn(view()!, /^Whoops!, 1 play/u);
    fireEvent.click(mark);
    const lens = lensDialog();
    const stops = [...lens.querySelectorAll<HTMLElement>('button, [tabindex="0"], a[href]')].filter((el) => el.tabIndex >= 0);
    expect(stops.length).toBeGreaterThan(1);
    const key = (el: Element, shiftKey: boolean) => fireEvent.keyDown(el, { key: 'Tab', shiftKey });
    stops[stops.length - 1]!.focus();
    const forward = key(stops[stops.length - 1]!, false);
    expect(forward, 'the Lens answers Tab at its last stop').toBe(false);
    expect(view()!.contains(document.activeElement), 'inside the hold').toBe(true);
    expect(document.activeElement).not.toBe(document.body);
    expect(lens.contains(document.activeElement)).toBe(false);
    stops[0]!.focus();
    const back = key(stops[0]!, true);
    expect(back).toBe(false);
    expect(document.activeElement).toBe(mark);
  });
});

describe('Stick Around\'s State in the Lens', () => {
  const stateOfHold = async () => {
    const thread = within(document.querySelector<HTMLElement>('article#post-2')!);
    fireEvent.click(thread.getByRole('button', { name: /^stick-around, 1 play/u }));
    return lensDialog();
  };

  test('a reader it can hold is told how it holds and how it ends, with no controls and no edge', async () => {
    await openThread(world(), instanceUi.cards);
    const dialog = await stateOfHold();
    expect(dialog).toHaveTextContent('Holding you on this post');
    expect(dialog).not.toHaveTextContent('until you check');
    expect(dialog).toHaveTextContent('Ends when you check the caster\'s sentence, scroll past either end of the post, or press Break free.');
    const said = { progress: null, state: dialog.querySelector('.kb-lens-line')!.textContent!, ends: dialog.querySelector('.kb-lens-ends')?.textContent ?? undefined, yours: false, controls: [], notes: {} };
    expect(viewProblems(said, { holds: true, covers: true }), 'a view that holds the reader and covers the post says how it ends').toEqual([]);
    expect(within(dialog).queryByRole('button', { name: /scrub|wash/iu })).toBeNull();
    expect(document.querySelector('.kb-mark[data-kb-card="stick-around"]')).not.toHaveAttribute('data-kb-edge');
  });

  test('after breaking free, the visit says so', async () => {
    const { w } = await openView();
    atEnd('bottom');
    for (let i = 0; i < 60 * 6 && view() !== null; i++) await frames(1, pushing(scroller(), 40));
    expect(view()).toBeNull();
    expect(await stateOfHold()).toHaveTextContent('Broke free this visit');
  });

  test('once released it will not hold again', async () => {
    const { w } = await openView();
    fireEvent.click(within(view()!).getByRole('checkbox'));
    await wait(50);
    expect(view()).toBeNull();
    expect(await stateOfHold()).toHaveTextContent('Done holding you');
  });

  test('the post\'s author and the card\'s caster are told it never holds them', async () => {
    const author = world('author');
    const first = await openThread(author, instanceUi.cards);
    expect(await stateOfHold()).toHaveTextContent('Not holding you · you wrote it');
    first.unmount();
    const caster = world('caster');
    await openThread(caster, instanceUi.cards);
    expect(await stateOfHold()).toHaveTextContent('Not holding you · you played it');
  });
});
