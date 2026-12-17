/**
 * The marks over a post (docs/plans/2026-10-31-marks-and-the-lens-design.md, section 1): one button per card kind in the
 * post's date row, in billing order, with a count, an edge that follows the card's view, a gold notch when the card says
 * the reader has something to do, and a corner sign when a play has drawn more public reactions than its post. Too many
 * kinds end in a "+N" mark. The ghost mark (an armed card's) is tested with the rest of playing a card (play.test.tsx).
 */
import fs from 'node:fs';
import { PRONOUN_PRESETS } from '../../rules/pronouns.ts';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Act, Id } from '../data/api.ts';
import type { Fake } from '../data/fake.ts';
import { buildWorld, renderIn, tapThread, testInstance } from '../test-world.tsx';
import { ThreadScreen } from '../thread/Thread.tsx';
import type { CardUi, CardView, EffectProps } from './types.ts';
import { LoadedThread } from '../loaded.tsx';
import { markOf } from './marks.ts';

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

function width(phone: boolean) {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: phone && q.includes('max-width: 40em'), media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {},
  }) as unknown as MediaQueryList);
}

/** Six kinds of card, so a post can carry more marks than a strip draws. */
const KEYS = ['k1', 'k2', 'k3', 'k4', 'k5', 'k6'] as const;
const instance = {
  ...testInstance,
  cards: KEYS.map((key, i) => ({ ...testInstance.cards[0]!, key, name: `Card ${i + 1}` })),
};
const art = { color: 'red', ink: 'white', mark: '/mark.svg' };
const cardUi = (key: string, extra: Partial<CardUi> = {}): CardUi => ({ key, lasts: () => 'Until it ends', effect: () => 'Does a thing. And more.', summary: 'Does a thing.', art, ...extra });
const cards: CardUi[] = KEYS.map((k) => cardUi(k));

