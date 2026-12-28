/**
 * Acceptance, Task 6: the form of a rewind card offers the moments (docs/plans/2026-12-22-time-machine-moments-plan.md). The form is drawn on its own,
 * over a post and its plays. The cards are the engine's own test cards.
 */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createFake } from '../data/fake.ts';
import { renderIn, testInstance } from '../test-world.tsx';
import * as lensWords from './lens-words.ts';
import { PlayForm } from './PlayForm.tsx';
import { createPlays } from './plays.ts';

const momentWords = (kind: 'first' | 'edit' | 'play', date: string, card?: string): string | undefined =>
  (lensWords as unknown as { momentWords?: (k: 'first' | 'edit' | 'play', d: string, c?: string) => string }).momentWords?.(kind, date, card);

const MINUTE = 60_000;
type Rules = (typeof testInstance.cards)[number];
const rules = (key: string, name: string, extra: Partial<Rules> = {}): Rules => ({
  key, name, alignment: 'salty', rarity: 'common', reaches: ['post'], playPrice: () => 0,
  validateConfig: (c) => ({ ok: true, value: c ?? {} }), canApply: () => ({ ok: true, value: undefined }), ...extra,
});
const instance = {
  ...testInstance,
  cards: [rules('brief', 'Brief', { lasts: { unit: 'minute', count: 10 } }), rules('note', 'Note'), rules('clock', 'Clock', { rarity: 'rare', lasts: { unit: 'day', count: 1 }, rewind: { upTo: 'rare' } })],
};
const art = { color: '#ffd23f', ink: '#1a1300', canvas: '', mark: '', credit: 'Test' };
const cards = ['brief', 'note', 'clock'].map((key) => ({ key, art, summary: `${key}.`, lasts: () => 'Until it ends', effect: () => `${key}.` }));

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
  document.documentElement.setAttribute('data-kb-motion', 'reduce');
});
afterEach(() => { cleanup(); document.documentElement.removeAttribute('data-kb-motion'); vi.restoreAllMocks(); });

/** Ana's post: `brief` lands (and has worn off since), the post is edited, `note` lands. Bo has the Clock. */
async function world() {
  const fake = createFake({ instance });
  const ana = fake.seed.account('ana');
  const bo = fake.seed.account('bo');
  const anaFace = fake.seed.character(ana, 'Ana Face', 'face');
  const boFace = fake.seed.character(bo, 'Bo Face', 'face');
  const { act: post } = fake.seed.thread('general', anaFace, 'Hello', 'The first words.');
  fake.seed.cards(bo, { clock: 3 });
  fake.seed.wallet(bo, 500);
  const wait = (minutes: number) => { fake.clock.advance(minutes * MINUTE); };
  wait(3);
  const brief = fake.seed.card(boFace, post, 'brief', { message: '', ends: new Date(fake.clock.now() + 10 * MINUTE).toISOString() });
  wait(2);
  fake.signInAs(ana);
  expect((await fake.edit(post, anaFace, 'The second words.')).ok).toBe(true);
  const edit = (await fake.history(post)).at(-1)!.id;
  wait(2);
  const note = fake.seed.card(boFace, post, 'note', { message: '' });
  wait(20);
  fake.signInAs(bo);
  return { fake, post, ana, bo, anaFace, boFace, brief, edit, note };
}
type World = Awaited<ReturnType<typeof world>>;

/* The page hands the form its target; `change` is the page handing it a newer one. */
let change: (target: Target) => void = () => {};
type Target = ComponentProps<typeof PlayForm>['target'];
function Page({ first }: { first: Target }) {
  const [target, setTarget] = useState(first);
  change = setTarget;
  return <PlayForm card="clock" target={target} onClose={() => {}} onPlayed={() => {}} />;
}

async function open(w: World) {
  const post = (await w.fake.act(w.post))!;
  const plays = createPlays();
  plays.add((await w.fake.postPlays([w.post])).plays);
  const target: Target = { post, title: 'Hello', author: 'Ana Face', to: `/t/${post.thread}`, plays, know: async () => {} };
  renderIn(w.fake, <Page first={target} />, { path: `/t/${post.thread}`, instance, cards, settings: { cardEconomy: (await w.fake.settings()).cardEconomy } });
  return { dialog: await screen.findByRole('dialog', { name: 'Clock' }), plays, target };
}
const form = async (w: World) => (await open(w)).dialog;
const group = async (dialog: HTMLElement) => within(dialog).findByRole('radiogroup', { name: 'Rewind to' });
const labelOf = (radio: HTMLElement) => (radio as HTMLInputElement).labels![0]!.textContent!;
const radios = async (dialog: HTMLElement) => within(await group(dialog)).getAllByRole('radio');
const playButton = (dialog: HTMLElement) => within(dialog).findByRole('button', { name: 'Play as Bo Face' });

describe('momentWords', () => {
  test.each([
    ['first', undefined, 'As first posted, Oct 29, 5:02 AM'],
    ['edit', undefined, 'Edit of Oct 29, 5:02 AM'],
    ['play', 'Graffiti', 'When Graffiti landed, Oct 29, 5:02 AM'],
  ] as const)('names a moment of the kind %s', (kind, card, words) => {
    expect(momentWords(kind, 'Oct 29, 5:02 AM', card)).toBe(words);
  });
});

