/**
 * Acceptance (docs/plans/2027-01-01-deplatformer-plan.md, Task 4): what the engine gives a cover. The cards are test cards that cover the row, draw on the post or
 * reach it from its thread; each records what it is given. The new fields are read through a local type, so the file type-checks before the build too.
 */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createFake } from '../data/fake.ts';
import { renderIn, testInstance, type WorldOptions } from '../test-world.tsx';
import { ThreadScreen } from './Thread.tsx';

const MINUTE = 60_000;
type Rules = (typeof testInstance.cards)[number];
type CardUi = NonNullable<WorldOptions['cards']>[number];
type EffectProps = ComponentProps<NonNullable<CardUi['Effect']>>;
type CoverProps = ComponentProps<NonNullable<CardUi['Cover']>>;
type RowCover = CoverProps['cover'];
type Deck = NonNullable<EffectProps['reactions']>;
type Play = CoverProps['plays'][number];
interface Given { readonly reactions?: Deck; readonly wearing?: readonly Play[]; readonly moment?: boolean }

const rules = (key: string, name: string, extra: Partial<Rules> = {}): Rules => ({
  key, name, alignment: 'salty', rarity: 'common', reaches: ['post'], playPrice: () => 0,
  validateConfig: (c) => ({ ok: true, value: c ?? {} }), canApply: () => ({ ok: true, value: undefined }), lasts: { unit: 'day', count: 1 }, ...extra,
});
const KEYS = ['lid', 'jar', 'mark', 'note', 'far', 'hat', 'glow', 'clock'];
const instance = {
  ...testInstance,
  cards: [
    rules('lid', 'Lid', { stack: 3 }), rules('jar', 'Jar'), rules('mark', 'Mark'), rules('note', 'Note'), rules('far', 'Far', { reaches: ['thread'] }),
    rules('hat', 'Hat', { reaches: ['character'] }), rules('glow', 'Glow', { reaches: ['thread'], keeps: true }),
    rules('clock', 'Clock', { rarity: 'rare', lasts: { unit: 'minute', count: 30 }, rewind: { upTo: 'rare' } }),
  ],
};

/* What each cover was handed at its latest draw, by post, card and whether it stands in a moment; and what each card's effect was handed. */
const covers = new Map<string, CoverProps>();
const rows = new Map<string, RowCover>();
const effects = new Map<string, EffectProps>();
const Cover = (p: CoverProps) => {
  const card = p.plays[0]!.card;
  covers.set(`${p.post}:${card}:${p.moment ? 'moment' : 'live'}`, p);
  return <div data-lid={card}><button type="button" onClick={p.cover.open}>open {card}</button></div>;
};
const Effect = (key: string) => function Wrap(p: EffectProps) {
  effects.set(key, p);
  if (p.cover) rows.set(p.post.id, p.cover);
  return <div data-kb-wrap={key}>{p.children}</div>;
};
const art = { color: '#ffd23f', ink: '#1a1300', canvas: '', mark: '', credit: 'Test' };
const ui = (key: string, extra: Partial<CardUi> = {}): CardUi => ({ key, art, summary: 'x', lasts: () => 'Until it ends', effect: () => `${key}.`, Effect: Effect(key), ...extra });
const cards: CardUi[] = [ui('lid', { coversRow: true, Cover }), ui('jar', { coversRow: true, Cover }), ui('mark'), ui('note'), ui('far'), ui('hat'), ui('glow'), ui('clock')];

beforeEach(() => {
  covers.clear(); rows.clear(); effects.clear();
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
  document.documentElement.setAttribute('data-kb-motion', 'reduce');
});
afterEach(() => { cleanup(); vi.useRealTimers(); document.documentElement.removeAttribute('data-kb-motion'); vi.restoreAllMocks(); });

/** Ana's post in a thread, with Bo and Cy to read and play. */
function world() {
  const fake = createFake({ instance });
  const ana = fake.seed.account('ana');
  const bo = fake.seed.account('bo');
  const cy = fake.seed.account('cy');
  const anaFace = fake.seed.character(ana, 'Ana Face', 'face');
  const boFace = fake.seed.character(bo, 'Bo Face', 'face');
  const cyFace = fake.seed.character(cy, 'Cy Face', 'face');
  const { thread, act: post } = fake.seed.thread('general', anaFace, 'Hello', 'The first words.');
  const wait = (minutes: number) => { fake.clock.advance(minutes * MINUTE); };
  const play = (card: string, options: { readonly ends?: string; readonly on?: string } = {}) => {
    wait(1);
    return fake.seed.card(boFace, options.on ?? post, card, { message: '', ...(options.ends ? { ends: options.ends } : {}) });
  };
  return { fake, thread, post, ana, bo, cy, anaFace, boFace, cyFace, wait, play };
}
type World = ReturnType<typeof world>;