function world() {
  const fake = buildWorld(undefined, instance);
  const me = fake.seed.account('me');
  const other = fake.seed.account('other');
  const pipe = fake.seed.character(me, 'Pipewrench', 'heel');
  const spritey = fake.seed.character(other, 'Spritey', 'face');
  const { thread } = fake.seed.thread('general', spritey, 'A thread', 'post 1');
  const second = fake.seed.post(thread, spritey, 'post 2');
  const mineToo = fake.seed.post(thread, pipe, 'post 3');
  fake.signInAs(me);
  /* Plays a minute apart, so with nothing drawn the newest is billed first. */
  const play = (kind: string, on: Id = second, by: Id = spritey) => { fake.clock.advance(60_000); return fake.seed.card(by, on, kind, { message: '' }); };
  return { fake, me, pipe, spritey, thread, second, mineToo, play };
}
const open = (w: { fake: Fake; thread: Id }, ui: readonly CardUi[] = cards) =>
  renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}`, instance, cards: ui });
const article = (seq: number) => screen.findByRole('article', { name: new RegExp(`^Post ${seq} `, 'u') });
/** The marks a reader can reach on a post, in the order they are drawn. */
const marks = (post: HTMLElement) => within(post).queryAllByRole('button', { name: /Opens the cards on this post\.|cards played on this post$/u });
const names = (post: HTMLElement) => marks(post).map((m) => m.getAttribute('aria-label') ?? m.textContent);

describe('one mark per kind', () => {
  test('three plays of one card are one mark, "×3", named by the card, the count and the card\'s state', async () => {
    const w = world();
    w.play('k1'); w.play('k1'); w.play('k1');
    open(w);
    const post = await article(2);
    await waitFor(() => expect(marks(post)).toHaveLength(1));
    const [mark] = marks(post);
    expect(mark).toHaveTextContent('×3');
    expect(mark).toHaveAccessibleName('Card 1, 3 plays, Does a thing. Opens the cards on this post.');
    expect(mark).toHaveAttribute('aria-expanded', 'false');
  });

  test('one play draws no count, and is named "1 play"', async () => {
    const w = world();
    w.play('k2');
    open(w);
    const [mark] = await waitFor(() => { const m = marks(within(document.body).getByRole('article', { name: /^Post 2 /u })); expect(m).toHaveLength(1); return m; });
    expect(mark).not.toHaveTextContent('×');
    expect(mark).toHaveAccessibleName('Card 2, 1 play, Does a thing. Opens the cards on this post.');
  });

  test('a card the instance gives no looks for is a mark all the same, named once, and a post with no plays has none', async () => {
    const w = world();
    w.play('k1');
    open(w, []);
    const post = await article(2);
    await waitFor(() => expect(marks(post)).toHaveLength(1));
    expect(marks(post)[0]).toHaveAccessibleName('Card 1, 1 play. Opens the cards on this post.');
    expect(marks(await article(3))).toHaveLength(0);
  });

  test('six kinds on a desktop draw four marks and "+2", which names itself and opens on the first kind it hides', async () => {
    width(false);
    const w = world();
    for (const k of KEYS) w.play(k);
    open(w);
    const post = await article(2);
    await waitFor(() => expect(marks(post)).toHaveLength(5));
    /* Billing: nothing drawn, so the newest first. */
    expect(names(post).slice(0, 4).map((n) => /^Card \d/u.exec(n!)![0])).toEqual(['Card 6', 'Card 5', 'Card 4', 'Card 3']);
    const more = within(post).getByRole('button', { name: '+2 more cards played on this post' });
    expect(more).toHaveTextContent('+2');
    expect(more).not.toHaveAttribute('aria-describedby');
    await userEvent.click(more);
    expect(more).toHaveAttribute('aria-expanded', 'true');
    expect(within(document.body).getByRole('tab', { name: 'Card 2', selected: true })).toBeInTheDocument();
  });

  test('on a phone it draws two and "+4"', async () => {
    width(true);
    const w = world();
    for (const k of KEYS) w.play(k);
    open(w);
    const post = await article(2);
    await waitFor(() => expect(marks(post)).toHaveLength(3));
    expect(within(post).getByRole('button', { name: '+4 more cards played on this post' })).toHaveTextContent('+4');
  });

  test('a mark opens the Lens on its kind, and stays expanded while it is open', async () => {
    const w = world();
    w.play('k1');
    open(w);
    const post = await article(2);
    const mark = await waitFor(() => { const [m] = marks(post); expect(m).toBeDefined(); return m!; });
    await userEvent.click(mark);
    expect(screen.getByRole('tab', { name: 'Card 1', selected: true })).toBeInTheDocument();
    expect(mark).toHaveAttribute('aria-expanded', 'true');
    await userEvent.keyboard('{Escape}');
    expect(mark).toHaveAttribute('aria-expanded', 'false');
  });
});

describe('order never moves while the page is read', () => {
  test('a play of a new kind that arrives live lands at the end, and a live tally on a play leaves the order as it was', async () => {
    width(false);
    const w = world();
    const first = w.play('k1'); w.play('k2'); w.play('k3');
    const tapped = tapThread(w.fake);
    open(w);
    const post = await article(2);
    await waitFor(() => expect(marks(post)).toHaveLength(3));
    const order = () => names(post).map((n) => /^Card \d/u.exec(n!)![0]);
    expect(order()).toEqual(['Card 3', 'Card 2', 'Card 1']);
    /* The oldest play draws the most, live: the page's order is not reread. */
    act(() => { tapped().onTally?.(first, { fire: 5 }); });
    await waitFor(() => expect(marks(post)[2]).toHaveAccessibleName(/^Card 1, 1 play, .* One has more reactions than the post\.$/u));
    expect(order()).toEqual(['Card 3', 'Card 2', 'Card 1']);
    act(() => { w.fake.seed.card(w.spritey, w.second, 'k4', { live: true }); });
    await waitFor(() => expect(marks(post)).toHaveLength(4));
    expect(order()).toEqual(['Card 3', 'Card 2', 'Card 1', 'Card 4']);
  });
});

/* Spent last, at page read (docs/plans/2026-11-20-spent-marks-design.md, section 4). */
describe('spent kinds go last when the page is read', () => {
  const HOUR = 3_600_000;
  const order = (post: HTMLElement) => names(post).map((n) => /^Card \d/u.exec(n!)?.[0]);

  test('a live kind that billing alone would put fifth is among the first four', async () => {
    width(false);
    const w = world();
    const past = new Date(w.fake.clock.now() - HOUR).toISOString();
    w.fake.seed.card(w.spritey, w.second, 'k1', { message: '' });
    for (const k of ['k2', 'k3', 'k4', 'k5', 'k6']) { w.fake.clock.advance(60_000); w.fake.seed.card(w.spritey, w.second, k, { message: '', ends: past }); }
    open(w);
    const post = await article(2);
    await waitFor(() => expect(marks(post)).toHaveLength(5));
    expect(order(post).slice(0, 4)).toContain('Card 1');
    expect(order(post)[0]).toBe('Card 1');
  });

  test('a kind that goes spent while the page is open does not move', async () => {
    width(false);
    const real = globalThis.setTimeout;
    const woke: (() => void)[] = [];
    vi.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: () => void, ms?: number, ...rest: unknown[]) => {
      if (typeof ms === 'number' && ms > HOUR - 1000 && ms < HOUR + 1000) { woke.push(fn); return 0; }
      return real(fn, ms, ...rest);
    }) as unknown as typeof setTimeout);
    const w = world();
    w.fake.seed.card(w.spritey, w.second, 'k1', { message: '' });
    w.fake.clock.advance(60_000);
    w.fake.seed.card(w.spritey, w.second, 'k2', { message: '', ends: new Date(w.fake.clock.now() + HOUR).toISOString() });
    open(w);
    const post = await article(2);
    await waitFor(() => expect(marks(post)).toHaveLength(2));
    expect(order(post)).toEqual(['Card 2', 'Card 1']);
    w.fake.clock.advance(HOUR + 2);
    act(() => { for (const fn of woke) fn(); });
    await waitFor(() => expect(marks(post)[0]).toHaveAttribute('data-kb-spent', 'true'));
    expect(order(post)).toEqual(['Card 2', 'Card 1']);
  });

  test('a clock never moves a mark on a re-read: a catch-up after a kind timed out leaves the order as it was', async () => {
    width(false);
    const w = world();
    const joined: (() => void)[] = [];
    const real = w.fake.subscribeThread.bind(w.fake);
    w.fake.subscribeThread = (t, l) => { if (l.onJoined) joined.push(() => l.onJoined!()); return real(t, l); };
    const page = vi.spyOn(w.fake, 'threadPage');
    w.fake.seed.card(w.spritey, w.second, 'k1', { message: '', ends: new Date(w.fake.clock.now() + 24 * HOUR).toISOString() });
    w.fake.clock.advance(60_000);
    w.fake.seed.card(w.spritey, w.second, 'k2', { message: '', ends: new Date(w.fake.clock.now() + 3 * HOUR).toISOString() });
    open(w);
    const post = await article(2);
    await waitFor(() => expect(marks(post)).toHaveLength(2));
    await waitFor(() => expect(page).toHaveBeenCalledTimes(2));
    await act(async () => { await page.mock.results[1]!.value; });
    expect(order(post)).toEqual(['Card 2', 'Card 1']);
    /* Card 2's play times out after the read; a catch-up reads the page again. */
    w.fake.clock.advance(4 * HOUR);
    const reads = page.mock.calls.length;
    act(() => { for (const fn of joined) fn(); });
    await waitFor(() => expect(page.mock.calls.length).toBeGreaterThan(reads));
    await act(async () => { await page.mock.results.at(-1)!.value; });
    expect(order(post)).toEqual(['Card 2', 'Card 1']);
  });
});

describe('the corner sign', () => {
  test('appears when a play of the kind has more public reactions than its post, and goes when the post catches up', async () => {
    const w = world();
    const p = w.play('k1');
    const tapped = tapThread(w.fake);
    open(w);
    const post = await article(2);
    await waitFor(() => expect(marks(post)).toHaveLength(1));
    const sign = () => marks(post)[0]!.querySelector('[data-kb-more]');
    expect(sign()).toBeNull();
    act(() => { tapped().onTally?.(p, { fire: 2 }); });
    await waitFor(() => expect(sign()).not.toBeNull());
    expect(marks(post)[0]).toHaveAccessibleName('Card 1, 1 play, Does a thing. Opens the cards on this post. One has more reactions than the post.');
    /* A tie is not more. */
    act(() => { tapped().onTally?.(w.second, { fire: 2 }); });
    await waitFor(() => expect(sign()).toBeNull());
    expect(marks(post)[0]).toHaveAccessibleName('Card 1, 1 play, Does a thing. Opens the cards on this post.');
  });

  test('looks only at the plays of its own kind', async () => {
    const w = world();
    w.play('k1');
    const other = w.play('k2');
    const tapped = tapThread(w.fake);
    open(w);
    const post = await article(2);
    await waitFor(() => expect(marks(post)).toHaveLength(2));
    act(() => { tapped().onTally?.(other, { fire: 3 }); });
    await waitFor(() => expect(marks(post).filter((m) => m.querySelector('[data-kb-more]'))).toHaveLength(1));
    expect(marks(post).find((m) => m.querySelector('[data-kb-more]'))).toHaveAccessibleName(/^Card 2, /u);
  });
});

/** An effect that says a view, as an instance's card does (`EffectProps.show`). */
const saying = (view: (props: EffectProps) => CardView): CardUi['Effect'] => function Says(props: EffectProps) {
  const { show } = props;
  const v = view(props);
  /* Serialized so a view rebuilt every render is the effect's one view. */
  const key = JSON.stringify(v);
  useEffect(() => { show(v); }, [show, key]);  // eslint-disable-line react-hooks/exhaustive-deps
  return <>{props.children}</>;
};
const base: CardView = { progress: null, state: '18% washed', yours: false, controls: [], notes: {} };

describe('what a mark shows of the card\'s view', () => {
  test('its state is the middle of its name, its progress is the edge, and no progress draws no edge', async () => {
    const w = world();
    w.play('k1'); w.play('k1'); w.play('k1'); w.play('k2');
    const ui = [cardUi('k1', { Effect: saying(() => ({ ...base, progress: 0.18 })) }), cardUi('k2', { Effect: saying(() => ({ ...base, progress: null, state: 'Sticking' })) }), ...cards.slice(2)];
    open(w, ui);
    const post = await article(2);
    await waitFor(() => expect(marks(post)[1]).toHaveAccessibleName('Card 1, 3 plays, 18% washed. Opens the cards on this post.'));
    const [two, one] = marks(post);
    expect(one!.style.getPropertyValue('--kb-mark-progress')).toBe('0.18');
    expect(one).toHaveAttribute('data-kb-edge', 'true');
    expect(two).toHaveAccessibleName('Card 2, 1 play, Sticking. Opens the cards on this post.');
    expect(two).not.toHaveAttribute('data-kb-edge');
    expect(two!.style.getPropertyValue('--kb-mark-progress')).toBe('');
  });

  test('the notch follows `yours`: a post\'s author has it and a reader has not, and the name says so', async () => {
    const w = world();
    w.play('k1', w.second);
    w.play('k1', w.mineToo);
    const ui = [cardUi('k1', { Effect: saying((p) => ({ ...base, yours: p.reader.author })) }), ...cards.slice(1)];
    open(w, ui);
    const theirs = await article(2);
    const mine = await article(3);
    await waitFor(() => expect(marks(mine)[0]).toHaveAccessibleName('Card 1, 1 play, 18% washed. Opens the cards on this post. Yours to act on.'));
    expect(mine.querySelector('[data-kb-notch]')).not.toBeNull();
    expect(marks(theirs)[0]).toHaveAccessibleName('Card 1, 1 play, 18% washed. Opens the cards on this post.');
    expect(theirs.querySelector('[data-kb-notch]')).toBeNull();
  });

  test('the corner sign and the notch both add to the name, in that order', async () => {
    const w = world();
    const p = w.play('k1', w.mineToo);
    const tapped = tapThread(w.fake);
    open(w, [cardUi('k1', { Effect: saying((pr) => ({ ...base, yours: pr.reader.author })) }), ...cards.slice(1)]);
    const mine = await article(3);
    await waitFor(() => expect(mine.querySelector('[data-kb-notch]')).not.toBeNull());
    act(() => { tapped().onTally?.(p, { fire: 1 }); });
    await waitFor(() => expect(marks(mine)[0]).toHaveAccessibleName('Card 1, 1 play, 18% washed. Opens the cards on this post. One has more reactions than the post. Yours to act on.'));
  });
});

describe('what a reaction redraws', () => {
  test('a tally on a play of one kind does not redraw the mark of another, and a play of a new kind leaves the old kinds\' marks as they were', async () => {
    const w = world();
    w.play('k1');
    const second = w.play('k2');
    const tapped = tapThread(w.fake);
    /* A mark asks its card for the ink on every draw it makes, so the calls count the draws. */
    const draws = { k1: 0, k2: 0 };
    const counting = (key: 'k1' | 'k2') => cardUi(key, { tag: () => { draws[key]++; return undefined; } });
    open(w, [counting('k1'), counting('k2'), ...cards.slice(2)]);
    const post = await article(2);
    await waitFor(() => expect(marks(post)).toHaveLength(2));
    await act(async () => {});
    const before = { ...draws };
    act(() => { tapped().onTally?.(second, { fire: 2 }); });
    await waitFor(() => expect(post.querySelector('[data-kb-card="k2"]')).toHaveAccessibleName(/One has more reactions/u));
    expect(draws.k1, 'the other kind\'s mark is not drawn again').toBe(before.k1);
    expect(draws.k2).toBeGreaterThan(before.k2);
    /* The strip is drawn again for a play of a third kind, and the first two kinds' marks keep the same plays. */
    const mid = { ...draws };
    act(() => { w.fake.seed.card(w.spritey, w.second, 'k3', { live: true }); });
    await waitFor(() => expect(marks(post)).toHaveLength(3));
    expect(draws).toEqual(mid);
  });
});

describe('the room a strip takes', () => {
  test('the strip tells the row its measured width, so the row\'s words can keep clear of it', async () => {
    const seen: ((entries: unknown[]) => void)[] = [];
    vi.stubGlobal('ResizeObserver', class { constructor(cb: (e: unknown[]) => void) { seen.push(cb); } observe() {} disconnect() {} unobserve() {} });
    const w = world();
    w.play('k1');
    open(w);
    const post = await article(2);
    await waitFor(() => expect(marks(post)).toHaveLength(1));
    const strip = post.querySelector('.kb-marks') as HTMLElement;
    vi.spyOn(strip, 'getBoundingClientRect').mockReturnValue({ width: 87.2 } as DOMRect);
    act(() => { for (const cb of seen) cb([{ target: strip }]); });
    expect(strip.parentElement!.style.getPropertyValue('--kb-marks-width')).toBe('88px');
  });
});

describe('a strip that compares nothing listens to nothing', () => {
  test('with compare off it holds no tally subscription; with it on it holds some', async () => {
    const { MarkStrip } = await import('./Marks.tsx');
    const { createTallies } = await import('../thread/tallies.ts');
    const { createPlays } = await import('./plays.ts');
    const w = world();
    const play = w.play('k1');
    const [on] = await w.fake.acts(w.thread, 2, 2);
    for (const compare of [false, true]) {
      const tallies = createTallies();
      const plays = createPlays();
      plays.add([ (await w.fake.postPlays([on!.id])).plays[0]! ]);
      plays.setBilling(on!.id, [play]);
      const view = renderIn(w.fake, <MarkStrip post={on!.id} plays={plays} tallies={tallies} onOpen={() => {}} compare={compare} />, { instance, cards });
      await waitFor(() => expect(view.container.querySelectorAll('.kb-mark')).toHaveLength(1));
      expect(tallies.listening() > 0, `compare=${compare}`).toBe(compare);
      view.unmount();
    }
  });
});

/* An admin's end (supabase/migrations/0092_card_end.sql): a kind whose plays an admin all ended is unlit as a spent one is, its mark kept to say so. */
describe('a mark whose plays an admin ended', () => {
  const spentOf = (post: HTMLElement) => marks(post).map((m) => m.getAttribute('data-kb-spent'));

  test('is spent when every play of its kind was ended, and not while one is still in force', async () => {
    const w = world();
    w.fake.seed.admin(w.me);
    const ended = w.play('k1'); const alsoEnded = w.play('k1'); w.play('k2'); const one = w.play('k3'); w.play('k3');
    for (const p of [ended, alsoEnded, one]) expect((await w.fake.reverseCard(p)).ok).toBe(true);
    open(w);
    const post = await article(2);
    await waitFor(() => expect(marks(post)).toHaveLength(3));
    /* Billed newest first: k3 (one of two ended), k2 (untouched), k1 (both ended). */
    expect(spentOf(post)).toEqual([null, null, 'true']);
  });
});

/*
 * A spent mark (docs/plans/2026-11-20-spent-marks-design.md, section 2): a kind whose every play is over is unlit, `data-kb-spent`, which
 * replaces the caught look. It is worked out from the plays the strip holds and the clock the mark reads, so a play's end flips it with no re-read.
 */
describe('a spent mark', () => {
  const HOUR = 3_600_000;
  const spentInstance = { ...instance, cards: [...instance.cards, { ...instance.cards[0]!, key: 'kp', name: 'Keeper', keeps: true }] };
  const spentCards: CardUi[] = [...cards, cardUi('kp')];
  type Made = { readonly id: string; readonly payload?: Record<string, unknown>; readonly ends?: 'past' | 'future'; readonly untaken?: true; readonly card?: string };
  /** A strip on the post of a world, holding plays as the store holds them: each Act is a play of `card` (k1 unless said), `spent` ones marked spent by a filing, `then` a moment's. */
  async function strip(made: readonly Made[], o: { readonly spent?: readonly string[]; readonly then?: readonly string[] } = {}) {
    const { MarkStrip } = await import('./Marks.tsx');
    const { createTallies } = await import('../thread/tallies.ts');
    const { createPlays } = await import('./plays.ts');
    const w = world();
    const [on] = await w.fake.acts(w.thread, 2, 2);
    const plays = createPlays();
    plays.add(made.map((m, i): Act => ({
      id: m.id, character: w.spritey, kind: 'card', thread: w.thread, targetActId: on!.id, seq: null, createdAt: new Date(w.fake.clock.now() + i).toISOString(),
      payload: { card: m.card ?? 'k1', layer: i + 1, message: '', config: {}, ...m.payload, ...(m.ends ? { ends: new Date(w.fake.clock.now() + (m.ends === 'past' ? -HOUR : HOUR)).toISOString() } : {}) }, currentPayload: {}, editedAt: null, shownEditedAt: null, ...(m.untaken ? { untaken: true } : {}),
    })));
    plays.setBilling(on!.id, made.map((m) => m.id));
    if (o.spent) plays.setSpent(o.spent);
    const view = renderIn(w.fake, <MarkStrip post={on!.id} plays={plays} tallies={createTallies()} onOpen={() => {}} {...(o.then ? { then: new Set(o.then) } : {})} />, { instance: spentInstance, cards: spentCards });
    await waitFor(() => expect(marks(view.container)).not.toHaveLength(0));
    return { w, view, marks: () => marks(view.container) };
  }

  test('a kind whose only play timed out is spent, and a kind whose play is still up is not', async () => {
    const past = await strip([{ id: 'a', ends: 'past' }]);
    expect(past.marks()[0]).toHaveAttribute('data-kb-spent', 'true');
    /* A spent mark is still a button that opens the Lens, so it is lit like any landed mark (#1630). */
    expect(past.marks()[0]).toHaveClass('kb-glass-lit');
    expect(past.marks()[0]).not.toHaveAttribute('data-kb-caught');
    const up = await strip([{ id: 'a', ends: 'future' }]);
    expect(up.marks()[0]).not.toHaveAttribute('data-kb-spent');
  });

  test('flips at the end with no re-read: the clock passes the end, and the mark goes dark by itself', async () => {
    const real = globalThis.setTimeout;
    const woke: (() => void)[] = [];
    vi.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: () => void, ms?: number, ...rest: unknown[]) => {
      if (typeof ms === 'number' && ms > HOUR - 1000 && ms < HOUR + 1000) { woke.push(fn); return 0; }
      return real(fn, ms, ...rest);
    }) as unknown as typeof setTimeout);
    const w = world();
    const ends = new Date(w.fake.clock.now() + HOUR).toISOString();
    w.fake.seed.card(w.spritey, w.second, 'k1', { ends });
    open(w);
    const post = await article(2);
    await waitFor(() => expect(marks(post)).toHaveLength(1));
    expect(marks(post)[0]).not.toHaveAttribute('data-kb-spent');
    expect(woke.length).toBeGreaterThan(0);
    w.fake.clock.advance(HOUR + 2);
    act(() => { for (const fn of woke) fn(); });
    await waitFor(() => expect(marks(post)[0]).toHaveAttribute('data-kb-spent', 'true'));
  });

  test('is set for every play over: all caught, all reversed, all untaken, instant, and a spent fall', async () => {
    const caught = await strip([{ id: 'a', payload: { caught: 'set1' } }, { id: 'b', payload: { caught: 'set2' } }]);
    expect(caught.marks()[0]).toHaveAttribute('data-kb-spent', 'true');
    const untaken = await strip([{ id: 'a', untaken: true }, { id: 'b', untaken: true }]);
    expect(untaken.marks()[0]).toHaveAttribute('data-kb-spent', 'true');
    const instant = await strip([{ id: 'a', payload: { instant: true } }]);
    expect(instant.marks()[0]).toHaveAttribute('data-kb-spent', 'true');
    const fall = await strip([{ id: 'a' }], { spent: ['a'] });
    expect(fall.marks()[0]).toHaveAttribute('data-kb-spent', 'true');
  });

  test('is set for plays an admin all ended', async () => {
    const w = world();
    w.fake.seed.admin(w.me);
    const one = w.play('k1'); const two = w.play('k1');
    for (const p of [one, two]) expect((await w.fake.reverseCard(p)).ok).toBe(true);
    open(w);
    const post = await article(2);
    await waitFor(() => expect(marks(post)).toHaveLength(1));
    expect(marks(post)[0]).toHaveAttribute('data-kb-spent', 'true');
  });

  test('is not set for one live play beside one caught, for a card that keeps, or for a timed-out play in a moment', async () => {
    const mixed = await strip([{ id: 'a' }, { id: 'b', payload: { caught: 'set1' } }]);
    expect(mixed.marks()[0]).not.toHaveAttribute('data-kb-spent');
    const keeper = await strip([{ id: 'a', card: 'kp', ends: 'past' }]);
    expect(keeper.marks()[0]).not.toHaveAttribute('data-kb-spent');
    const then = await strip([{ id: 'a', ends: 'past' }], { then: ['a'] });
    expect(then.marks()[0]).not.toHaveAttribute('data-kb-spent');
  });

  test('is unlit: no ink and no edge, and its name ends "Ended"', async () => {
    const s = await strip([{ id: 'a', ends: 'past' }]);
    const mark = s.marks()[0]!;
    expect(mark.style.getPropertyValue('--kb-mark-ink')).toBe('');
    expect(mark).not.toHaveAttribute('data-kb-edge');
    expect(mark.querySelector('.kb-mark-edge')).toBeNull();
    expect(mark).toHaveAccessibleName('Card 1, 1 play, Ended. Opens the cards on this post.');
  });
});

/*
 * A visit's mark (the Mod Bots design, section 9): the Marks' glass tile first in the strip, the stopwatch and the time left as h:mm, redrawn each
 * minute, or how it went; its name for a screen reader says the Mod, the time or how it ended, and that it opens the visit.
 */
describe('a visit\'s mark', () => {
  const MINUTE = 60_000;
  const visited = (endsInMinutes = 161) => {
    const w = world();
    const clerk = w.fake.seed.staff('clerk', 'The Clerk', 'mod', { pronouns: PRONOUN_PRESETS.she });
    const visit = w.fake.seed.visit(clerk, w.second, { at: w.fake.clock.now(), endsInMs: endsInMinutes * MINUTE });
    return { ...w, clerk, visit };
  };
  const visitMark = async (seq = 2) => within(await article(seq)).findByRole('button', { name: /to this post.*Opens the visit\.$/u });

  test('is a button named for the Mod, the time left and what it opens, showing the time as h:mm', async () => {
    const w = visited();
    open(w);
    const mark = await visitMark();
    expect(mark).toHaveAccessibleName('The Clerk is on a visit to this post, 2:41 left, 2 hours 41 minutes. Opens the visit.');
    expect(mark).toHaveTextContent('2:41');
    expect(mark).toHaveAttribute('aria-haspopup', 'dialog');
    expect(mark).toHaveAttribute('aria-expanded', 'false');
    expect(mark).toHaveClass('kb-meta-tile');
  });

  test('is first in the strip, ahead of the cards\' marks', async () => {
    const w = visited();
    w.play('k1'); w.play('k2');
    open(w);
    const post = await article(2);
    await waitFor(() => expect(within(post).getAllByRole('button', { name: /Opens the (visit|cards on this post)\./u })).toHaveLength(3));
    const strip = within(post).getAllByRole('button', { name: /Opens the (visit|cards on this post)\./u });
    expect(strip[0]).toHaveAccessibleName(/Opens the visit\.$/u);
    expect(strip[1]).toHaveAccessibleName(/Card 2/u);
  });

  test('takes one of the strip\'s places: four cards and a visit are the visit, three cards and "+1"', async () => {
    const w = visited();
    for (const k of ['k1', 'k2', 'k3', 'k4']) w.play(k);
    open(w);
    const post = await article(2);
    await waitFor(() => expect(within(post).getByRole('button', { name: /^\+1 more card/u })).toBeInTheDocument());
    expect(within(post).getAllByRole('button', { name: /Opens the cards on this post\./u })).toHaveLength(3);
  });

  test('a post with no visit has no visit mark', async () => {
    const w = world();
    w.play('k1');
    open(w);
    const post = await article(2);
    await waitFor(() => expect(marks(post)).toHaveLength(1));
    expect(within(post).queryByRole('button', { name: /Opens the visit\./u })).toBeNull();
  });

  test('redraws its time each minute while the visit is open, and stops at the time\'s end', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    try {
      const w = visited(161);
      open(w);
      const mark = await visitMark();
      expect(mark).toHaveTextContent('2:41');
      w.fake.clock.advance(MINUTE);
      await act(async () => { vi.advanceTimersByTime(MINUTE); });
      expect(mark).toHaveTextContent('2:40');
      expect(mark).toHaveAccessibleName(/2:40 left, 2 hours 40 minutes/u);
      w.fake.clock.advance(160 * MINUTE);
      await act(async () => { vi.advanceTimersByTime(160 * MINUTE); });
      expect(mark).toHaveTextContent('0:00');
    } finally { vi.useRealTimers(); }
  });

  test('every mark and panel shares one minute clock, which stops with the last of them', async () => {
    const started: unknown[] = [];
    const cleared: unknown[] = [];
    const realSet = globalThis.setInterval;
    const realClear = globalThis.clearInterval;
    vi.spyOn(globalThis, 'setInterval').mockImplementation(((fn: () => void, ms?: number, ...rest: unknown[]) => {
      const id = realSet(fn, ms, ...rest);
      if (ms === 60_000) started.push(id);
      return id;
    }) as typeof setInterval);
    vi.spyOn(globalThis, 'clearInterval').mockImplementation(((id: Parameters<typeof clearInterval>[0]) => { cleared.push(id); realClear(id); }) as typeof clearInterval);
    const w = visited();
    const third = w.fake.seed.post(w.thread, w.spritey, 'post 4');
    w.fake.seed.visit(w.clerk, third, { at: w.fake.clock.now(), endsInMs: 90 * MINUTE });
    const view = open(w);
    await visitMark(2);
    await visitMark(4);
    expect(started).toHaveLength(1);
    view.unmount();
    expect(cleared).toContain(started[0]);
  });

  test('a visit past its end, still open, stops asking for the clock; one that ended never did', async () => {
    const started: unknown[] = [];
    const realSet = globalThis.setInterval;
    vi.spyOn(globalThis, 'setInterval').mockImplementation(((fn: () => void, ms?: number, ...rest: unknown[]) => {
      const id = realSet(fn, ms, ...rest);
      if (ms === 60_000) started.push(id);
      return id;
    }) as typeof setInterval);
    const w = visited(-5);
    const filed = w.fake.seed.post(w.thread, w.spritey, 'post 4');
    const v = w.fake.seed.visit(w.clerk, filed, { at: w.fake.clock.now(), endsInMs: 90 * MINUTE });
    w.fake.seed.visitEnd(v, { outcome: 'filed', line: 'Filed.' });
    open(w);
    expect(await visitMark(2)).toHaveTextContent('0:00');
    await visitMark(4);
    expect(started).toHaveLength(0);
  });

  test.each([
    ['filed', 'bang', 'The Clerk filed her visit to this post. Opens the visit.'],
    ['intercepted', 'slash', 'The Clerk\'s visit to this post was talked down. Opens the visit.'],
    ['trapped', 'teeth', 'The Clerk\'s visit to this post was trapped, ended by a trap. Opens the visit.'],
  ] as const)('a visit that ended %s draws its stopwatch in place of the time, and says so in its name', async (outcome, icon, label) => {
    const w = visited();
    w.fake.seed.visitEnd(w.visit, { outcome, line: 'Done.' });
    open(w);
    const mark = await visitMark();
    expect(mark).toHaveTextContent(/^$/u);
    expect(mark.querySelector('svg')).toHaveAttribute('data-kb-icon', icon);
    expect(mark).toHaveAccessibleName(label);
  });

  test.each([
    ['filed', 'The Clerk filed her visit to the post this answers. Opens the visit.'],
    ['intercepted', 'The Clerk\'s visit to the post this answers was talked down. Opens the visit.'],
  ] as const)('the Mod\'s outcome post for a visit that ended %s carries the same mark, named for the post it answers', async (outcome, label) => {
    const w = visited();
    w.fake.seed.visitEnd(w.visit, { outcome, line: 'Done.' });
    if (outcome === 'intercepted') w.fake.seed.outcomePost(w.visit, w.fake.seed.staffPost(w.clerk, w.thread, 'Fine.'), 'intercepted');
    open(w);
    const post = await article(4);
    const mark = await within(post).findByRole('button', { name: /Opens the visit\.$/u });
    expect(mark).toHaveAccessibleName(label);
    expect(mark).toHaveAttribute('data-kb-visit', outcome);
    expect(mark).toHaveClass('kb-meta-tile', 'kb-glass-lit');
    expect(mark).toHaveAttribute('data-kb-on', 'answer');
    expect(mark.querySelector('svg')).toHaveAttribute('data-kb-icon', outcome === 'filed' ? 'bang' : 'slash');
    expect(within(post).queryByText(/found in violation/u)).toBeNull();
    await userEvent.click(mark);
    expect(screen.getByRole('dialog', { name: 'Visit to this post' })).toBeInTheDocument();
  });

  test('opens the Lens on the visit\'s tab and the same mark closes it', async () => {
    const w = visited();
    open(w);
    const mark = await visitMark();
    await userEvent.click(mark);
    expect(mark).toHaveClass('kb-glass-lit');
    expect(mark).not.toHaveAttribute('data-kb-on');
    expect(mark).toHaveAttribute('aria-expanded', 'true');
    const lens = screen.getByRole('dialog', { name: 'Visit to this post' });
    expect(within(lens).getByRole('tab', { name: 'On a visit' })).toHaveAttribute('aria-selected', 'true');
    await userEvent.click(mark);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

/* A play whose first generation failed was refunded and is over (0149): the mark counts the plays that took, and says plainly when none did. */
describe('a play that did not take', () => {
  const writing = { ...testInstance.cards[0]!, key: 'kw', name: 'Card W', stack: 3, writes: { sampling: { temperature: 0.9, topP: 0.95 }, tokens: () => 40, frame: () => ({ prompt: '', stop: [] as string[] }) } };
  const own = { ...testInstance, cards: [writing] };
  function writingWorld() {
    const fake = buildWorld(undefined, own);
    const me = fake.seed.account('me');
    const other = fake.seed.account('other');
    const spritey = fake.seed.character(other, 'Spritey', 'face');
    fake.seed.character(me, 'Pipewrench', 'heel');
    const { thread } = fake.seed.thread('general', spritey, 'A thread', 'post 1');
    const second = fake.seed.post(thread, spritey, 'post 2');
    fake.signInAs(me);
    const play = () => { fake.clock.advance(60_000); return fake.seed.card(spritey, second, 'kw', { message: '' }); };
    return { fake, thread, second, play };
  }
  const draw = (w: { fake: Fake; thread: Id }) => renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}`, instance: own, cards: [cardUi('kw')] });

  test('three casts, one of them refunded, are "×2": the mark counts the plays that took', async () => {
    const w = writingWorld();
    const [, , lost] = [w.play(), w.play(), w.play()];
    w.fake.seed.text(lost!, w.second, { failed: true }, { quiet: true });
    draw(w);
    const post = await article(2);
    await waitFor(() => expect(marks(post)).toHaveLength(1));
    expect(marks(post)[0]).toHaveTextContent('×2');
    expect(marks(post)[0]).toHaveAccessibleName(/^Card W, 2 plays/u);
    expect(marks(post)[0]).not.toHaveAttribute('data-kb-spent');
  });

  test('a post whose only play did not take keeps its mark, dimmed, naming the one play and what became of it', async () => {
    const w = writingWorld();
    const lost = w.play();
    w.fake.seed.text(lost, w.second, { failed: true }, { quiet: true });
    draw(w);
    const post = await article(2);
    await waitFor(() => expect(marks(post)).toHaveLength(1));
    expect(marks(post)[0]).not.toHaveTextContent('×');
    expect(marks(post)[0]).toHaveAttribute('data-kb-spent', 'true');
    expect(marks(post)[0]).toHaveAccessibleName("Card W, 1 play, Didn't take. Opens the cards on this post.");
  });
});

