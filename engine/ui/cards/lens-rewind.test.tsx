/**
 * The Lens of a rewind play, and the moment picker of its play form (Time Machine design, 4.5 and 4.1): a "Return to present" tile beside "As it landed" that swaps the post's body between
 * the rewound words and the present, the line that counts the cards hidden until it ends, and a radio group of the moments the server offers. The cards are the engine's own test cards.
 */
import { act, render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, onTestFinished, test, vi } from 'vitest';
import { landsOn, ok, type CardRules } from '../../rules/cards.ts';
import type { Instance } from '../../rules/types.ts';
import { dayAndTime } from '../characters/format.ts';
import { createFake } from '../data/fake.ts';
import { LoadedThread } from '../loaded.tsx';
import { renderIn, testInstance } from '../test-world.tsx';
import { spanMs } from '../../rules/cards.ts';
import { rewindConfig } from '../../rules/rewind.ts';
import { RewindPoints } from './RewindPoints.tsx';
import { createPlays } from './plays.ts';
import type { Act, RewindMoment } from '../data/api.ts';
import { Frame } from '../frame/Frame.tsx';
import { hudKey } from '../player.tsx';
import type { CardUi } from './types.ts';

const MINUTE = 60_000;
const base = { playPrice: () => 0, validateConfig: (c: unknown) => ok(c ?? {}) };
const plain = (key: string, name: string): CardRules => ({ ...base, key, name, alignment: 'salty', rarity: 'common', reaches: ['post'], canApply: (t, e, _config, now) => landsOn({ key, reaches: ['post'] }, t, e, now) });
const clock: CardRules = { ...plain('clock', 'Clock'), alignment: 'sweet', rarity: 'rare', lasts: { unit: 'day', count: 1 }, rewind: { upTo: 'rare' }, validateConfig: rewindConfig } as CardRules;
const wide: CardRules = { ...plain('wide', 'Wide'), reaches: ['thread'], lasts: { unit: 'day', count: 1 }, canApply: (t, e, _config, now) => landsOn({ key: 'wide', reaches: ['thread'] }, t, e, now) } as CardRules;
const timed: CardRules = { ...plain('timed', 'Timed'), lasts: { unit: 'day', count: 1 } } as CardRules;
const instance: Instance = { ...testInstance, cards: [plain('early', 'Early'), plain('late', 'Late'), clock, wide, timed] };
const art = { color: '#ffd23f', ink: '#1a1300', canvas: '', mark: '', credit: 'Test' };
const cards: CardUi[] = ['early', 'late', 'clock', 'wide', 'timed'].map((key) => ({ key, art, lasts: () => 'Until it ends', effect: () => `${key}.`, summary: `${key}.`, Effect: ({ children }) => <div data-kb-wrap={key}>{children}</div> }));