describe('the form of a rewind card', () => {
  const NAMES = [/^As first posted, .+[AP]M$/u, /^When Brief landed, .+[AP]M$/u, /^Edit of .+[AP]M$/u, /^When Note landed, .+[AP]M$/u];

  test('offers one choice for each moment, each named for what it is, with its time', async () => {
    const w = await world();
    const offered = await radios(await form(w));
    expect(offered.map(labelOf)).toEqual(NAMES.map((n) => expect.stringMatching(n)));
    const times = (await w.fake.rewindPoints(w.post)).map((m) => new Date(m.at).toLocaleString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/\s/gu, ' '));
    offered.forEach((radio, i) => expect(labelOf(radio).replace(/\s/gu, ' ')).toContain(times[i]!));
  });

  test('keeps the order the moments come in', async () => {
    const w = await world();
    const moments = await w.fake.rewindPoints(w.post);
    vi.spyOn(w.fake, 'rewindPoints').mockResolvedValue([...moments].reverse());
    const offered = await radios(await form(w));
    expect(offered.map(labelOf)).toEqual([...NAMES].reverse().map((n) => expect.stringMatching(n)));
  });

  test('has a version’s first words beneath its choice, and nothing beneath a landing’s', async () => {
    const w = await world();
    const [first, brief, edit, note] = await radios(await form(w));
    expect(first).toHaveAccessibleDescription('The first words.');
    expect(edit).toHaveAccessibleDescription('The second words.');
    for (const landing of [brief, note]) expect(landing).not.toHaveAttribute('aria-describedby');
  });

  test('plays with the landing chosen, and the post then shows that moment', async () => {
    const w = await world();
    const dialog = await form(w);
    const [, brief] = await radios(dialog);
    const play = vi.spyOn(w.fake, 'playCard');
    await userEvent.click(brief!.closest('label')!);
    const button = await playButton(dialog);
    await waitFor(() => expect(button).toBeEnabled());
    await userEvent.click(button);
    await waitFor(() => expect(play).toHaveBeenCalled());
    expect(play.mock.calls[0]![3]).toEqual({ to: w.brief });
    const answer = await play.mock.results[0]!.value;
    expect(answer).toMatchObject({ ok: true });
    const view = (await w.fake.rewindView((answer as { value: { id: string } }).value.id))!;
    expect(view.at).toBe((await w.fake.act(w.brief))!.createdAt);
    expect(view.version.currentPayload.body).toBe('The first words.');
  });

  test('with no moment it says there is nothing to rewind, and Play stays off', async () => {
    const w = await world();
    vi.spyOn(w.fake, 'rewindPoints').mockResolvedValue([]);
    const dialog = await form(w);
    expect(await within(dialog).findByText('Nothing to rewind on this post')).toBeInTheDocument();
    expect(within(dialog).queryByRole('radio')).toBeNull();
    expect(await playButton(dialog)).toBeDisabled();
  });

  test('where the moments cannot be read an alert says so, nothing is offered and the server’s text is not shown', async () => {
    const w = await world();
    vi.spyOn(w.fake, 'rewindPoints').mockRejectedValue(new Error('PGRST-secret: server text'));
    const dialog = await form(w);
    await waitFor(() => expect(within(dialog).getByRole('alert')).toHaveTextContent('The moments could not be loaded, so none can be offered. Close this and try again.'));
    expect(within(dialog).queryByRole('radio')).toBeNull();
    expect(dialog).not.toHaveTextContent(/PGRST-secret|server text/u);
    expect(await playButton(dialog)).toBeDisabled();
  });

  test('where only the History cannot be read, the moments are offered with no first words', async () => {
    const w = await world();
    vi.spyOn(w.fake, 'history').mockRejectedValue(new Error('PGRST-secret: server text'));
    const offered = await radios(await form(w));
    expect(offered.map(labelOf)).toEqual(NAMES.map((n) => expect.stringMatching(n)));
    for (const radio of offered) expect(radio).not.toHaveAttribute('aria-describedby');
  });
});

describe('a change while the form is open', () => {
  type Opened = Awaited<ReturnType<typeof open>>;
  const CHANGES: readonly (readonly [string, (w: World, o: Opened) => Promise<void>])[] = [
    ['an edit of the post', async (w, o) => {
      w.fake.signInAs(w.ana);
      expect((await w.fake.edit(w.post, w.anaFace, 'The third words.')).ok).toBe(true);
      w.fake.signInAs(w.bo);
      const edited = (await w.fake.act(w.post))!;
      await act(async () => { change({ ...o.target, post: edited }); });
    }],
    ['a card landing on the post', async (w, o) => {
      w.fake.seed.card(w.boFace, w.post, 'note', { message: '' });
      const read = (await w.fake.postPlays([w.post])).plays;
      await act(async () => { o.plays.add(read); });
    }],
    ['a card on the post ending', async (w, o) => {
      w.fake.seed.cardEnd(w.note);
      const read = (await w.fake.postPlays([w.post])).plays;
      await act(async () => { o.plays.add(read); });
    }],
  ];

  test.each(CHANGES)('%s has the moments read again, and a choice no longer offered is let go', async (_what, happen) => {
    const w = await world();
    const moments = await w.fake.rewindPoints(w.post);
    const read = vi.spyOn(w.fake, 'rewindPoints').mockResolvedValue(moments);
    const opened = await open(w);
    const [, chosen] = await radios(opened.dialog);
    await userEvent.click(chosen!.closest('label')!);
    const button = await playButton(opened.dialog);
    await waitFor(() => expect(button).toBeEnabled());
    read.mockResolvedValue(moments.filter((_, i) => i !== 1));
    await happen(w, opened);
    await waitFor(async () => expect(await radios(opened.dialog)).toHaveLength(moments.length - 1));
    for (const radio of await radios(opened.dialog)) expect(radio).not.toBeChecked();
    expect(await playButton(opened.dialog)).toBeDisabled();
  });
});