/* An effect whose words go inert finds its post's mark by kind, from its own place in the DOM (Marks.tsx writes the mark, markOf reads it). */
describe('markOf', () => {
  const mounted: Element[] = [];
  afterEach(() => { for (const el of mounted.splice(0)) el.remove(); });

  /** A post as Marks.tsx draws it: a date row holding a strip of one mark per kind, and a body the words sit in. */
  function post(kinds: readonly string[]): { post: HTMLElement; words: HTMLElement } {
    const article = document.createElement('article');
    article.className = 'kb-act';
    const meta = document.createElement('header');
    meta.className = 'kb-act-meta';
    const strip = document.createElement('span');
    strip.className = 'kb-marks';
    for (const kind of kinds) {
      const mark = document.createElement('button');
      mark.type = 'button';
      mark.className = 'kb-mark';
      mark.setAttribute('data-kb-card', kind);
      strip.append(mark);
    }
    meta.append(strip);
    const body = document.createElement('div');
    body.className = 'kb-act-body';
    const words = document.createElement('p');
    body.append(words);
    article.append(meta, body);
    document.body.append(article);
    mounted.push(article);
    return { post: article, words };
  }

  test('finds the mark of the kind from a host inside the post\'s body', () => {
    const { post: el, words } = post(['some-card', 'other-card']);
    const found = markOf(words, 'some-card');
    expect(found).not.toBeNull();
    expect(found).toBe(el.querySelector('button.kb-mark[data-kb-card="some-card"]'));
  });

  test('is null for a kind the post does not carry a mark of', () => {
    const { words } = post(['some-card']);
    expect(markOf(words, 'other-card')).toBeNull();
  });

  test('is null for a host outside any post, even where a post elsewhere carries the kind', () => {
    post(['some-card']);
    const loose = document.createElement('p');
    document.body.append(loose);
    mounted.push(loose);
    expect(markOf(loose, 'some-card')).toBeNull();
  });

  test('with two posts each holding the kind, finds the mark of the host\'s own post', () => {
    const first = post(['some-card']);
    const second = post(['some-card']);
    const mine = second.post.querySelector('button.kb-mark[data-kb-card="some-card"]');
    expect(first.post.querySelector('button.kb-mark[data-kb-card="some-card"]')).not.toBe(mine);
    expect(markOf(second.words, 'some-card')).toBe(mine);
  });

  /** An ORIGIN box as Origin.tsx writes it: a head holding the strip, then the content area the words sit in, all in `div.kb-origin`; inside `outer` (the opening post) when given. */
  function origin(kinds: readonly string[], outer?: HTMLElement): { box: HTMLElement; words: HTMLElement } {
    const box = document.createElement('div');
    box.className = 'kb-origin';
    const head = document.createElement('p');
    head.className = 'kb-origin-head';
    const strip = document.createElement('span');
    strip.className = 'kb-marks';
    for (const kind of kinds) {
      const mark = document.createElement('button');
      mark.type = 'button';
      mark.className = 'kb-mark';
      mark.setAttribute('data-kb-card', kind);
      strip.append(mark);
    }
    head.append(strip);
    const area = document.createElement('div');
    area.className = 'kb-origin-area';
    const words = document.createElement('p');
    area.append(words);
    box.append(head, area);
    if (outer) outer.querySelector('.kb-act-body')!.append(box);
    else { document.body.append(box); mounted.push(box); }
    return { box, words };
  }

  test('a host in an ORIGIN box inside the opening post finds the own mark of the box, never that of the opening post, of the same kind', () => {
    const opening = post(['some-card']);
    const inBox = origin(['some-card'], opening.post);
    const found = markOf(inBox.words, 'some-card');
    expect(found).toBe(inBox.box.querySelector('button.kb-mark[data-kb-card="some-card"]'));
    expect(found).not.toBe(opening.post.querySelector('header button.kb-mark[data-kb-card="some-card"]'));
  });

  test('an ORIGIN box with no mark of the kind gives null, though the opening post it sits in has one', () => {
    const opening = post(['some-card']);
    const inBox = origin(['other-card'], opening.post);
    expect(markOf(inBox.words, 'some-card')).toBeNull();
  });

  test('an ORIGIN box outside any post finds its own mark', () => {
    const inBox = origin(['some-card']);
    expect(markOf(inBox.words, 'some-card')).toBe(inBox.box.querySelector('button.kb-mark[data-kb-card="some-card"]'));
  });
});