class Observer { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } }
beforeEach(() => {
  vi.stubGlobal('IntersectionObserver', Observer);
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
  document.documentElement.setAttribute('data-kb-motion', 'reduce');
});
afterEach(() => { document.documentElement.removeAttribute('data-kb-motion'); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

/** Ana's post, edited after the grace, with `early` before the point, `late` and a second `early` after it; Bo plays the Clock at the first words when `rewound`. */
async function world(rewound = true, edited = true, after: readonly string[] = ['late', 'early'], wideMs: number | null = null) {
  const fake = createFake({ instance });
  const ana = fake.seed.account('ana');
  const bo = fake.seed.account('bo');
  const anaFace = fake.seed.character(ana, 'Ana Face', 'face');
  const boFace = fake.seed.character(bo, 'Bo Face', 'face');
  const { thread, act: opener } = fake.seed.thread('general', anaFace, 'Hello', 'The first words.');
  fake.seed.cards(bo, { clock: 3 });
  fake.seed.wallet(bo, 500);
  localStorage.setItem(hudKey(bo), boFace);
  fake.clock.advance(MINUTE);
  fake.seed.card(boFace, opener, 'early', { message: '' });
  fake.clock.advance(2 * MINUTE);
  fake.signInAs(ana);
  if (edited) await fake.edit(opener, anaFace, 'The second words.');
  fake.clock.advance(MINUTE);
  for (const key of after) fake.seed.card(boFace, opener, key, { message: '' });
  if (wideMs !== null) fake.seed.reach(boFace, 'thread', thread, 'wide', { ends: fake.clock.now() + wideMs, message: '' });
  fake.clock.advance(MINUTE);
  fake.signInAs(bo);
  const rewind = rewound ? await fake.playCard('clock', boFace, opener, { to: opener }, '') : null;
  return { fake, thread, opener, boFace, rewind, ana, anaFace, bo };
}
type World = Awaited<ReturnType<typeof world>>;
const open = (w: Pick<World, 'fake'>, thread: string) => renderIn(w.fake, <LoadedThread thread={thread} />, { path: `/t/${thread}`, instance, cards });
const post1 = () => screen.findByRole('article', { name: /^Post 1 /u });
const lens = () => screen.getByRole('dialog', { name: 'Cards on this post' });
const clockLens = async () => {
  await userEvent.click(await within(await post1()).findByRole('button', { name: /^Clock, 1 play/u }));
};

describe('the Lens of a rewind play', () => {
  test('Return to present is a tile beside As it landed, on the rewind play alone', async () => {
    const w = await world();
    open(w, w.thread);
    await clockLens();
    expect(within(lens()).getByRole('button', { name: 'As it landed' })).toBeInTheDocument();
    expect(await within(lens()).findByRole('button', { name: 'Return to present' })).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(within(await post1()).getByRole('button', { name: /^Early, /u }));
    await waitFor(() => expect(within(lens()).getByRole('tab', { name: 'Early', selected: true })).toBeInTheDocument());
    await waitFor(() => expect(within(lens()).getAllByRole('button', { name: 'As it landed' }).length).toBeGreaterThan(0));
    expect(within(lens()).queryByRole('button', { name: 'Return to present' })).toBeNull();
  });

  test('toggles the body between the rewound words and the present, framed "The present" without the rewind\'s own effect', async () => {
    const w = await world();
    open(w, w.thread);
    const post = await post1();
    await waitFor(() => expect(post).toHaveTextContent('The first words.'));
    await clockLens();
    const tile = within(lens()).getByRole('button', { name: 'Return to present' });
    expect(tile).toHaveClass('kb-kit-tile', 'kb-glass-lit');
    await userEvent.click(tile);
    expect(tile).toHaveAttribute('aria-pressed', 'true');
    /* The group is the plate (docs/plans/2026-12-19-moment-plate-design.md, 2.1): it holds the label and the way back, and the post holds the words and the effects. */
    const plate = await within(post).findByRole('group', { name: 'The present' });
    expect(plate).toHaveClass('kb-moment-plate');
    expect(within(post).getByText('The second words.')).toBeInTheDocument();
    expect(post).not.toHaveTextContent('The first words.');
    const wraps = [...post.querySelectorAll('[data-kb-wrap]')].map((e) => e.getAttribute('data-kb-wrap')).sort();
    expect(wraps).toEqual(['early', 'late']);
    /* Pressed again, the rewind is back. */
    await userEvent.click(tile);
    expect(tile).toHaveAttribute('aria-pressed', 'false');
    expect(within(post).queryByRole('group', { name: 'The present' })).toBeNull();
    expect(post).toHaveTextContent('The first words.');
    /* The frame's own press goes back too. */
    await userEvent.click(tile);
    await userEvent.click(within(await within(post).findByRole('group', { name: 'The present' })).getByRole('button', { name: 'Back to the rewind' }));
    expect(post).toHaveTextContent('The first words.');
  });

  test('As it landed takes the one shown view from the present', async () => {
    const w = await world();
    open(w, w.thread);
    await clockLens();
    const row = lens().querySelector<HTMLElement>('[data-kb-play]')!;
    const tile = within(row).getByRole('button', { name: 'Return to present' });
    await userEvent.click(tile);
    await userEvent.click(within(row).getByRole('button', { name: 'As it landed' }));
    await waitFor(() => expect(within(row).getByRole('button', { name: 'As it landed' })).toHaveAttribute('aria-pressed', 'true'));
    expect(tile).toHaveAttribute('aria-pressed', 'false');
    expect(within(await post1()).queryByRole('group', { name: 'The present' })).toBeNull();
  });

  test('says how many later cards are hidden until it ends, in both forms', async () => {
    const w = await world();
    open(w, w.thread);
    await clockLens();
    expect(await within(lens()).findByText('2 later cards hidden until it ends')).toBeInTheDocument();
  });

  test('says "1 later card" for one', async () => {
    const w = await world(true, true, ['late']);
    open(w, w.thread);
    await clockLens();
    expect(await within(lens()).findByText('1 later card hidden until it ends')).toBeInTheDocument();
  });

  test('counts a thread play the rewind hides too: one on the post and one on the thread are two', async () => {
    const w = await world(true, true, ['late'], 86_400_000);
    open(w, w.thread);
    await clockLens();
    expect(await within(lens()).findByText('2 later cards hidden until it ends')).toBeInTheDocument();
  });

  test('drops a hidden play from the count when its time ends, with no reopening', async () => {
    const w = await world(true, true, ['late'], 10 * MINUTE);
    vi.useFakeTimers({ shouldAdvanceTime: true, now: w.fake.clock.now() });
    onTestFinished(() => { vi.useRealTimers(); });
    open(w, w.thread);
    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(await within(await post1()).findByRole('button', { name: /^Clock, 1 play/u }));
    expect(await within(lens()).findByText('2 later cards hidden until it ends')).toBeInTheDocument();
    await act(async () => { w.fake.clock.advance(11 * MINUTE); vi.advanceTimersByTime(11 * MINUTE); });
    expect(await within(lens()).findByText('1 later card hidden until it ends')).toBeInTheDocument();
  });

  test('no line where nothing is hidden', async () => {
    const w = await world(true, true, []);
    open(w, w.thread);
    await clockLens();
    expect(within(lens()).queryByText(/later cards? hidden/u)).toBeNull();
  });
});

describe('a tab under a live rewind', () => {
  test('under a live rewind a tab\'s spent look follows the plays the Lens lists, though its mark is spent', async () => {
    const fake = createFake({ instance });
    const ana = fake.seed.account('ana');
    const bo = fake.seed.account('bo');
    const anaFace = fake.seed.character(ana, 'Ana Face', 'face');
    const boFace = fake.seed.character(bo, 'Bo Face', 'face');
    const { thread, act: opener } = fake.seed.thread('general', anaFace, 'Hello', 'The first words.');
    fake.seed.cards(bo, { clock: 3 });
    fake.seed.wallet(bo, 500);
    localStorage.setItem(hudKey(bo), boFace);
    fake.clock.advance(3 * MINUTE);
    fake.signInAs(ana);
    const edit = fake.seed.edit(opener, anaFace, 'The second words.');
    /* A live play after the point and before the rewind: the rewind hides it, and the Lens still lists it. */
    fake.clock.advance(MINUTE);
    fake.seed.card(boFace, opener, 'timed', { message: '' });
    fake.clock.advance(MINUTE);
    fake.signInAs(bo);
    expect((await fake.playCard('clock', boFace, opener, { to: edit }, '')).ok).toBe(true);
    /* A play after the rewind, whose time has run out: the one play the post shows of its kind, so the mark is spent. */
    fake.clock.advance(MINUTE);
    fake.seed.card(boFace, opener, 'timed', { message: '', ends: new Date(fake.clock.now() - 3_600_000).toISOString() });
    renderIn(fake, <LoadedThread thread={thread} />, { path: `/t/${thread}`, instance, cards });
    const mark = await within(await post1()).findByRole('button', { name: /^Timed, 1 play/u });
    expect(mark).toHaveAttribute('data-kb-spent', 'true');
    await userEvent.click(mark);
    const tab = within(lens()).getByRole('tab', { name: /^Timed/u });
    /* The tab follows the Lens's own list, which holds the hidden live play too: not spent. */
    expect(tab).not.toHaveAttribute('data-kb-spent');
    expect(tab.getAttribute('aria-describedby') === null ? '' : document.getElementById(tab.getAttribute('aria-describedby')!)!.textContent).not.toMatch(/, (all )?ended/u);
    expect(tab.textContent).not.toMatch(/, (all )?ended/u);
  });
});

describe('the moment picker of a rewind card', () => {
  /** The Clock armed from Bo's hand and pressed on post 1 (Ana's), the form open. */
  async function form(w: World) {
    renderIn(w.fake, <Frame><LoadedThread thread={w.thread} /></Frame>, { path: `/t/${w.thread}`, instance, cards, settings: { cardEconomy: (await w.fake.settings()).cardEconomy } });
    await post1();
    await userEvent.click(await screen.findByRole('button', { name: /^Hand, \d postcards?/u }));
    await userEvent.click(await within(screen.getByRole('dialog', { name: 'Your hand' })).findByRole('button', { name: /^Clock, /u }));
    await userEvent.click(await screen.findByRole('button', { name: 'Play Clock on post 1' }));
    return screen.findByRole('dialog', { name: 'Clock' });
  }
  const fresh = (edited: boolean) => world(false, edited, edited ? undefined : []);

  const labelOf = (r: HTMLElement) => (r as HTMLInputElement).labels![0]!.textContent!;

  test('offers each moment as a radio under "Rewind to", with a version\'s words beneath, and plays with the one picked', async () => {
    const w = await fresh(true);
    const dialog = await form(w);
    const group = await within(dialog).findByRole('radiogroup', { name: 'Rewind to' });
    /* The glass's Choice, kept a radiogroup as on main, the moments one to a row. */
    expect(group).toHaveClass('kb-glass-choice');
    expect(group).toHaveAttribute('data-kb-direction', 'down');
    const radios = within(group).getAllByRole('radio');
    expect(radios.map(labelOf)).toEqual([expect.stringMatching(/^When Early landed, /u), expect.stringMatching(/^As first posted, /u), expect.stringMatching(/^Edit of /u)]);
    expect(group).toHaveTextContent('The first words.');
    /* A moment with words is described by them; one with none has no description at all, not an empty one. */
    const described = radios.map((r) => r.getAttribute('aria-describedby'));
    expect(described.filter((d) => d !== null)).toHaveLength(2);
    for (const d of described) if (d !== null) expect(document.getElementById(d)!.textContent).not.toBe('');
    const play = within(dialog).getByRole('button', { name: /^Play as / });
    expect(play).toBeDisabled();
    await userEvent.click(radios[1]!.closest('label')!);
    await waitFor(() => expect(play).toBeEnabled());
    const spy = vi.spyOn(w.fake, 'playCard');
    await userEvent.click(play);
    await waitFor(() => expect(spy).toHaveBeenCalled());
    expect(spy.mock.calls[0]![3]).toEqual({ to: w.opener });
  });

  test('with no point to offer it says so, and the play button stays off', async () => {
    const w = await fresh(false);
    const dialog = await form(w);
    expect(await within(dialog).findByText('Nothing to rewind on this post')).toBeInTheDocument();
    expect(within(dialog).queryByRole('radiogroup')).toBeNull();
    expect(within(dialog).getByRole('button', { name: /^Play as / })).toBeDisabled();
  });

  test('each radio is named by its label alone, with the version\'s words as its description, still visible', async () => {
    const w = await fresh(true);
    const dialog = await form(w);
    const first = (await within(dialog).findAllByRole('radio'))[1]!;
    expect(first).toHaveAccessibleName(/^As first posted, [^]*[AP]M$/u);
    expect(first).toHaveAccessibleDescription('The first words.');
    expect(within(dialog).getByText('The first words.')).toBeVisible();
  });

  test('focus is inside the form when it opens, and an arrow key moves the pick, which plays with exactly { to }', async () => {
    const w = await fresh(true);
    const dialog = await form(w);
    expect(dialog.contains(document.activeElement)).toBe(true);
    const [, one, two] = (await within(dialog).findAllByRole('radio')) as HTMLInputElement[];
    one!.focus();
    await userEvent.click(one!.closest('label')!);
    await userEvent.keyboard('{ArrowDown}');
    expect(two).toBeChecked();
    expect(one).not.toBeChecked();
    const edit = (await w.fake.history(w.opener))[1]!;
    const spy = vi.spyOn(w.fake, 'playCard');
    await userEvent.click(within(dialog).getByRole('button', { name: /^Play as / }));
    await waitFor(() => expect(spy).toHaveBeenCalled());
    expect(spy.mock.calls[0]![3]).toStrictEqual({ to: edit.id });
  });

  test('names the moments with their exact dates in the reader\'s zone, each date and its time held together so no line breaks inside them (#2529)', async () => {
    const held = (at: string) => dayAndTime(at).replace(/\s/gu, '\u00a0');
    const w = await fresh(true);
    const dialog = await form(w);
    const [post, edit] = await w.fake.history(w.opener);
    const [early] = await w.fake.rewindPoints(w.opener);
    const grace = spanMs((await w.fake.settings()).editGrace);
    const labels = (await within(dialog).findAllByRole('radio')).map(labelOf);
    expect(labels).toEqual([`When Early landed, ${held(early!.at)}`, `As first posted, ${held(new Date(Date.parse(post!.createdAt) + grace).toISOString())}`, `Edit of ${held(edit!.createdAt)}`]);
  });
});

describe('RewindPoints on its own', () => {
  const FAILED = 'The moments could not be loaded, so none can be offered. Close this and try again.';
  /** The post and its plays are read before a test stubs a read, so only the picker's own reads are stubbed. */
  async function prior(w: World) {
    const [post] = await w.fake.history(w.opener);
    return { post: post!, read: await w.fake.postPlays([w.opener]) };
  }
  async function host(w: World, { post, read }: Awaited<ReturnType<typeof prior>>) {
    const store = createPlays();
    store.add(read.plays);
    function Host() {
      const [config, setConfig] = useState<Readonly<Record<string, unknown>> | undefined>(undefined);
      const [shown, setShown] = useState<Act>(post);
      return (
        <>
          <RewindPoints post={shown} plays={store} held={{ current: false }} config={config} onChange={setConfig} />
          <output data-config>{JSON.stringify(config ?? null)}</output>
          <button type="button" onClick={() => setShown({ ...shown, editedAt: '2026-01-01T00:00:00.000Z' })}>bump</button>
          <button type="button" onClick={() => setShown({ ...shown, id: 'another-post' })}>other</button>
        </>
      );
    }
    renderIn(w.fake, <Host />, { path: '/', instance, cards });
    return { store, read };
  }
  const configured = () => document.querySelector('[data-config]')!.textContent;
  const bump = () => userEvent.click(screen.getByRole('button', { name: 'bump' }));
  const pick = async (n: number) => { await userEvent.click((await screen.findAllByRole('radio'))[n]!.closest('label')!); };
  const first = (act: string): RewindMoment => ({ act, at: '2026-01-01T00:00:00.000Z', kind: 'first', card: null });

  /** The edited post's world, its moments read before they are stubbed. */
  async function stubbed() {
    const w = await world(false, true);
    const held = await prior(w);
    const moments = await w.fake.rewindPoints(w.opener);
    return { w, held, moments, read: vi.spyOn(w.fake, 'rewindPoints').mockResolvedValue(moments) };
  }

  test('says the moments are loading, busy, while the read has not answered', async () => {
    const { w, held, read } = await stubbed();
    read.mockReturnValue(new Promise(() => {}));
    await host(w, held);
    const status = await screen.findByText('Loading the moments.');
    expect(status.closest('.kb-reading')).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByRole('radio')).toBeNull();
  });

  test('says the moments could not be loaded when the first read fails', async () => {
    const { w, held, read } = await stubbed();
    read.mockRejectedValue(new Error('down'));
    await host(w, held);
    expect(await screen.findByRole('alert')).toHaveTextContent(FAILED);
    expect(screen.queryByRole('radio')).toBeNull();
  });

  test('Try again after a failed read reads the moments again, and what lands takes focus', async () => {
    const { w, held, moments, read } = await stubbed();
    read.mockRejectedValueOnce(new Error('down')).mockResolvedValue(moments);
    await host(w, held);
    const again = await screen.findByRole('button', { name: 'Try again' });
    again.focus();
    await userEvent.click(again);
    expect(await screen.findAllByRole('radio')).toHaveLength(3);
    expect(screen.queryByRole('alert')).toBeNull();
    await waitFor(() => expect(document.activeElement).toHaveClass('kb-reading'));
  });

  test('Try again waits as a busy button, the sentence gone, while the moments are read', async () => {
    const { w, held, read } = await stubbed();
    read.mockRejectedValueOnce(new Error('down')).mockReturnValue(new Promise(() => {}));
    await host(w, held);
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(screen.getByRole('button', { name: 'Try again' })).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByText(FAILED)).toBeNull();
  });

  test('a re-read that fails says so and lets the choice go', async () => {
    const { w, held, read } = await stubbed();
    await host(w, held);
    await pick(1);
    expect(configured()).toBe(JSON.stringify({ to: w.opener }));
    read.mockRejectedValue(new Error('down'));
    await bump();
    expect(await screen.findByRole('alert')).toHaveTextContent(FAILED);
    await waitFor(() => expect(configured()).toBe('{}'));
  });

  test('the list and the choice stay while a re-read of the same post is out', async () => {
    const { w, held, read } = await stubbed();
    await host(w, held);
    await pick(1);
    read.mockReturnValue(new Promise(() => {}));
    await bump();
    await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    expect(screen.getAllByRole('radio')[1]).toBeChecked();
    expect(screen.queryByText('Loading the moments.')).toBeNull();
    expect(configured()).toBe(JSON.stringify({ to: w.opener }));
  });

  test('another post never shows the old post\'s moments', async () => {
    const { w, held, read } = await stubbed();
    await host(w, held);
    await screen.findAllByRole('radio');
    read.mockReturnValue(new Promise(() => {}));
    await userEvent.click(screen.getByRole('button', { name: 'other' }));
    expect(screen.queryByRole('radio')).toBeNull();
    expect(await screen.findByText('Loading the moments.')).toBeInTheDocument();
  });

  test('a stale answer that arrives after a newer one is ignored', async () => {
    const { w, held, moments, read } = await stubbed();
    let late: (m: readonly RewindMoment[]) => void = () => {};
    read.mockReturnValueOnce(new Promise((done) => { late = done; }));
    await host(w, held);
    await bump();
    expect(await screen.findAllByRole('radio')).toHaveLength(moments.length);
    await act(async () => { late([first(w.opener)]); });
    expect(screen.getAllByRole('radio')).toHaveLength(moments.length);
  });

  test('a read that fails after a newer one answered is ignored', async () => {
    const { w, held, moments, read } = await stubbed();
    let fail: (e: Error) => void = () => {};
    read.mockReturnValueOnce(new Promise((_, no) => { fail = no; }));
    await host(w, held);
    await bump();
    expect(await screen.findAllByRole('radio')).toHaveLength(moments.length);
    await act(async () => { fail(new Error('down')); });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getAllByRole('radio')).toHaveLength(moments.length);
  });

  test('with nothing picked, an answer changes nothing in the form', async () => {
    const { w, held } = await stubbed();
    await host(w, held);
    await screen.findAllByRole('radio');
    /* The answer's effects have run, not only its list drawn. */
    await act(async () => { await new Promise((done) => { setTimeout(done, 0); }); });
    expect(configured()).toBe('null');
  });

  test('a moment the newest answer does not hold is let go', async () => {
    const { w, held, read } = await stubbed();
    const { store } = await host(w, held);
    await pick(1);
    read.mockResolvedValue([]);
    act(() => { store.setEnded([held.read.plays.find((a) => a.payload.card === 'late')!.id]); });
    await waitFor(() => expect(configured()).toBe('{}'));
    expect(screen.getByText('Nothing to rewind on this post')).toBeInTheDocument();
  });

  test('a play\'s time running out has the moments read again, with no change to the store', async () => {
    const w = await world(false, true, []);
    w.fake.seed.card(w.boFace, w.opener, 'timed', { message: '', ends: new Date(w.fake.clock.now() + 10 * MINUTE).toISOString() });
    const held = await prior(w);
    const read = vi.spyOn(w.fake, 'rewindPoints').mockResolvedValue([]);
    vi.useFakeTimers({ shouldAdvanceTime: true, now: w.fake.clock.now() });
    onTestFinished(() => { vi.useRealTimers(); });
    await host(w, held);
    expect(await screen.findByText('Nothing to rewind on this post')).toBeInTheDocument();
    expect(read).toHaveBeenCalledTimes(1);
    await act(async () => { w.fake.clock.advance(11 * MINUTE); vi.advanceTimersByTime(11 * MINUTE); });
    await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
  });

  test('a sprung back\'s lockout running out has the moments read again, with no change to the store', async () => {
    const w = await world(false, true, []);
    const { post, read: held } = await prior(w);
    const at = new Date(w.fake.clock.now()).toISOString();
    const until = new Date(w.fake.clock.now() + 10 * MINUTE).toISOString();
    const set: Act = { ...post, id: 'set-1', kind: 'set', targetActId: w.opener, createdAt: at, payload: {} };
    const spring: Act = { ...set, id: 'spring-1', kind: 'spring', payload: { card: 'late', trigger: 'cast', did: 'lockedOut', until, set: 'set-1', by: 'other' } };
    const read = vi.spyOn(w.fake, 'rewindPoints').mockResolvedValue([]);
    vi.useFakeTimers({ shouldAdvanceTime: true, now: w.fake.clock.now() });
    onTestFinished(() => { vi.useRealTimers(); });
    const { store } = await host(w, { post, read: { ...held, plays: [set, spring] } });
    expect(store.get(w.opener).plays[0]!.revealed?.until).toBe(until);
    expect(await screen.findByText('Nothing to rewind on this post')).toBeInTheDocument();
    expect(read).toHaveBeenCalledTimes(1);
    await act(async () => { w.fake.clock.advance(11 * MINUTE); vi.advanceTimersByTime(11 * MINUTE); });
    await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
  });

  test('an admin ending a play whose time had already run out has the moments read again', async () => {
    const w = await world(false, true, []);
    const worn = w.fake.seed.card(w.boFace, w.opener, 'timed', { message: '', ends: new Date(w.fake.clock.now() + MINUTE).toISOString() });
    w.fake.clock.advance(5 * MINUTE);
    const held = await prior(w);
    const read = vi.spyOn(w.fake, 'rewindPoints');
    const { store } = await host(w, held);
    await screen.findByRole('radio', { name: /^When Timed landed, /u });
    expect(read).toHaveBeenCalledTimes(1);
    w.fake.seed.cardEnd(worn);
    act(() => { store.setEnded([worn]); });
    await waitFor(() => expect(screen.queryByRole('radio', { name: /^When Timed landed, /u })).toBeNull());
    expect(read).toHaveBeenCalledTimes(2);
  });

  test('a landing of a card no list holds is named by its key', async () => {
    const { w, held, read } = await stubbed();
    read.mockResolvedValue([{ act: 'x', at: '2026-01-01T00:00:00.000Z', kind: 'play', card: 'gone' }]);
    await host(w, held);
    expect(await screen.findByRole('radio')).toHaveAccessibleName(/^When gone landed, /u);
  });

  test('a version whose words are not shown is offered with no description at all, not an empty one', async () => {
    const { w, held, read } = await stubbed();
    const history = await w.fake.history(w.opener);
    vi.spyOn(w.fake, 'history').mockResolvedValue(history.map((v) => ({ ...v, payloadHidden: true })));
    read.mockResolvedValue([first(w.opener)]);
    await host(w, held);
    const radio = await screen.findByRole('radio');
    expect(radio).not.toHaveAttribute('aria-describedby');
    expect(radio.closest('.kb-glass-choice-option')!.querySelector('.kb-glass-choice-hint')).toBeNull();
  });

  test('where the History cannot be read, the moments are offered with no words', async () => {
    const { w, held, moments } = await stubbed();
    vi.spyOn(w.fake, 'history').mockRejectedValue(new Error('down'));
    await host(w, held);
    const radios = await screen.findAllByRole('radio');
    expect(radios).toHaveLength(moments.length);
    for (const r of radios) expect(r).not.toHaveAttribute('aria-describedby');
  });
});
