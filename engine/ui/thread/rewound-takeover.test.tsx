/**
 * The builder's own tests of a takeover drawn from a rewind's picture (docs/plans/2026-12-23-rewind-tape-plan.md, Task 3, and its Review focus), beside the laid ones (rewound-takeover.acceptance.test.tsx). `hold` and `grip` are test
 * takeovers that keep the last props they were handed; `clock` is the rewind.
 */
import { act, cleanup, renderHook, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useCallback, useEffect, type ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createFake } from '../data/fake.ts';
import { renderIn, testInstance, type WorldOptions } from '../test-world.tsx';
import { momentStore } from '../cards/Effects.tsx';
import { useLensStore } from '../cards/Lens.tsx';
import { StagedCtx } from '../staged.ts';
import { ThreadScreen } from './Thread.tsx';

/* Every `holdScreen` call an effect makes, as the real hook hands it on to the page's tips. */
const held: boolean[] = [];
vi.mock('../tips/Tips.tsx', async (original) => {
  const tips = await original<typeof import('../tips/Tips.tsx')>();
  return {
    ...tips,
    useHoldScreen: () => {
      const hold = tips.useHoldScreen();
      return useCallback((on: boolean) => { held.push(on); hold(on); }, [hold]);
    },
  };
});

const MINUTE = 60_000;
type Rules = (typeof testInstance.cards)[number];
type CardUi = NonNullable<WorldOptions['cards']>[number];
type EffectProps = ComponentProps<NonNullable<CardUi['Effect']>>;

const rules = (key: string, name: string, extra: Partial<Rules> = {}): Rules => ({
  key, name, alignment: 'salty', rarity: 'common', reaches: ['post'], playPrice: () => 0,
  validateConfig: (c) => ({ ok: true, value: c ?? {} }), canApply: () => ({ ok: true, value: undefined }), lasts: { unit: 'minute', count: 10 }, ...extra,
});
const KEYS = ['hold', 'grip', 'mask', 'lid', 'clock'];
const instance = {
  ...testInstance,
  cards: [rules('hold', 'Hold', { stack: 2 }), rules('grip', 'Grip'), rules('mask', 'Mask'), rules('lid', 'Lid'), rules('clock', 'Clock', { rarity: 'rare', lasts: { unit: 'minute', count: 30 }, rewind: { upTo: 'rare' } })],
};

const latest: Record<string, EffectProps> = {};
const Draws = (key: string, holds = false) => function Effect(p: EffectProps) {
  latest[key] = p;
  const { holdScreen } = p;
  useEffect(() => { if (holds) holdScreen(true); }, [holdScreen]);
  return <div data-kb-wrap={key} data-moment={p.moment === null ? 'live' : 'picture'}>{p.marks}{p.children}</div>;
};
const art = { color: '#ffd23f', ink: '#1a1300', canvas: '', mark: '', credit: 'Test' };
const ui = (key: string, Effect: CardUi['Effect'], extra: Partial<CardUi> = {}): CardUi => ({ key, art, summary: 'x', lasts: () => 'Until it ends', effect: () => `${key}.`, Effect, ...extra });
const cards: CardUi[] = [ui('hold', Draws('hold', true), { takeover: true }), ui('grip', Draws('grip'), { takeover: true }), ui('mask', Draws('mask')), ui('lid', Draws('lid'), { coversRow: true }), ui('clock', Draws('clock'))];

beforeEach(() => { held.length = 0; for (const k of KEYS) delete latest[k]; Element.prototype.scrollIntoView = vi.fn(); localStorage.clear(); document.documentElement.setAttribute('data-kb-motion', 'reduce'); });
afterEach(() => { cleanup(); document.documentElement.removeAttribute('data-kb-motion'); vi.restoreAllMocks(); });