/* A face-down back's own end (lockout-in-force design): the strip wakes at the back's `endsAt` by itself, and the back, dropped by `shownPlays`, leaves with no read. */
describe('a face-down back\'s mark', () => {
  const HOUR = 3_600_000;
  test('goes at its endsAt with no read: the clock passes it, and the mark is gone by itself', async () => {
    const real = globalThis.setTimeout;
    const woke: (() => void)[] = [];
    vi.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: () => void, ms?: number, ...rest: unknown[]) => {
      if (typeof ms === 'number' && ms > HOUR - 1000 && ms < HOUR + 1000) { woke.push(fn); return 0; }
      return real(fn, ms, ...rest);
    }) as unknown as typeof setTimeout);
    const { MarkStrip } = await import('./Marks.tsx');
    const { createTallies } = await import('../thread/tallies.ts');
    const { createPlays } = await import('./plays.ts');
    const w = world();
    const [on] = await w.fake.acts(w.thread, 2, 2);
    const plays = createPlays();
    const endsAt = new Date(w.fake.clock.now() + HOUR).toISOString();
    plays.add([{
      id: 'back1', character: w.spritey, kind: 'set', thread: w.thread, targetActId: on!.id, seq: null, createdAt: new Date(w.fake.clock.now()).toISOString(),
      payload: { card: 'k1', config: {} }, currentPayload: {}, editedAt: null, shownEditedAt: null, endsAt,
    } as unknown as Act]);
    plays.setBilling(on!.id, ['back1']);
    const view = renderIn(w.fake, <MarkStrip post={on!.id} plays={plays} tallies={createTallies()} onOpen={() => {}} />, { instance, cards });
    await waitFor(() => expect(view.container.querySelectorAll('.kb-mark')).toHaveLength(1));
    expect(woke.length).toBeGreaterThan(0);
    w.fake.clock.advance(HOUR + 2);
    act(() => { for (const fn of woke) fn(); });
    await waitFor(() => expect(view.container.querySelectorAll('.kb-mark')).toHaveLength(0));
  });
});