async function open(w: World, account: string = w.cy, thread: string = w.thread) {
  w.fake.signInAs(account);
  const doc = (await w.fake.threadPage(thread, {}, 20, KEYS))!;
  const view = renderIn(w.fake, <ThreadScreen thread={thread} doc={doc} />, { path: `/t/${thread}`, instance, cards });
  await screen.findByRole('article', { name: /^Post 1 /u });
  return view;
}
const first = () => screen.getByRole('article', { name: /^Post 1 /u });

const coverOf = (post: string, card = 'lid', when: 'live' | 'moment' = 'live') => covers.get(`${post}:${card}:${when}`);
const given = (post: string, card = 'lid', when: 'live' | 'moment' = 'live') => coverOf(post, card, when) as Given | undefined;
/** The live cover's deck once the reader's character has loaded (`canReact`). */
async function deckOf(post: string, card = 'lid') {
  await waitFor(() => expect(given(post, card)?.reactions?.canReact, 'the cover is handed a deck the reader can press').toBe(true));
  return () => given(post, card)!.reactions!;
}
const advance = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };

describe('the reactions a cover is given', () => {
  test('a press of a free kind is held, waits as the row\'s own does, and then the server has that one reaction', async () => {
    const w = world();
    w.play('lid');
    await open(w);
    const deck = await deckOf(w.post);
    const sent = vi.spyOn(w.fake, 'react');
    vi.useFakeTimers();
    let answer = '';
    act(() => { answer = deck().press('fire'); });
    expect(answer).toBe('held');
    expect(deck().pending.map((p) => p.kind)).toEqual(['fire']);
    await advance(4000);
    expect(sent).not.toHaveBeenCalled();
    await advance(2000);
    expect(sent).toHaveBeenCalledTimes(1);
    expect(sent.mock.calls[0]![0]).toBe(w.post);
    expect(sent.mock.calls[0]![2]).toBe('fire');
    vi.useRealTimers();
    await waitFor(() => expect(deck().own.map((r) => r.kind)).toEqual(['fire']));
    expect(deck().pending).toEqual([]);
  });

  test('an undo in that time sends nothing', async () => {
    const w = world();
    w.play('lid');
    await open(w);
    const deck = await deckOf(w.post);
    const sent = vi.spyOn(w.fake, 'react');
    vi.useFakeTimers();
    act(() => { deck().press('tomato'); });
    expect(deck().pending.map((p) => p.kind)).toEqual(['tomato']);
    await advance(2000);
    act(() => { deck().undo('tomato'); });
    expect(deck().pending).toEqual([]);
    await advance(20_000);
    expect(sent).not.toHaveBeenCalled();
    expect(deck().own).toEqual([]);
  });

  test('on a post of the reader\'s own it cannot react', async () => {
    const w = world();
    /* A second post, by another, shows when the reader's character has loaded. */
    const other = w.fake.seed.post(w.thread, w.boFace, 'Bo says.');
    w.play('lid');
    w.play('lid', { on: other });
    await open(w, w.ana);
    await deckOf(other);
    expect(given(w.post)?.reactions).toBeDefined();
    expect(given(w.post)!.reactions!.canReact).toBe(false);
  });

  test('none in the ORIGIN box of a thread spun from the post, though the post\'s own thread gives one', async () => {
    const w = world();
    w.play('lid');
    await open(w);
    await deckOf(w.post);
    cleanup();
    covers.clear();
    w.fake.signInAs(w.cy);
    const spun = await w.fake.spin(w.post, w.cyFace, 'Spun', 'Spun from it.');
    if (!spun.ok) throw new Error(`the spin was refused: ${spun.error}`);
    const view = await open(w, w.cy, spun.value.thread.id);
    await waitFor(() => expect(view.container.querySelector('.kb-origin .kb-row-cover [data-lid="lid"]')).not.toBeNull());
    expect(coverOf(w.post)).toBeDefined();
    expect(given(w.post)!.reactions).toBeUndefined();
  });

  test('none in a moment, though the live cover has one', async () => {
    const w = world();
    w.play('lid');
    await open(w);
    await deckOf(w.post);
    await userEvent.click(within(first()).getByRole('button', { name: 'open lid' }));
    await userEvent.click(within(first()).getByRole('button', { name: /^Lid, /u }));
    await userEvent.click(await within(screen.getByRole('dialog', { name: 'Cards on this post' })).findByRole('button', { name: 'As it landed' }));
    await waitFor(() => expect(coverOf(w.post, 'lid', 'moment')).toBeDefined());
    expect(given(w.post, 'lid', 'moment')!.reactions).toBeUndefined();
  });

  test('none for a cover a rewind brought back, though a live cover has one', async () => {
    const live = world();
    live.play('lid');
    await open(live);
    await deckOf(live.post);
    cleanup();
    covers.clear();

    const w = world();
    w.fake.seed.cards(w.bo, { clock: 3 });
    const edit = async (words: string) => { w.fake.signInAs(w.ana); expect((await w.fake.edit(w.post, w.anaFace, words)).ok).toBe(true); return (await w.fake.history(w.post)).at(-1)!; };
    w.play('lid', { ends: new Date(w.fake.clock.now() + 10 * MINUTE).toISOString() });
    w.wait(3);
    const point = await edit('The second words.');
    w.wait(1);
    await edit('The third words.');
    w.wait(12);
    w.fake.signInAs(w.bo);
    const played = await w.fake.playCard('clock', w.boFace, w.post, { to: point.id }, '');
    if (!played.ok) throw new Error(`the rewind was refused: ${played.error}`);
    w.wait(1);
    await open(w);
    await waitFor(() => expect(coverOf(w.post, 'lid', 'moment')).toBeDefined());
    expect(given(w.post, 'lid', 'moment')!.reactions).toBeUndefined();
  });
});

