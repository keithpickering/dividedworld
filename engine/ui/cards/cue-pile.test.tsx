/**
 * The order of the tips on one post (issue #2410): from the outermost effect in. While a cover or a shut fold is over the post only the outermost one's tip may show, and nothing
 * under it gets one until it is open, whatever became of its own (an open cover is drawn no more, so its tip comes after every other); then the tip is for the effect drawn on top, and one that is not due gives way to the next down. The store's part
 * first, on hand-made marks, then a post in a thread wearing the engine's own test cards, never an instance's.
 */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, useRef } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { LoadedThread } from '../loaded.tsx';
import { useShutCards } from '../thread/cover.tsx';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { stubViewport, type Viewport } from './cue-view-fake.ts';
import { createCueStore, CUE_DELAY_MS, type CuePlace, type CueStore } from './cues.ts';
import type { CardUi, CoverProps, EffectProps } from './types.ts';

/* The landing's host has its own tests (cards/Landing.test.tsx). Here none joins, so a play that arrives is drawn at once. */
vi.mock('./Landing.tsx', () => ({ Landing: () => null }));

describe('the store: marks of one pile', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); document.body.innerHTML = ''; });

  const made = () => { const store = createCueStore({ close: async () => {}, follow: async () => {} }); store.setMemory({ kind: 'page' }); return store; };
  /** `rank` counts from the innermost out. */
  const at = (rank: number, under = false, pile = 'post'): CuePlace => ({ pile, rank, under });
  /** A mark in the document after every one before it, in view. Its id is its card. */
  const mark = (store: CueStore, card: string, place?: CuePlace) => {
    const el = document.body.appendChild(document.createElement('div'));
    const withdraw = store.register(card, card, el, place);
    store.setInView(card, true);
    return withdraw;
  };
  const wait = (ms: number) => { vi.advanceTimersByTime(ms); };

  test('the outermost shows first, though it is last in the document, and each that goes gives way to the next one in', () => {
    const store = made();
    mark(store, 'bottom', at(0)); mark(store, 'middle', at(1)); mark(store, 'top', at(2));
    wait(CUE_DELAY_MS);
    expect(store.showing()).toBe('top');
    store.close('top');
    wait(CUE_DELAY_MS - 1);
    expect(store.showing()).toBeNull();
    wait(1);
    expect(store.showing()).toBe('middle');
    store.followed('middle');
    wait(CUE_DELAY_MS);
    expect(store.showing()).toBe('bottom');
  });

  test('one lower in the pile whose clock ran first waits for the top one\'s, and does not when the top one is not due', () => {
    const store = made();
    mark(store, 'bottom', at(0));
    wait(200);
    mark(store, 'top', at(1));
    wait(CUE_DELAY_MS - 1);
    expect(store.showing(), 'the bottom one is ready and the top one is not').toBeNull();
    wait(1);
    expect(store.showing()).toBe('top');

    const other = made();
    other.close('top');
    mark(other, 'bottom', at(0)); mark(other, 'top', at(1));
    wait(CUE_DELAY_MS);
    expect(other.showing()).toBe('bottom');
  });

  test('between piles the document decides, whatever the ranks, and so it does with a mark of no pile', () => {
    const store = made();
    mark(store, 'a', at(0, false, 'first')); mark(store, 'b', at(5, false, 'second')); mark(store, 'c');
    wait(CUE_DELAY_MS);
    expect(store.showing()).toBe('a');
    store.close('a');
    wait(CUE_DELAY_MS);
    expect(store.showing()).toBe('b');
    store.close('b');
    wait(CUE_DELAY_MS);
    expect(store.showing()).toBe('c');
  });

  test('of two at one rank the earlier in the document shows, whichever came into view first', () => {
    const store = made();
    const [first, second] = [0, 1].map(() => document.body.appendChild(document.createElement('div')));
    store.register('second', 'second', second!, at(-1));
    store.register('first', 'first', first!, at(-1));
    store.setInView('second', true); store.setInView('first', true);
    wait(CUE_DELAY_MS);
    expect(store.showing()).toBe('first');
  });

  test('an outer one that came into view first keeps its turn from one further in that is earlier in the document', () => {
    const store = made();
    const [inner, outer] = [0, 1].map(() => document.body.appendChild(document.createElement('div')));
    store.register('inner', 'inner', inner!, at(0));
    store.register('outer', 'outer', outer!, at(1));
    store.setInView('outer', true); store.setInView('inner', true);
    wait(CUE_DELAY_MS);
    expect(store.showing()).toBe('outer');
  });

  test('a mark offered again while its cue is waited for is out of view until it is seen again', () => {
    const store = made();
    mark(store, 'effect', at(0));
    wait(CUE_DELAY_MS - 100);
    store.register('effect', 'effect', document.body.appendChild(document.createElement('div')), at(0));
    wait(CUE_DELAY_MS * 2);
    expect(store.showing()).toBeNull();
    store.setInView('effect', true);
    wait(CUE_DELAY_MS);
    expect(store.showing()).toBe('effect');
  });

  test('one under a cover never shows, and shows the delay after it is uncovered', () => {
    const store = made();
    mark(store, 'under', at(1, true));
    wait(CUE_DELAY_MS * 4);
    expect(store.showing()).toBeNull();
    store.setPlace('under', at(1));
    wait(CUE_DELAY_MS - 1);
    expect(store.showing(), 'an effect nobody could see has not been in view').toBeNull();
    wait(1);
    expect(store.showing()).toBe('under');
  });

  test('one uncovered while its post is out of view counts from when it comes in', () => {
    const store = made();
    mark(store, 'under', at(1, true));
    store.setInView('under', false);
    store.setPlace('under', at(1));
    wait(CUE_DELAY_MS * 2);
    expect(store.showing()).toBeNull();
    store.setInView('under', true);
    wait(CUE_DELAY_MS);
    expect(store.showing()).toBe('under');
  });

  test('the one showing goes when a cover lands over it, and the cover\'s own shows the delay after', () => {
    const store = made();
    mark(store, 'effect', at(0));
    wait(CUE_DELAY_MS);
    expect(store.showing()).toBe('effect');
    store.setPlace('effect', at(0, true));
    expect(store.showing()).toBeNull();
    mark(store, 'cover', at(1));
    wait(CUE_DELAY_MS);
    expect(store.showing()).toBe('cover');
  });

  test('the one showing stays when it is only no longer the topmost, and its clock is not begun again by a new rank', () => {
    const store = made();
    mark(store, 'effect', at(0));
    wait(CUE_DELAY_MS - 100);
    store.setPlace('effect', at(1));
    wait(100);
    expect(store.showing()).toBe('effect');
    mark(store, 'later', at(2));
    wait(CUE_DELAY_MS * 2);
    expect(store.showing()).toBe('effect');
  });

  test('the place of an id that is not registered is nothing', () => {
    const store = made();
    expect(() => store.setPlace('gone', at(0))).not.toThrow();
    wait(CUE_DELAY_MS);
    expect(store.showing()).toBeNull();
  });
});

