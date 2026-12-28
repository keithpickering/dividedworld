/**
 * The cue on a mark (docs/plans/2026-12-11-effect-cues-design.md, sections 5 to 7; the plan's Task 5): a mark of a card that gives a cue, on a post's date row,
 * registers with the page; once its post's content area has been in view for the delay, the cue is drawn after the mark, which it describes; ✕ closes it for
 * the account, an effect's `followed()` ends it and counts, the Lens opened from the mark keeps it off the page; and the page watches only what it may still show.
 * The cards are the engine's own test cards, never an instance's.
 */
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { landsOn, ok, type CardRules } from '../../rules/cards.ts';
import type { Id } from '../data/api.ts';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { TipsProvider } from '../tips/Tips.tsx';
import { LoadedThread } from '../loaded.tsx';
import { CUE_DELAY_MS } from './cues.ts';
import { stubViewport, type Viewport } from './cue-view-fake.ts';
import type { CardUi, EffectProps } from './types.ts';

/* The landing's host has its own tests (cards/Landing.test.tsx). Here none joins, so a play that arrives is drawn at once, as the store of landings says of a post with no host (landings.ts): this file holds what it is about, and its stub of the page's observer never says a post is framed. */
vi.mock('./Landing.tsx', () => ({ Landing: () => null }));

const KEYS = ['k1', 'k2', 'k3', 'folder'] as const;
const sparkle: CardRules = {
  playPrice: () => 0, validateConfig: (c: unknown) => ok(c), key: 'sparkle', name: 'Sparkle', alignment: 'pepperoni', rarity: 'uncommon', reaches: ['character'], lasts: { unit: 'day', count: 1 },
  canApply: (t, e, _config, now) => landsOn({ key: 'sparkle', reaches: ['character'] }, t, e, now),
};
const instance = { ...testInstance, cards: [...KEYS.map((key, i) => ({ ...testInstance.cards[0]!, key, name: `Card ${i + 1}` })), sparkle] };
const art = { color: 'red', ink: 'white', canvas: '', mark: '/mark.svg', credit: 'Test' };
const cardUi = (key: string, extra: Partial<CardUi> = {}): CardUi => ({ key, lasts: () => 'Until it ends', effect: () => 'Does a thing.', summary: 'Does a thing.', art, ...extra });
const WORDS = { k1: 'Do the first thing!', k2: 'Do the second thing!', k3: 'Do the third thing!', sparkle: 'Shine on!' } as const;
/** An effect that follows its card's cue when a button in its words is pressed. */
const Follows = (props: EffectProps) => <>{props.children}<button type="button" data-testid={`follow-${props.post.id}`} onClick={() => props.followed()}>follow</button></>;
const cued = [
  cardUi('k1', { cue: { words: WORDS.k1, gesture: 'tap' }, Effect: Follows }),
  cardUi('k2', { cue: { words: WORDS.k2, gesture: 'scrub' } }),
  cardUi('k3'),
  cardUi('folder', { foldsRow: true, cue: { words: 'Unfold the post!', gesture: 'tap' } }),
  cardUi('sparkle', { cue: { words: WORDS.sparkle, gesture: 'tap' } }),
];

