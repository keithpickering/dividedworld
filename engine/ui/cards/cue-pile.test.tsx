/**
 * The order of the tips on one post (issue #2410): from the outermost effect in. While a cover or a shut fold is over the post only the outermost one's tip may show, and nothing
 * under it gets one until it is open, whatever became of its own (an open cover is drawn no more, so its tip comes after every other); then the tip is for the effect drawn on top, and one that is not due gives way to the next down. The store's part
 * first, on hand-made marks, then a post in a thread wearing the engine's own test cards, never an instance's. An effect that is over is behind every live one (#2441), and one whose
 * mark is folded into "+N" has its tip there (#2431). A tip that is up when its effect finishes for everyone goes (#2450).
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

  /** Finished for everyone: ranked as the strip ranks it, behind the ones that are drawn. */
  const over = (pile = 'post'): CuePlace => ({ pile, rank: -1, under: false, finished: true });

  test('the one showing goes when its effect finishes, the live one\'s shows the delay after, and the finished one\'s does not come back (#2450)', () => {
    const store = made();
    const heard = vi.fn();
    mark(store, 'live', at(0)); mark(store, 'smoke', at(1));
    wait(CUE_DELAY_MS);
    expect(store.showing()).toBe('smoke');
    store.subscribe(heard);
    store.setPlace('smoke', over());
    expect(store.showing()).toBeNull();
    expect(heard).toHaveBeenCalledTimes(1);
    wait(CUE_DELAY_MS - 1);
    expect(store.showing()).toBeNull();
    wait(1);
    expect(store.showing()).toBe('live');
    store.close('live');
    wait(CUE_DELAY_MS * 3);
    expect(store.showing()).toBeNull();
  });

  test('with nothing live under it, one that goes with its effect stays gone, offered again too, and its card\'s tip still shows on another post', () => {
    const store = made();
    mark(store, 'smoke', at(0));
    wait(CUE_DELAY_MS);
    store.setPlace('smoke', over());
    wait(CUE_DELAY_MS * 3);
    expect(store.showing()).toBeNull();
    /* The mark offers itself again (a fold moved the strip, or the strip was widened). */
    mark(store, 'smoke', over());
    wait(CUE_DELAY_MS * 3);
    expect(store.showing()).toBeNull();
    const el = document.body.appendChild(document.createElement('div'));
    store.register('elsewhere', 'smoke', el, over('another'));
    store.setInView('elsewhere', true);
    wait(CUE_DELAY_MS);
    expect(store.showing()).toBe('elsewhere');
  });

  /* A fold's bar goes in the update that finishes its effect: the mark is withdrawn, then offered again where it now hangs, already finished (issue #2480). */
  test('one withdrawn while it was up and offered again finished went with its effect: it stays gone, and the live one\'s shows', () => {
    const store = made();
    mark(store, 'live', at(0));
    const withdraw = mark(store, 'fold', at(1));
    wait(CUE_DELAY_MS);
    expect(store.showing()).toBe('fold');
    withdraw();
    mark(store, 'fold', over());
    expect(store.showing()).toBeNull();
    wait(CUE_DELAY_MS);
    expect(store.showing()).toBe('live');
    store.close('live');
    wait(CUE_DELAY_MS * 3);
    expect(store.showing()).toBeNull();
  });

  test('so does one whose mark was replaced by the finished one, with no withdrawal between', () => {
    const store = made();
    mark(store, 'fold', at(0));
    wait(CUE_DELAY_MS);
    mark(store, 'fold', over());
    wait(CUE_DELAY_MS * 3);
    expect(store.showing()).toBeNull();
  });

  test('one withdrawn while it was up and offered again with its effect still up has its turn again, and so if that effect then finishes before it', () => {
    const store = made();
    const withdraw = mark(store, 'fold', at(0));
    wait(CUE_DELAY_MS);
    withdraw();
    mark(store, 'fold', at(0));
    store.setPlace('fold', over());
    wait(CUE_DELAY_MS);
    expect(store.showing()).toBe('fold');
  });

  test('one that was up for an effect already finished, and only moved, has its turn again', () => {
    const store = made();
    const withdraw = mark(store, 'fold', over());
    wait(CUE_DELAY_MS);
    expect(store.showing()).toBe('fold');
    withdraw();
    mark(store, 'fold', over());
    wait(CUE_DELAY_MS);
    expect(store.showing()).toBe('fold');
  });

  test('only the same card on the same post is held to it: the card on another post, and another card on this one, have their turns', () => {
    for (const [card, pile] of [['fold', 'another'], ['smoke', 'post']] as const) {
      const store = made();
      const withdraw = mark(store, 'fold', at(0));
      wait(CUE_DELAY_MS);
      withdraw();
      mark(store, card, over(pile));
      wait(CUE_DELAY_MS);
      expect(store.showing(), `${card} on ${pile}`).toBe(card);
    }
  });

  test('one that is due again after its effect is up again is not held to the end before it', () => {
    const store = made();
    mark(store, 'fold', at(0));
    wait(CUE_DELAY_MS);
    mark(store, 'fold', over());
    mark(store, 'fold', at(0));
    wait(CUE_DELAY_MS);
    expect(store.showing()).toBe('fold');
  });

  test('one that went with its effect is due again if the effect is up again', () => {
    const store = made();
    mark(store, 'smoke', at(0));
    wait(CUE_DELAY_MS);
    store.setPlace('smoke', over());
    store.setPlace('smoke', at(0));
    wait(CUE_DELAY_MS);
    expect(store.showing()).toBe('smoke');
  });

  test('one that went with its effect is due again when the effect is up again at the same rank, as an opened cover is', () => {
    const store = made();
    mark(store, 'cover', at(-1));
    wait(CUE_DELAY_MS);
    store.setPlace('cover', over());
    expect(store.showing()).toBeNull();
    store.setPlace('cover', at(-1));
    wait(CUE_DELAY_MS);
    expect(store.showing()).toBe('cover');
  });

  test('one that only moved in its pile while it was up, and whose effect finished once it was out of view, still has its turn', () => {
    const store = made();
    mark(store, 'smoke', at(0));
    wait(CUE_DELAY_MS);
    store.setPlace('smoke', at(1));
    store.setInView('smoke', false);
    store.setPlace('smoke', over());
    store.setInView('smoke', true);
    wait(CUE_DELAY_MS);
    expect(store.showing()).toBe('smoke');
  });

  test.each(['told of its new place', 'offered again'])('an effect up again and finished before its tip shows waits behind the live ones, as any does: the mark is %s', (how) => {
    const store = made();
    mark(store, 'smoke', at(0));
    wait(CUE_DELAY_MS);
    store.setPlace('smoke', over());
    if (how === 'offered again') mark(store, 'smoke', at(0)); else store.setPlace('smoke', at(0));
    wait(CUE_DELAY_MS - 100);
    expect(store.showing()).toBeNull();
    store.setPlace('smoke', over());
    wait(100);
    expect(store.showing()).toBe('smoke');
  });

  test('one that finished before its tip was up still has it after the live ones\', and one that is only not drawn keeps the tip that is up', () => {
    const store = made();
    mark(store, 'live', at(0)); mark(store, 'smoke', at(1));
    wait(CUE_DELAY_MS - 100);
    store.setPlace('smoke', over());
    wait(100);
    expect(store.showing()).toBe('live');
    store.close('live');
    wait(CUE_DELAY_MS);
    expect(store.showing()).toBe('smoke');

    const other = made();
    mark(other, 'fold', at(1));
    wait(CUE_DELAY_MS);
    other.setPlace('fold', at(-1));
    expect(other.showing()).toBe('fold');
  });

  test('the place of an id that is not registered is nothing', () => {
    const store = made();
    expect(() => store.setPlace('gone', at(0))).not.toThrow();
    wait(CUE_DELAY_MS);
    expect(store.showing()).toBeNull();
  });
});