const KEYS = ['wall', 'splat', 'smoke', 'drape', 'telly', 'hatch', 'folder'] as const;
const instance = { ...testInstance, cards: [...testInstance.cards, ...KEYS.map((key) => ({ ...testInstance.cards[0]!, key, name: key }))] };
const art = { color: 'red', ink: 'white', canvas: '', mark: '/mark.svg', credit: 'Test' };
const cardUi = (key: string, extra: Partial<CardUi> = {}): CardUi => ({ key, lasts: () => 'Until it ends', effect: () => 'Does a thing.', summary: 'Does a thing.', art, cue: { words: `Clear the ${key}!`, gesture: 'tap' }, ...extra });
const Plain = ({ children }: EffectProps) => <>{children}</>;
/** An effect with a button that carries out its cue. */
const follows = (key: string) => ({ followed, children }: EffectProps) => <>{children}<button type="button" onClick={() => followed()}>{`do ${key}`}</button></>;
/** A cover's effect, as an instance's is: its cue is carried out when its own cover opens; and a button that shuts every cover again. */
const opens = (key: string) => function Opens({ cover, followed, children }: EffectProps) {
  const own = useShutCards().includes(key);
  const was = useRef(own);
  useEffect(() => { if (was.current && !own) followed(); was.current = own; }, [own, followed]);
  return <>{children}<button type="button" onClick={() => cover?.encore()}>{`encore ${key}`}</button></>;
};
const cover = (key: string) => ({ cover: c }: CoverProps) => <button type="button" onClick={c.open}>{`open ${key}`}</button>;
const Folds = ({ fold, children }: EffectProps) => <>{children}{fold && <button type="button" onClick={fold.toggle}>the fold</button>}</>;
const cards: readonly CardUi[] = [
  cardUi('splat', { Effect: follows('splat') }),
  cardUi('wall', { Effect: follows('wall'), beneath: true }),
  cardUi('smoke', { Effect: follows('smoke'), fillsRow: true }),
  cardUi('drape', { Effect: opens('drape'), Cover: cover('drape'), coversRow: true }),
  cardUi('telly', { Effect: opens('telly'), Cover: cover('telly'), coversRow: true }),
  cardUi('hatch', { Effect: Plain, Cover: cover('hatch'), coversRow: true }),
  cardUi('folder', { Effect: Folds, foldsRow: true }),
];
const ORDER = ['hatch', 'telly', 'drape', 'smoke'];