let view: Viewport;
beforeEach(() => { Element.prototype.scrollIntoView = vi.fn(); localStorage.clear(); view = stubViewport(); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

function world(signedIn = true) {
  const fake = buildWorld(undefined, instance);
  const me = fake.seed.account('me');
  const other = fake.seed.account('other');
  const spritey = fake.seed.character(other, 'Spritey', 'face');
  const { thread } = fake.seed.thread('general', spritey, 'A thread', 'post 1');
  const second = fake.seed.post(thread, spritey, 'post 2');
  const third = fake.seed.post(thread, spritey, 'post 3');
  const fourth = fake.seed.post(thread, spritey, 'post 4');
  if (signedIn) fake.signInAs(me);
  const play = (kind: string, on: Id) => { fake.clock.advance(60_000); return fake.seed.card(spritey, on, kind, { message: '' }); };
  return { fake, me, spritey, thread, second, third, fourth, play };
}
const open = (w: ReturnType<typeof world>, ui: readonly CardUi[] = cued) => renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}`, instance, cards: ui });
const markOf = (n: number, name: RegExp) => screen.findByRole('article', { name: new RegExp(`^Post ${n} `, 'u') }).then((a) => within(a).getByRole('button', { name }));
const area = (seq: number) => document.getElementById(`post-${seq}`)!.querySelector('[data-kb-content-area]')!;
const cueOf = (words: string) => screen.queryByText(words);
/** Wait for the cue: the delay is real time here. */
const showing = (words: string) => screen.findByText(words, {}, { timeout: CUE_DELAY_MS * 3 });
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 25)); });

describe('a cued mark', () => {
  test('registers its post\'s content area with the page, and the cue shows only after the delay in view, after the mark, which it describes', async () => {
    const w = world();
    w.play('k1', w.second);
    open(w);
    const mark = await markOf(2, /^Card 1, 1 play/u);
    await waitFor(() => expect(view.watched()).toEqual([area(2)]));
    await settle();
    expect(cueOf(WORDS.k1), 'nothing before the post is in view').toBeNull();
    view.show();
    expect(cueOf(WORDS.k1), 'nothing at the moment it comes into view').toBeNull();
    const words = await showing(WORDS.k1);
    expect(mark).toHaveAttribute('aria-describedby', words.id);
    expect(mark).toHaveAccessibleName(expect.not.stringContaining(WORDS.k1));
    expect(mark).toHaveAttribute('data-kb-cued', '');
    const root = words.closest('[data-kb-cue]')!;
    expect(mark.nextElementSibling, 'the cue (in its slot, which has no box) is the next stop after its mark').toBe(root.parentElement);
    expect(root.parentElement).toHaveAttribute('data-kb-cue-slot');
    expect(root.closest('header.kb-act-meta')).not.toBeNull();
    expect(root.closest('[role="note"], [role="status"], [role="alert"], [aria-live]')).toBeNull();
    expect(within(root as HTMLElement).getByRole('button', { name: 'Close tip' })).toBeInTheDocument();
  });

  test('a post that leaves view takes the cue with it, quietly, and it comes back after the delay', async () => {
    const w = world();
    w.play('k1', w.second);
    const closed = vi.spyOn(w.fake, 'closeCue');
    open(w);
    const mark = await markOf(2, /^Card 1, 1 play/u);
    await waitFor(() => expect(view.watched()).toHaveLength(1));
    view.show();
    await showing(WORDS.k1);
    view.hide();
    await waitFor(() => expect(cueOf(WORDS.k1)).toBeNull());
    expect(mark).not.toHaveAttribute('aria-describedby');
    expect(mark).not.toHaveAttribute('data-kb-cued');
    view.show();
    await showing(WORDS.k1);
    expect(closed).not.toHaveBeenCalled();
  });

  test('a card with no cue draws none and watches nothing', async () => {
    const w = world();
    w.play('k3', w.second);
    open(w);
    await markOf(2, /^Card 3, 1 play/u);
    await settle();
    expect(view.watched()).toEqual([]);
  });

  test('a visitor draws no cue and watches nothing', async () => {
    const v = world(false);
    v.play('k1', v.second);
    open(v);
   
    await screen.findByRole('article', { name: /^Post 2 /u });
    await settle();
    expect(view.watched()).toEqual([]);
  });

  test('with the tips off the cue shows nothing', async () => {
    const w = world();
    w.play('k1', w.second);
    await w.fake.skipTips();
    renderIn(w.fake, <TipsProvider><LoadedThread thread={w.thread} /></TipsProvider>, { path: `/t/${w.thread}`, instance, cards: cued });
    await markOf(2, /^Card 1, 1 play/u);
    view.show();
    await new Promise((r) => setTimeout(r, CUE_DELAY_MS + 300));
    expect(cueOf(WORDS.k1)).toBeNull();
  });

  test('the page has one observer however many posts are cued, and watches only the posts of due cards', async () => {
    const w = world();
    w.play('k1', w.second); w.play('k1', w.third); w.play('k2', w.fourth); w.play('k3', w.fourth);
    open(w);
    await markOf(4, /^Card 2, 1 play/u);
    await waitFor(() => expect(view.watched()).toHaveLength(3));
    expect(view.watched()).toEqual(expect.arrayContaining([area(2), area(3), area(4)]));
    expect(view.observers().made).toBe(1);
  });

  test('nothing is watched once the account has followed two cards', async () => {
    const w = world();
    await w.fake.followCue('k2');
    await w.fake.followCue('k3');
    w.play('k1', w.second);
    open(w);
    await markOf(2, /^Card 1, 1 play/u);
    await settle();
    expect(view.watched()).toEqual([]);
    expect(view.observers().made).toBe(0);
  });

  test('a card the account closed or followed already is not watched, the rest are', async () => {
    const w = world();
    await w.fake.closeCue('k1');
    w.play('k1', w.second); w.play('k2', w.third);
    open(w);
    await markOf(3, /^Card 2, 1 play/u);
    await waitFor(() => expect(view.watched()).toEqual([area(3)]));
  });
});

describe('where the strip hangs', () => {
  test('a character\'s postbit strip draws and registers none', async () => {
    const w = world();
    w.fake.seed.reach(w.spritey, 'character', w.spritey, 'sparkle', { post: w.second, ends: Date.now() + 86_400_000 });
    open(w);
    const bit = (await screen.findByRole('article', { name: /^Post 3 /u })).querySelector('.kb-postbit') as HTMLElement;
    expect(await within(bit).findByRole('button', { name: /^Sparkle, 1 play\b/u })).toBeInTheDocument();
    await settle();
    expect(view.watched()).toEqual([]);
  });
});

describe('closing and following', () => {
  test('✕ calls closeCue once, hides the cue, returns focus to the mark, and the next card\'s cue comes in turn', async () => {
    const w = world();
    w.play('k1', w.second); w.play('k2', w.third);
    const close = vi.spyOn(w.fake, 'closeCue');
    open(w);
    const mark = await markOf(2, /^Card 1, 1 play/u);
    await waitFor(() => expect(view.watched()).toHaveLength(2));
    view.show();
    await showing(WORDS.k1);
    await userEvent.click(screen.getByRole('button', { name: 'Close tip' }));
    expect(close).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledWith('k1');
    expect(cueOf(WORDS.k1)).toBeNull();
    expect(mark).toHaveFocus();
    expect(mark).not.toHaveAttribute('aria-describedby');
    await showing(WORDS.k2);
    expect(close).toHaveBeenCalledTimes(1);
    await waitFor(async () => expect((await w.fake.preferences()).cuesClosed).toEqual(['k1']));
  });

  test('✕ by the keyboard on a cue whose mark is inert (under a shut cover) sends focus to the cover\'s own control, else to the post\'s row, never to the page', async () => {
    const w = world();
    w.play('k1', w.second); w.play('k2', w.third);
    open(w);
    const mark = await markOf(2, /^Card 1, 1 play/u);
    const markThree = await markOf(3, /^Card 2, 1 play/u);
    await waitFor(() => expect(view.watched()).toHaveLength(2));
    /* The inert mark takes no focus: jsdom does not know `inert`, so the mark says so itself. */
    mark.focus = () => {};
    markThree.focus = () => {};
    const grid = mark.closest<HTMLElement>('[data-kb-post-row]')!;
    view.show();
    await showing(WORDS.k1);
    const close = screen.getByRole('button', { name: 'Close tip' });
    close.focus();
    await userEvent.keyboard('{Enter}');
    expect(cueOf(WORDS.k1)).toBeNull();
    expect(grid).toHaveFocus();
    expect(grid).toHaveAttribute('tabindex', '-1');
    /* The next cue's mark is under a cover that has a control of its own. */
    const cover = document.createElement('div');
    cover.className = 'kb-row-cover';
    const control = document.createElement('button');
    cover.append(control);
    markThree.closest('[data-kb-post-row]')!.append(cover);
    await showing(WORDS.k2);
    screen.getByRole('button', { name: 'Close tip' }).focus();
    await userEvent.keyboard('{Enter}');
    expect(control).toHaveFocus();
  });

  test('✕ on a cue whose mark is inert tries the cover\'s controls in turn, skipping disabled, hidden and aria-hidden ones and ones that take no focus, then the row; the row\'s tabindex does not stay', async () => {
    const w = world();
    w.play('k1', w.second);
    open(w);
    const mark = await markOf(2, /^Card 1, 1 play/u);
    await waitFor(() => expect(view.watched()).toHaveLength(1));
    mark.focus = () => {};
    const grid = mark.closest<HTMLElement>('[data-kb-post-row]')!;
    const cover = document.createElement('div');
    cover.className = 'kb-row-cover';
    const control = (init: (b: HTMLButtonElement) => void) => { const b = document.createElement('button'); init(b); cover.append(b); return b; };
    const disabled = control((b) => { b.disabled = true; });
    const hidden = control((b) => { b.hidden = true; });
    const ariaHidden = control((b) => { b.setAttribute('aria-hidden', 'true'); });
    const stubborn = control((b) => { b.focus = () => {}; });
    const good = control(() => {});
    grid.append(cover);
    view.show();
    await showing(WORDS.k1);
    screen.getByRole('button', { name: 'Close tip' }).focus();
    await userEvent.keyboard('{Enter}');
    expect(good).toHaveFocus();
    for (const skipped of [disabled, hidden, ariaHidden, stubborn]) expect(skipped).not.toHaveFocus();
  });

  test('the row takes focus last, and its tabindex is gone again once focus leaves it (a tabindex it had before comes back)', async () => {
    for (const before of [null, '0']) {
      const w = world();
      w.play('k1', w.second);
      const { unmount } = open(w);
      const mark = await markOf(2, /^Card 1, 1 play/u);
      await waitFor(() => expect(view.watched()).toHaveLength(1));
      mark.focus = () => {};
      const grid = mark.closest<HTMLElement>('[data-kb-post-row]')!;
      if (before !== null) grid.setAttribute('tabindex', before);
      const cover = document.createElement('div');
      cover.className = 'kb-row-cover';
      const stubborn = document.createElement('button');
      stubborn.focus = () => {};
      cover.append(stubborn);
      grid.append(cover);
      view.show();
      await showing(WORDS.k1);
      screen.getByRole('button', { name: 'Close tip' }).focus();
      await userEvent.keyboard('{Enter}');
      expect(grid).toHaveFocus();
      expect(grid).toHaveAttribute('tabindex', before ?? '-1');
      const other = document.createElement('button');
      document.body.append(other);
      other.focus();
      if (before === null) expect(grid).not.toHaveAttribute('tabindex');
      else expect(grid).toHaveAttribute('tabindex', before);
      other.remove();
      unmount();
      localStorage.clear();
    }
  });

  test('a write that fails leaves it hidden for the page, and the account as it was', async () => {
    const w = world();
    w.play('k1', w.second);
    vi.spyOn(w.fake, 'closeCue').mockResolvedValue({ ok: false, error: 'no answer' });
    open(w);
    await markOf(2, /^Card 1, 1 play/u);
    await waitFor(() => expect(view.watched()).toHaveLength(1));
    view.show();
    await showing(WORDS.k1);
    await userEvent.click(screen.getByRole('button', { name: 'Close tip' }));
    await settle();
    expect(cueOf(WORDS.k1)).toBeNull();
    expect((await w.fake.preferences()).cuesClosed).toEqual([]);
  });

  test('the effect\'s followed() calls followCue once, hides the cue, and counts toward the lesson, however often it is called', async () => {
    const w = world();
    w.play('k1', w.second);
    const follow = vi.spyOn(w.fake, 'followCue');
    const close = vi.spyOn(w.fake, 'closeCue');
    open(w);
    await markOf(2, /^Card 1, 1 play/u);
    await waitFor(() => expect(view.watched()).toHaveLength(1));
    view.show();
    await showing(WORDS.k1);
    await userEvent.click(screen.getByTestId(`follow-${w.second}`));
    await userEvent.click(screen.getByTestId(`follow-${w.second}`));
    expect(follow).toHaveBeenCalledTimes(1);
    expect(follow).toHaveBeenCalledWith('k1');
    expect(close).not.toHaveBeenCalled();
    expect(cueOf(WORDS.k1)).toBeNull();
    await waitFor(async () => expect((await w.fake.preferences()).cuesFollowed).toEqual(['k1']));
  });

  test('followed() before the cue was up counts all the same, and the cue does not show', async () => {
    const w = world();
    w.play('k1', w.second);
    const follow = vi.spyOn(w.fake, 'followCue');
    open(w);
    await markOf(2, /^Card 1, 1 play/u);
    await userEvent.click(screen.getByTestId(`follow-${w.second}`));
    expect(follow).toHaveBeenCalledTimes(1);
    view.show();
    await new Promise((r) => setTimeout(r, CUE_DELAY_MS + 300));
    expect(cueOf(WORDS.k1)).toBeNull();
  });

  test('followed() of a card with no cue is a no-op: it does not write the account or count', async () => {
    const w = world();
    w.play('k3', w.second);
    const follow = vi.spyOn(w.fake, 'followCue');
    open(w, [...cued.slice(0, 2), cardUi('k3', { Effect: Follows })]);
    await markOf(2, /^Card 3, 1 play/u);
    await userEvent.click(screen.getByTestId(`follow-${w.second}`));
    expect(follow).not.toHaveBeenCalled();
  });
});

describe('the Lens', () => {
  test('pressing the mark opens it and keeps that card\'s cue off the page, unclosed and uncounted', async () => {
    const w = world();
    w.play('k1', w.second);
    const close = vi.spyOn(w.fake, 'closeCue');
    const follow = vi.spyOn(w.fake, 'followCue');
    open(w);
    const mark = await markOf(2, /^Card 1, 1 play/u);
    await waitFor(() => expect(view.watched()).toHaveLength(1));
    await userEvent.click(mark);
    expect(screen.getByRole('dialog', { name: 'Cards on this post' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    view.show();
    await new Promise((r) => setTimeout(r, CUE_DELAY_MS + 300));
    expect(cueOf(WORDS.k1)).toBeNull();
    expect(close).not.toHaveBeenCalled();
    expect(follow).not.toHaveBeenCalled();
    /* The page stops watching what it will not show. */
    expect(view.watched()).toEqual([]);
  });

  test('while a Lens is open on the post the cue stands aside, and it returns when the Lens closes', async () => {
    const w = world();
    w.play('k1', w.second); w.play('k2', w.second);
    open(w);
    await markOf(2, /^Card 2, 1 play/u);
    await waitFor(() => expect(view.watched()).toHaveLength(1));
    view.show();
    /* The strip's order is billing's, so whichever kind's cue comes first, the Lens is opened from the other. */
    const first = await screen.findByText(/^Do the (first|second) thing!$/u, {}, { timeout: CUE_DELAY_MS * 3 });
    const shown = first.textContent!;
    const other = shown === WORDS.k1 ? /^Card 2, 1 play/u : /^Card 1, 1 play/u;
    /* Opened from the kind whose cue is not the one showing: that kind is hidden, and the post's Lens covers the other's. */
    await userEvent.click(screen.getByRole('button', { name: other }));
    expect(screen.getByRole('dialog', { name: 'Cards on this post' })).toBeInTheDocument();
    expect(cueOf(shown)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    await showing(shown);
  });
});

describe('where else a strip hangs', () => {
  test('a folded post\'s bar is its date row: the mark in it registers, and its cue shows while the post is still folded', async () => {
    const w = world();
    w.play('folder', w.second);
    open(w);
    const mark = await markOf(2, /^Card 4, 1 play/u);
    const bar = document.getElementById('post-2')!.querySelector('.kb-fold-bar')!;
    expect(bar.contains(mark)).toBe(true);
    await waitFor(() => expect(view.watched()).toHaveLength(1));
    view.show();
    expect(await showing('Unfold the post!')).toBeInTheDocument();
    expect(mark).toHaveAttribute('aria-describedby');
    expect(document.getElementById('post-2')!.querySelector('.kb-act-grid')).toHaveAttribute('hidden');
  });

  test('a fold that lands while the post is open moves the same strip into its bar, and the mark then watches the bar, not the words it hides (#2130)', async () => {
    const w = world();
    w.play('k1', w.second);
    open(w);
    const mark = await markOf(2, /^Card 1, 1 play/u);
    await waitFor(() => expect(view.watched()).toEqual([area(2)]));
    await act(async () => { w.fake.clock.advance(60_000); w.fake.seed.card(w.spritey, w.second, 'folder', { message: '', live: true }); });
    const bar = await waitFor(() => { const b = document.getElementById('post-2')!.querySelector('.kb-fold-bar'); expect(b).not.toBeNull(); return b!; });
    await waitFor(() => expect(bar.contains(mark), 'the same mark, moved into the bar').toBe(true));
    await waitFor(() => expect(view.watched()).toContain(bar));
    expect(view.watched()).not.toContain(area(2));
  });

  test('a spun thread\'s ORIGIN box draws no cue and registers nothing', async () => {
    const w = world();
    const mine = w.fake.seed.character(w.me, 'Zed', 'face');
    const card = w.play('k1', w.second);
    const made = await w.fake.spin(card, mine, 'Spun off', 'Taking this elsewhere.');
    if (!made.ok) throw new Error(made.error);
    renderIn(w.fake, <LoadedThread thread={made.value.thread.id} />, { path: `/t/${made.value.thread.id}`, instance, cards: cued });
    const box = await screen.findByRole('group', { name: 'Origin' });
    await waitFor(() => expect(box.querySelector('.kb-mark')).not.toBeNull());
    view.show();
    await new Promise((r) => setTimeout(r, CUE_DELAY_MS + 300));
    expect(view.watched()).toEqual([]);
    expect(cueOf(WORDS.k1)).toBeNull();
    expect(box.querySelector('[data-kb-cued]')).toBeNull();
  });
});

describe('under the page\'s own life', () => {
  test('in StrictMode one content area is watched and the cue still shows, and a resize watches no more', async () => {
    const w = world();
    w.play('k1', w.second);
    renderIn(w.fake, <StrictMode><LoadedThread thread={w.thread} /></StrictMode>, { path: `/t/${w.thread}`, instance, cards: cued });
    await markOf(2, /^Card 1, 1 play/u);
    await waitFor(() => expect(view.watched()).toHaveLength(1));
    expect(view.observers().live).toBe(1);
    /* The thread redraws on a resize and on the clock; the strip's effects must not watch the post twice. */
    act(() => { window.dispatchEvent(new Event('resize')); });
    await settle();
    expect(view.watched()).toHaveLength(1);
    view.show();
    expect(await showing(WORDS.k1)).toBeInTheDocument();
  });

  test('leaving the page while the delay runs changes nothing and watches nothing', async () => {
    const w = world();
    w.play('k1', w.second);
    const ui = open(w);
    await markOf(2, /^Card 1, 1 play/u);
    await waitFor(() => expect(view.watched()).toHaveLength(1));
    view.show();
    ui.unmount();
    expect(view.watched()).toEqual([]);
    expect(view.observers().live).toBe(0);
    await new Promise((r) => setTimeout(r, CUE_DELAY_MS + 200));
    expect(cueOf(WORDS.k1)).toBeNull();
  });

  test('pressing a cued mark whose cue never showed keeps that card\'s cue off the page afterward, and writes nothing', async () => {
    const w = world();
    w.play('k1', w.second);
    const close = vi.spyOn(w.fake, 'closeCue');
    const follow = vi.spyOn(w.fake, 'followCue');
    open(w);
    const mark = await markOf(2, /^Card 1, 1 play/u);
    await userEvent.click(mark);
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    view.show();
    await new Promise((r) => setTimeout(r, CUE_DELAY_MS + 300));
    expect(cueOf(WORDS.k1)).toBeNull();
    expect(close).not.toHaveBeenCalled();
    expect(follow).not.toHaveBeenCalled();
  });
});