const KEYS = ['wall', 'splat', 'smoke', 'drape', 'telly', 'hatch', 'folder'] as const;
const instance = { ...testInstance, cards: [...testInstance.cards, ...KEYS.map((key) => ({ ...testInstance.cards[0]!, key, name: key, stack: 3, drawsEffect: { cleared: (state: unknown) => (state as { clean?: unknown } | null)?.clean === true } }))] };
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
  /** A post wearing `kinds`, played in that order, in view; `over` does something to the plays (their ids, in that order) before the page is read. */
  async function pile(kinds: readonly (typeof KEYS)[number][], ui: readonly CardUi[] = cards, over: { readonly ends?: Readonly<Record<string, number>>; readonly clean?: readonly number[] } = {}) {
    const fake = buildWorld(undefined, instance);
    const me = fake.seed.account('me');
    const mine = fake.seed.character(me, 'Pipewrench', 'heel');
    const other = fake.seed.account('other');
    const spritey = fake.seed.character(other, 'Spritey', 'face');
    const { thread } = fake.seed.thread('general', spritey, 'A thread', 'post 1');
    const post = fake.seed.post(thread, spritey, 'post 2');
    const plays = kinds.map((k) => { fake.clock.advance(60_000); const ends = over.ends?.[k]; return fake.seed.card(spritey, post, k, { message: '', ...(ends === undefined ? {} : { ends: new Date(fake.now() + ends).toISOString() }) }); });
    /** The post's author clears a play for every reader. */
    const clear = (i: number) => act(async () => { fake.signInAs(other); expect((await fake.saveEffect(plays[i]!, spritey, { clean: true })).ok).toBe(true); fake.signInAs(me); });
    for (const i of over.clean ?? []) await clear(i);
    fake.signInAs(me);
    renderIn(fake, <LoadedThread thread={thread} />, { path: `/t/${thread}`, instance, cards: ui, rowOrder: ORDER });
    const article = await screen.findByRole('article', { name: /^Post 2 /u });
    await waitFor(() => expect(view.watched().length).toBeGreaterThan(0));
    await soon(25);
    view.show();
    /** A play that arrives while the page is open. */
    const land = (kind: string) => act(async () => { fake.seed.cards(me, { [kind]: 1 }); expect((await fake.playCard(kind, mine, post, {}, '')).ok).toBe(true); });
    /** Time passes, for the server's clock and the page's timers together. */
    const pass = async (ms: number) => { fake.clock.advance(ms); await soon(ms); };
    /** An admin ends a play. */
    const reverse = (i: number) => act(async () => { fake.seed.admin(me); expect((await fake.reverseCard(plays[i]!)).ok).toBe(true); });
    return { land, article, clear, pass, reverse };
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

  test('a fold\'s own tip goes when an admin ends the fold, and does not come back on the post that has none (#2480)', async () => {
    const { reverse } = await pile(['folder']);
    await shows('folder');
    await reverse(0);
    await waitFor(() => expect(screen.queryByText('the fold')).toBeNull());
    /* The row the mark hangs from now is in view, as the browser says of a thing newly watched. */
    view.show();
    await none('the fold is over');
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

  describe('an effect that is over', () => {
    test('one its author cleared for everyone is behind a live one it was played over', async () => {
      await pile(['splat', 'smoke'], cards, { clean: [1] });
      await shows('splat');
      await userEvent.click(screen.getByRole('button', { name: 'Close tip' }));
      await shows('smoke');
    });

    test('one whose time has passed is behind a live one, and is ahead of it until then', async () => {
      await pile(['splat', 'smoke'], cards, { ends: { smoke: -1000 } });
      await shows('splat');
      cleanup();
      await pile(['splat', 'smoke'], cards, { ends: { smoke: 3_600_000 } });
      await shows('smoke');
    });

    test('a tip that is up goes when the author clears its effect for everyone, and the live one\'s comes the delay after (#2450)', async () => {
      const { clear } = await pile(['splat', 'smoke']);
      await shows('smoke');
      await clear(1);
      await soon(100);
      expect(tip()).toBeNull();
      await soon(CUE_DELAY_MS / 2);
      expect(tip()).toBeNull();
      await shows('splat');
      await userEvent.click(screen.getByRole('button', { name: 'Close tip' }));
      await none('the smoke is gone, and its tip went with it');
    });

    test('a tip that is up goes when its effect\'s time passes, and the live one\'s comes (#2450)', async () => {
      const { pass } = await pile(['splat', 'smoke'], cards, { ends: { smoke: 20_000 } });
      await shows('smoke');
      await pass(9_000);
      expect(tip()).toBe('Clear the smoke!');
      /* Its end falls within this wait, and the live one's delay does not run out in it. */
      for (let ms = 0; ms < 12_000 && tip() === 'Clear the smoke!'; ms += 500) await pass(500);
      expect(tip()).toBeNull();
      await shows('splat');
    });

    test('the tip of an opened cover, which stays up though the cover is drawn no more, goes when the cover is cleared for everyone (#2450)', async () => {
      const { clear } = await pile(['splat', 'hatch']);
      await shows('hatch');
      await press('open hatch');
      await soon(200);
      expect(tip()).toBe('Clear the hatch!');
      await clear(1);
      await soon(100);
      expect(tip()).toBeNull();
      await shows('splat');
    });

    test('a kind with one play still up keeps its place', async () => {
      await pile(['splat', 'smoke', 'smoke'], cards, { clean: [1] });
      await shows('smoke');
    });
  });

  describe('a strip too narrow for every mark', () => {
    /** The page's width, as the marks ask for it: a phone's until `widen`. */
    let widen: () => Promise<void>;
    beforeEach(() => {
      let phone = true;
      const heard = new Set<() => void>();
      vi.stubGlobal('matchMedia', (media: string) => ({
        get matches() { return phone && media.includes('max-width: 40em'); }, media,
        addEventListener: (_: string, l: () => void) => { heard.add(l); }, removeEventListener: (_: string, l: () => void) => { heard.delete(l); }, addListener: () => {}, removeListener: () => {},
      }) as unknown as MediaQueryList);
      widen = () => act(async () => { phone = false; for (const l of [...heard]) l(); });
    });
    const more = () => document.querySelector<HTMLElement>('article .kb-mark-more')!;
    /** The mark the tip stands at: the one its slot comes right after. */
    const at = () => document.querySelector('[data-kb-cue-slot]')?.previousElementSibling ?? null;
    const closeLens = async () => {
      await userEvent.click(screen.getByRole('button', { name: 'Close' }));
      for (let ms = 0; ms < 1000 && document.querySelector('[role="tab"]'); ms += 50) await soon(50);
      expect(document.querySelector('[role="tab"]')).toBeNull();
    };
    /* The newest of three is billed first, so the outermost is played before the two that take the strip's places. */
    const FOLDED = ['telly', 'wall', 'drape'] as const;

    test('the tip of a cover folded into "+N" stands at "+N", which it describes; then the next cover\'s, then the effect\'s', async () => {
      await pile(FOLDED);
      expect(document.querySelector('.kb-mark[data-kb-card="telly"]')).toBeNull();
      expect(more()).not.toHaveAttribute('data-kb-cued');
      await shows('telly');
      expect(at()).toBe(more());
      expect(more()).toHaveAttribute('data-kb-cued', '');
      expect(more()).toHaveAccessibleDescription('Clear the telly!');
      await press('open telly');
      expect(more()).not.toHaveAttribute('data-kb-cued');
      expect(more()).not.toHaveAttribute('aria-describedby');
      await shows('drape');
      expect(at()).toHaveAttribute('data-kb-card', 'drape');
      await userEvent.click(screen.getByRole('button', { name: 'Close tip' }));
      await press('open drape');
      await shows('wall');
      expect(at()).toHaveAttribute('data-kb-card', 'wall');
    });

    test('the tip at "+N" goes when its effect is cleared for everyone, and the next one\'s comes (#2450)', async () => {
      const { clear } = await pile(['smoke', 'wall', 'splat']);
      await shows('smoke');
      expect(at()).toBe(more());
      await clear(0);
      await soon(100);
      expect(tip()).toBeNull();
      expect(more()).not.toHaveAttribute('data-kb-cued');
      await shows('splat');
    });

    test('closed at "+N" it gives focus back there, and does not come again at the mark', async () => {
      await pile(FOLDED);
      await shows('telly');
      await userEvent.click(screen.getByRole('button', { name: 'Close tip' }));
      expect(more()).toHaveFocus();
      await none('it was closed');
      await widen();
      expect(document.querySelector('.kb-mark[data-kb-card="telly"]')).not.toBeNull();
      await none('it was closed at "+N"');
    });

    test('when the strip widens the tip stands at the mark', async () => {
      await pile(FOLDED);
      await shows('telly');
      await widen();
      act(() => { view.show(); });
      await shows('telly');
      expect(at()).toHaveAttribute('data-kb-card', 'telly');
    });

    test('pressing "+N" ends the tip at it, as pressing a mark does, though the Lens opens on another card', async () => {
      await pile(['telly', 'drape', 'wall', 'splat']);
      await shows('telly');
      await userEvent.click(more());
      expect(screen.getByRole('tab', { selected: true })).toHaveAccessibleName(/drape/u);
      expect(tip()).toBeNull();
      await closeLens();
      await none('the Lens was opened from the tip\'s mark');
      await press('open telly');
      await none('the Lens opened on the drape, whose cue is ended with it');
    });

    test('a Lens opened from another mark sets the tip at "+N" aside until it closes', async () => {
      await pile(FOLDED);
      await shows('telly');
      await userEvent.click(document.querySelector('.kb-mark[data-kb-card="wall"]')!);
      expect(tip()).toBeNull();
      expect(more()).not.toHaveAttribute('data-kb-cued');
      await closeLens();
      expect(tip()).toBe('Clear the telly!');
    });
  });
});