describe('a post wearing a pile', () => {
  let view: Viewport;
  /* The clocks go on by themselves, and `soon` moves them on, so a wait costs no real time. */
  beforeEach(() => { vi.useFakeTimers({ shouldAdvanceTime: true }); Element.prototype.scrollIntoView = vi.fn(); localStorage.clear(); view = stubViewport(); });
  afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  const soon = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
  /** A post wearing `kinds`, played in that order, in view. */
  async function pile(kinds: readonly (typeof KEYS)[number][], ui: readonly CardUi[] = cards) {
    const fake = buildWorld(undefined, instance);
    const me = fake.seed.account('me');
    const mine = fake.seed.character(me, 'Pipewrench', 'heel');
    const spritey = fake.seed.character(fake.seed.account('other'), 'Spritey', 'face');
    const { thread } = fake.seed.thread('general', spritey, 'A thread', 'post 1');
    const post = fake.seed.post(thread, spritey, 'post 2');
    fake.signInAs(me);
    for (const k of kinds) { fake.clock.advance(60_000); fake.seed.card(spritey, post, k, { message: '' }); }
    renderIn(fake, <LoadedThread thread={thread} />, { path: `/t/${thread}`, instance, cards: ui, rowOrder: ORDER });
    const article = await screen.findByRole('article', { name: /^Post 2 /u });
    await waitFor(() => expect(view.watched().length).toBeGreaterThan(0));
    await soon(25);
    view.show();
    /** A play that arrives while the page is open. */
    const land = (kind: string) => act(async () => { fake.seed.cards(me, { [kind]: 1 }); expect((await fake.playCard(kind, mine, post, {}, '')).ok).toBe(true); });
    return { land, article };
  }
  const tip = (): string | null => document.querySelector('.kb-cue-words')?.textContent ?? null;
  /** The next tip to come, within the delay and what the page takes to hear of it, is `key`'s. */
  const shows = async (key: string) => {
    for (let ms = 0; ms < CUE_DELAY_MS * 3 && tip() !== `Clear the ${key}!`; ms += 50) await soon(50);
    expect(tip()).toBe(`Clear the ${key}!`);
  };
  /** No tip at any moment for longer than the delay takes. */
  const none = async (why: string) => { for (let ms = 0; ms < CUE_DELAY_MS * 1.5; ms += 50) { expect(tip(), why).toBeNull(); await soon(50); } };
  const press = (name: string) => act(async () => { screen.getByText(name).click(); });

  test('the outermost cover\'s tip is first, then the next cover\'s once it is open, then the effect\'s, though they were played the other way about', async () => {
    await pile(['wall', 'drape', 'telly']);
    await shows('telly');
    await press('open telly');
    await shows('drape');
    // Closed, not carried out: a second card followed would end the lesson, and with it every tip.
    await userEvent.click(screen.getByRole('button', { name: 'Close tip' }));
    await none('the drape is still shut');
    await press('open drape');
    await shows('wall');
  });

  test('with the outer cover\'s tip closed by its ✕ nothing under it gets one, until it is open', async () => {
    await pile(['wall', 'drape', 'telly']);
    await shows('telly');
    await userEvent.click(screen.getByRole('button', { name: 'Close tip' }));
    await none('the telly is still shut');
    await press('open telly');
    await shows('drape');
  });

  test('a cover with no tip of its own holds the rest back all the same', async () => {
    const { cue: _cue, ...silent } = cards.find((c) => c.key === 'telly')!;
    await pile(['splat', 'telly'], [...cards.filter((c) => c.key !== 'telly'), silent]);
    await none('a shut cover with no tip is over it');
    await press('open telly');
    await shows('splat');
  });

  test('a cover that is open is drawn no more: where its cue was not carried out (it opened by itself), its tip comes after the others', async () => {
    await pile(['splat', 'hatch']);
    await press('open hatch');
    await shows('splat');
    await press('do splat');
    await shows('hatch');
  });

  test('a shut fold is outside a shut cover', async () => {
    await pile(['splat', 'telly', 'folder']);
    await shows('folder');
    await userEvent.click(screen.getByRole('button', { name: 'Close tip' }));
    await none('the post is still folded');
    await press('the fold');
    await shows('telly');
  });

  test('opening a fold that is over nothing shut leaves its own tip up', async () => {
    await pile(['splat', 'folder']);
    await shows('folder');
    await press('the fold');
    await soon(CUE_DELAY_MS / 2);
    expect(tip()).toBe('Clear the folder!');
  });

  test('an open fold is behind a cover that is still shut, though its own tip was never closed or followed', async () => {
    await pile(['splat', 'telly', 'folder']);
    await shows('folder');
    await press('the fold');
    await shows('telly');
    await userEvent.click(screen.getByRole('button', { name: 'Close tip' }));
    await none('the telly is still shut');
  });

  test('with no cover the tip is for the effect drawn on top, and one that is not due gives way to the next down', async () => {
    await pile(['smoke', 'splat', 'wall']);
    await shows('smoke');
    await press('do smoke');
    await shows('splat');
    await userEvent.click(screen.getByRole('button', { name: 'Close tip' }));
    await shows('wall');
  });

  test('a tip that is up goes when a cover lands over its effect, and the cover\'s comes', async () => {
    const { land } = await pile(['splat']);
    await shows('splat');
    await land('telly');
    await waitFor(() => expect(screen.getByText('open telly')).toBeInTheDocument());
    expect(tip()).toBeNull();
    await waitFor(() => expect(view.watched().length).toBeGreaterThan(0));
    view.show();
    await shows('telly');
  });

  test('an Encore that shuts the covers again holds the rest back again', async () => {
    const { article } = await pile(['splat', 'telly']);
    await shows('telly');
    await press('open telly');
    await shows('splat');
    await act(async () => { within(article).getByText('encore telly').click(); });
    await none('the effect is covered again, and the telly was learned');
    await press('open telly');
    await shows('splat');
  });
});