/* The landed marks are controls on the glass's lit state (#1630): lit by the pointer and the keys, with no hover of their own (glass/meta-tile.css, marks.css). */
describe('a landed mark is lit', () => {
  test('a kind\'s mark and the "+N" mark each take the lit class', async () => {
    const w = world();
    w.play('k1'); w.play('k2'); w.play('k3'); w.play('k4'); w.play('k5'); w.play('k6');
    open(w);
    const post = await article(2);
    await waitFor(() => expect(marks(post).length).toBeGreaterThan(1));
    for (const m of marks(post)) expect(m, m.getAttribute('aria-label')!).toHaveClass('kb-glass-lit');
    expect(within(post).getByRole('button', { name: /^\+\d/u })).toHaveClass('kb-glass-lit');
  });

  test('a mark shows its card\'s alignment, and a card the instance has no rules for shows none and is still a mark', async () => {
    const w = world();
    w.play('k1');
    open(w);
    const post = await article(2);
    await waitFor(() => expect(marks(post)).toHaveLength(1));
    expect(marks(post)[0]).toHaveAttribute('data-kb-alignment', instance.cards[0]!.alignment);
    cleanup();
    renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}`, instance: { ...instance, cards: [] }, cards: [] });
    const bare = await article(2);
    await waitFor(() => expect(marks(bare)).toHaveLength(1));
    expect(marks(bare)[0]).not.toHaveAttribute('data-kb-alignment');
  });

  test('a face-down back is lit like any mark, and draws its cloud on an element of its own', async () => {
    const { MarkStrip } = await import('./Marks.tsx');
    const { createTallies } = await import('../thread/tallies.ts');
    const { createPlays } = await import('./plays.ts');
    const w = world();
    const [on] = await w.fake.acts(w.thread, 2, 2);
    const plays = createPlays();
    plays.add([{
      id: 'back1', character: w.spritey, kind: 'set', thread: w.thread, targetActId: on!.id, seq: null, createdAt: new Date(w.fake.clock.now()).toISOString(),
      payload: { card: 'k1', config: {} }, currentPayload: {}, editedAt: null, shownEditedAt: null, endsAt: new Date(w.fake.clock.now() + 3_600_000).toISOString(),
    } as unknown as Act]);
    plays.setBilling(on!.id, ['back1']);
    const view = renderIn(w.fake, <MarkStrip post={on!.id} plays={plays} tallies={createTallies()} onOpen={() => {}} />, { instance, cards });
    await waitFor(() => expect(view.container.querySelectorAll('.kb-mark')).toHaveLength(1));
    const back = view.container.querySelector('.kb-mark')!;
    expect(back).toHaveAttribute('data-kb-back', 'down');
    /* It is lit like any landed mark (#1633): its cloud is an element of its own, so the lit state keeps the tile's ::before and ::after. */
    expect(back.getAttribute('class')).toBe('kb-mark kb-meta-tile kb-glass-lit');
    expect(back.querySelector(':scope > .kb-mark-cloud')).toHaveAttribute('aria-hidden', 'true');
    /* A face-down back has no card's alignment to show. */
    expect(back).not.toHaveAttribute('data-kb-alignment');
  });
});

describe('a lit face-down back (the glass flat controls design, section 4)', () => {
  const css = fs.readFileSync('engine/ui/cards/marks.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const rule = (sel: string) => {
    const at = css.indexOf(`${sel} {`);
    expect(at, sel).toBeGreaterThan(-1);
    return css.slice(at, css.indexOf('}', at));
  };
  const tint = (step: string) => `box-shadow: inset 0 0 0 100vmax color-mix(in srgb, var(--kb-glass-neon) var(--kb-glass-strength-${step}), transparent);`;
  test('lays the soft tint over its cloud under the keys and the pointer, and steps to mid when pressed, as a lit control does', () => {
    expect(rule(".kb-mark[data-kb-back='down']:focus-visible > .kb-mark-cloud")).toContain(tint('soft'));
    expect(rule(".kb-mark[data-kb-back='down']:hover > .kb-mark-cloud")).toContain(tint('soft'));
    expect(rule(".kb-mark[data-kb-back='down']:active > .kb-mark-cloud")).toContain(tint('mid'));
  });
  test('draws no tint in the high key, where a lit control has none', () => {
    expect(rule(":root[data-kb-contrast='high'] .kb-mark[data-kb-back='down'] > .kb-mark-cloud")).toContain('box-shadow: none');
  });
});