/** Ana's post with `before` on it, edited, and rewound to the first edit; `after` played since. */
async function world(before: readonly string[], after: readonly string[] = []) {
  const fake = createFake({ instance });
  const ana = fake.seed.account('ana'), bo = fake.seed.account('bo'), cy = fake.seed.account('cy'), dee = fake.seed.account('dee'), boss = fake.seed.account('boss', { admin: true });
  const anaFace = fake.seed.character(ana, 'Ana Face', 'face'), boFace = fake.seed.character(bo, 'Bo Face', 'face'), deeFace = fake.seed.character(dee, 'Dee Face', 'face');
  const { thread, act: post } = fake.seed.thread('general', anaFace, 'Hello', 'The first words.');
  fake.seed.cards(bo, { clock: 3 });
  const wait = (minutes: number) => { fake.clock.advance(minutes * MINUTE); };
  const play = (card: string) => fake.seed.card(deeFace, post, card, { message: '', ends: new Date(fake.clock.now() + 24 * 60 * MINUTE).toISOString() });
  wait(1);
  const old = before.map(play);
  wait(3);
  fake.signInAs(ana);
  expect((await fake.edit(post, anaFace, 'The second words.')).ok).toBe(true);
  const point = (await fake.history(post)).at(-1)!;
  wait(1);
  expect((await fake.edit(post, anaFace, 'The third words.')).ok).toBe(true);
  wait(12);
  fake.signInAs(bo);
  const played = await fake.playCard('clock', boFace, post, { to: point.id }, '');
  if (!played.ok) throw new Error(`the rewind was refused: ${played.error}`);
  wait(1);
  const since = after.map(play);
  return { fake, thread, post, cy, boss, old, since, clock: played.value.id };
}
type World = Awaited<ReturnType<typeof world>>;

async function open(w: World, account: string = w.cy) {
  w.fake.signInAs(account);
  const doc = (await w.fake.threadPage(w.thread, {}, 20, KEYS))!;
  renderIn(w.fake, <ThreadScreen thread={w.thread} doc={doc} />, { path: `/t/${w.thread}`, instance, cards });
  return screen.findByRole('article', { name: /^Post 1 /u });
}
const boxes = (el: HTMLElement, key: string) => [...el.querySelectorAll<HTMLElement>(`[data-kb-wrap="${key}"]`)];
const pictured = (post: HTMLElement, key: string) => waitFor(() => {
  expect(boxes(post, key).map((b) => b.dataset.moment), `the ${key} drawn under the rewind`).toContain('picture');
});
const release = async (props: EffectProps, play: string) => {
  let answer!: Awaited<ReturnType<EffectProps['release']>>;
  await act(async () => { answer = await props.release(play); });
  return answer;
};