const wearing = (post: string, card = 'lid') => given(post, card)?.wearing;
const ids = (plays: readonly Play[] | undefined) => plays?.map((p) => p.id).sort();
async function worn(post: string, expected: readonly string[]) {
  await waitFor(() => expect(ids(wearing(post))).toEqual([...expected].sort()));
  return wearing(post)!;
}

describe('what a cover is told the post wears', () => {
  test('with nothing else on the post it is an empty list', async () => {
    const w = world();
    w.play('lid');
    await open(w);
    await waitFor(() => expect(coverOf(w.post)).toBeDefined());
    expect(wearing(w.post)).toEqual([]);
  });

  test('the post\'s other live plays, and none of the cover\'s own card', async () => {
    const w = world();
    w.play('lid');
    const mark = w.play('mark');
    w.play('lid');
    const note = w.play('note');
    await open(w);
    const plays = await worn(w.post, [mark, note]);
    expect(plays.map((p) => p.card).sort()).toEqual(['mark', 'note']);
    expect(plays.every((p) => p.reach === undefined)).toBe(true);
  });

  test('a play that an admin has ended is not in it', async () => {
    const w = world();
    const boss = w.fake.seed.account('boss', { admin: true });
    w.play('lid');
    const mark = w.play('mark');
    const note = w.play('note');
    w.wait(1);
    w.fake.signInAs(boss);
    expect((await w.fake.reverseCard(note)).ok).toBe(true);
    await open(w);
    await worn(w.post, [mark]);
  });

  test('a play whose end has passed is not in it', async () => {
    const w = world();
    w.play('lid');
    w.play('mark', { ends: new Date(w.fake.clock.now() + 5 * MINUTE).toISOString() });
    const note = w.play('note');
    w.wait(10);
    await open(w);
    await worn(w.post, [note]);
  });

  test('another card that covers the row is in it', async () => {
    const w = world();
    const jar = w.play('jar');
    const mark = w.play('mark');
    w.play('lid');
    await open(w);
    await worn(w.post, [jar, mark]);
  });

  test('they are in the order the post has them', async () => {
    const w = world();
    const note = w.play('note');
    w.play('lid');
    const mark = w.play('mark');
    const jar = w.play('jar');
    const last = w.play('lid');
    await open(w);
    await waitFor(() => expect(coverOf(w.post)?.plays.map((p) => p.id)).toContain(last));
    await worn(w.post, [note, mark, jar]);
    expect(wearing(w.post)!.map((p) => p.id)).toEqual([note, mark, jar]);
  });

  test('a card set face down is not in it', async () => {
    const w = world();
    w.play('lid');
    const mark = w.play('mark');
    w.wait(1);
    w.fake.seed.set(w.anaFace, w.post, 'note');
    await open(w);
    await worn(w.post, [mark]);
  });

  test('a play that falls on the post from its thread is in it, carrying its reach', async () => {
    const w = world();
    w.play('lid');
    w.wait(1);
    const far = w.fake.seed.reach(w.boFace, 'thread', w.thread, 'far');
    await open(w);
    const plays = await worn(w.post, [far]);
    expect(plays[0]!.reach).toBe('thread');
  });

  test('a play on the post\'s author is in it, and one on another character is not', async () => {
    const w = world();
    w.play('lid');
    w.wait(1);
    const other = w.fake.seed.post(w.thread, w.boFace, 'Bo says.');
    const hat = w.fake.seed.reach(w.boFace, 'character', w.anaFace, 'hat', { post: w.post });
    w.fake.seed.reach(w.boFace, 'character', w.boFace, 'hat', { post: other });
    await open(w);
    const plays = await worn(w.post, [hat]);
    expect(plays[0]!.reach).toBe('character');
  });

  test('a play beyond the post that has worn off is in it where its card keeps, and not where it does not', async () => {
    const w = world();
    const ends = w.fake.clock.now() + 60 * MINUTE;
    const glow = w.fake.seed.reach(w.boFace, 'thread', w.thread, 'glow', { ends });
    w.fake.seed.reach(w.boFace, 'thread', w.thread, 'far', { ends });
    w.wait(1);
    const kept = w.fake.seed.post(w.thread, w.anaFace, 'Written while it was up.');
    w.play('lid', { on: kept });
    w.wait(120);
    await open(w);
    await worn(kept, [glow]);
  });

  test('a moment\'s are the moment\'s: a card played after it is in the live list and not in the moment\'s', async () => {
    const w = world();
    const early = w.play('mark');
    w.play('lid');
    w.wait(5);
    const late = w.play('note');
    await open(w);
    await worn(w.post, [early, late]);
    await userEvent.click(within(first()).getByRole('button', { name: 'open lid' }));
    await userEvent.click(within(first()).getByRole('button', { name: /^Lid, /u }));
    await userEvent.click(await within(screen.getByRole('dialog', { name: 'Cards on this post' })).findByRole('button', { name: 'As it landed' }));
    await waitFor(() => expect(coverOf(w.post, 'lid', 'moment')).toBeDefined());
    expect(ids(given(w.post, 'lid', 'moment')!.wearing)).toEqual([early]);
  });
});

describe('shutting covers again', () => {
  /** A post under two covering cards, `lid` outside `jar`, both opened; `encore` is the row's, as an effect of a covering card holds it. */
  async function opened() {
    const w = world();
    const jar = w.play('jar');
    const lid = w.play('lid');
    await open(w);
    const drawn = () => first().querySelector('.kb-row-cover [data-lid]')?.getAttribute('data-lid') ?? null;
    await waitFor(() => expect(drawn()).toBe('lid'));
    await userEvent.click(within(first()).getByRole('button', { name: 'open lid' }));
    await waitFor(() => expect(drawn()).toBe('jar'));
    await userEvent.click(within(first()).getByRole('button', { name: 'open jar' }));
    await waitFor(() => expect(drawn()).toBeNull());
    const encore = (play?: string) => { act(() => { (rows.get(w.post)!.encore as (play?: string) => void)(play); }); };
    return { w, lid, jar, drawn, encore };
  }

  test('with the under play\'s id that one is drawn again, and the outer one stays open', async () => {
    const { jar, drawn, encore } = await opened();
    encore(jar);
    await waitFor(() => expect(drawn()).toBe('jar'));
    await userEvent.click(within(first()).getByRole('button', { name: 'open jar' }));
    await waitFor(() => expect(drawn()).toBeNull());
  });

  test('with the outer play\'s id that one is drawn again, and the under one stays open', async () => {
    const { lid, drawn, encore } = await opened();
    encore(lid);
    await waitFor(() => expect(drawn()).toBe('lid'));
    await userEvent.click(within(first()).getByRole('button', { name: 'open lid' }));
    await waitFor(() => expect(drawn()).toBeNull());
  });

  test('with no id both are shut again [holds]', async () => {
    const { drawn, encore } = await opened();
    encore();
    await waitFor(() => expect(drawn()).toBe('lid'));
    await userEvent.click(within(first()).getByRole('button', { name: 'open lid' }));
    await waitFor(() => expect(drawn()).toBe('jar'));
  });
});

describe('a card without a cover', () => {
  test('is given neither the reactions nor what the post wears [holds]', async () => {
    const w = world();
    w.play('mark');
    w.play('note');
    await open(w);
    await waitFor(() => expect(effects.get('mark')).toBeDefined());
    const got = effects.get('mark') as unknown as Given;
    expect(got.reactions).toBeUndefined();
    expect(got.wearing).toBeUndefined();
  });
});