describe('a takeover drawn from a rewind’s picture', () => {
  test('holds the page’s tips back with its `holdScreen`', async () => {
    const w = await world(['hold']);
    const post = await open(w);
    await pictured(post, 'hold');
    await waitFor(() => expect(held).toContain(true));
  });

  test('stays around a moment shown from the Lens, the same element, and holds whoever it held', async () => {
    const w = await world(['hold'], ['mask']);
    const post = await open(w);
    await pictured(post, 'hold');
    await waitFor(() => expect(boxes(post, 'mask')).toHaveLength(1));
    const outer = boxes(post, 'hold')[0]!;
    await userEvent.click(within(post).getAllByRole('button', { name: /^Mask, /u })[0]!);
    await userEvent.click(await within(screen.getByRole('dialog', { name: 'Cards on this post' })).findByRole('button', { name: 'As it landed' }));
    await waitFor(() => expect(latest.mask!.moment).not.toBeNull());
    /* Of the picture's other cards none is drawn around the moment as well: the moment draws its own. */
    await waitFor(() => expect(boxes(post, 'mask')).toHaveLength(1));
    expect(boxes(post, 'hold')).toEqual([outer]);
    expect(outer.dataset.moment).toBe('picture');
  });

  test('a moment shown draws its own cover, and the picture’s is not drawn around it as well', async () => {
    const w = await world(['hold', 'lid', 'mask']);
    const post = await open(w);
    await pictured(post, 'lid');
    await userEvent.click(within(post).getAllByRole('button', { name: /^Mask, /u })[0]!);
    await userEvent.click(await within(screen.getByRole('dialog', { name: 'Cards on this post' })).findByRole('button', { name: 'As it landed' }));
    await waitFor(() => expect(latest.mask!.moment).not.toBeNull());
    await waitFor(() => expect(boxes(post, 'lid')).toHaveLength(1));
    expect(boxes(post, 'hold')).toHaveLength(1);
  });

  test('is inside one of the same card played since, which is told nothing of the picture’s', async () => {
    const w = await world(['hold'], ['hold']);
    const post = await open(w);
    await waitFor(() => expect(boxes(post, 'hold').map((b) => b.dataset.moment).sort()).toEqual(['live', 'picture']));
    const [inner, outer] = [boxes(post, 'hold').find((b) => b.dataset.moment === 'picture')!, boxes(post, 'hold').find((b) => b.dataset.moment === 'live')!];
    expect(outer.contains(inner)).toBe(true);
  });

  test('where the rewind was ended while the last release was being asked, the answer is the refusal, and the takeover is the live post’s again', async () => {
    const w = await world(['hold']);
    const post = await open(w);
    await pictured(post, 'hold');
    const picture = latest.hold!;
    /* An admin ends the rewind, and the box is checked before the page has read of it. */
    let answer: { readonly ok: boolean } | undefined;
    await act(async () => {
      w.fake.signInAs(w.boss);
      expect((await w.fake.reverseCard(w.clock)).ok).toBe(true);
      w.fake.signInAs(w.cy);
      answer = await picture.release(w.old[0]!);
    });
    expect(answer!.ok).toBe(false);
    await waitFor(() => expect(latest.hold!.moment).toBeNull());
    expect([...latest.hold!.released]).toEqual([]);
  });

  test('the answer says the play let go and when; on a staged page nothing is asked', async () => {
    const w = await world(['hold']);
    const asked = vi.spyOn(w.fake, 'releaseEffect');
    const post = await open(w);
    await pictured(post, 'hold');
    expect(await release(latest.hold!, w.old[0]!)).toEqual({ ok: true, value: { play: w.old[0], releasedAt: expect.stringMatching(/^\d{4}-/u) } });
    cleanup();
    asked.mockClear();
    delete latest.hold;
    w.fake.signInAs(w.boss);
    const doc = (await w.fake.threadPage(w.thread, {}, 20, KEYS))!;
    renderIn(w.fake, <StagedCtx.Provider value={true}><ThreadScreen thread={w.thread} doc={doc} /></StagedCtx.Provider>, { path: `/t/${w.thread}`, instance, cards });
    await waitFor(() => expect(latest.hold?.moment).toBeTruthy());
    expect((await release(latest.hold!, w.old[0]!)).ok).toBe(false);
    expect(asked).not.toHaveBeenCalled();
  });

  test('a present kept by a Lens that left stays through another post’s Lens opened and closed, and goes by its own way back', () => {
    const { result: { current: store } } = renderHook(() => useLensStore());
    const lens = (owner: string) => ({ owner, card: 'clock' }) as unknown as Parameters<typeof store.toggle>[0];
    act(() => { store.toggle(lens('a')); store.showPresent('play-a'); store.leave(); });
    expect(store.get()).toBeNull();
    expect(store.present()).toBe('play-a');
    act(() => { store.toggle(lens('b')); });
    act(() => { store.toggle(lens('c')); });
    act(() => { store.close(); });
    expect(store.present(), 'nobody pressed anything about it').toBe('play-a');
    act(() => { store.showPresent(null); });
    expect(store.present()).toBeNull();
    /* Another post's present takes the place of one that is shown. */
    act(() => { store.showPresent('play-a'); store.showPresent('play-b'); });
    expect(store.present()).toBe('play-b');
    act(() => { store.showPresent(null); });
    /* One shown since goes with its own Lens, as ever. */
    act(() => { store.toggle(lens('b')); store.showPresent('play-b'); store.close(); });
    expect(store.present()).toBeNull();
  });

  test('a second release of a rewind already let go asks nothing', async () => {
    const w = await world(['hold']);
    const asked = vi.spyOn(w.fake, 'releaseEffect');
    const post = await open(w);
    await pictured(post, 'hold');
    expect((await release(latest.hold!, w.old[0]!)).ok).toBe(true);
    expect((await release(latest.hold!, w.old[0]!)).ok).toBe(true);
    expect(asked.mock.calls).toEqual([[w.clock]]);
  });
});

describe('what a moment draws', () => {
  test('a rewind’s drawing of one picture is kept apart from a moment’s', async () => {
    const w = await world(['hold', 'mask']);
    w.fake.signInAs(w.cy);
    const moment = (await w.fake.rewindView(w.clock))!.picture!;
    const drawn = (rewind: boolean) => momentStore(moment, instance.cards, cards, rewind).get(moment.version.id).plays.map((p) => p.card).sort();
    expect(drawn(false)).toEqual(['mask']);
    expect(drawn(true)).toEqual(['hold', 'mask']);
    expect(drawn(false)).toEqual(['mask']);
  });
});
