/**
 * A rewind that lands live shows only under the landing's shut cover (issue #2380; docs/plans/2026-12-16-play-landing-design.md, section 2): the words, the "Last edited" line, the later cards
 * it hides (their effects, marks, row layer and loose reactions), what a quote takes and what the Lens says all change together, in a thread and in the ORIGIN box. Each is read on a real
 * thread over the fake, with the real host, while the card is in the air and again once the cover has shut. The cards are the engine's own test cards.
 */
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { landsOn, ok, type CardRules } from '../../rules/cards.ts';
import type { Instance } from '../../rules/types.ts';
import { landingBeats, SETTLE_CAP_MS } from '../cards/landing-beats.ts';
import type { CardUi } from '../cards/types.ts';
import { createFake } from '../data/fake.ts';
import { feelTokens } from '../glass/motion.ts';
import { LoadedThread } from '../loaded.tsx';
import { renderIn, testInstance } from '../test-world.tsx';

const MINUTE = 60_000;
const rules = (key: string, more: Partial<CardRules> = {}): CardRules => ({
  key, name: key[0]!.toUpperCase() + key.slice(1), alignment: 'salty', rarity: 'common', reaches: ['post'], lasts: { unit: 'day', count: 1 },
  playPrice: () => 0, validateConfig: (c) => ok(c ?? {}), canApply: (t, e, _c, now) => landsOn({ key, reaches: ['post'] }, t, e, now), ...more,
});
const instance: Instance = { ...testInstance, cards: [rules('early'), rules('late'), rules('fills'), rules('loose'), rules('clock', { alignment: 'sweet', rarity: 'rare', rewind: { upTo: 'rare' }, drawsEffect: {} } as Partial<CardRules>)] };
const art = { color: '#ffd23f', ink: '#1a1300', canvas: '', mark: '', credit: 'Test' };
const cardUi = (key: string, more: Partial<CardUi> = {}): CardUi => ({
  key, art, summary: 'x', lasts: () => 'Until it ends', effect: () => `${key}.`, Effect: ({ children }) => <div data-kb-wrap={key}>{children}</div>, ...more,
});
const cards: CardUi[] = [cardUi('early'), cardUi('late'), cardUi('fills', { fillsRow: true }), cardUi('loose', { drawsReactions: true }), cardUi('clock')];
const LOOSE = "This post's reactions are loose inside it.";
const FIRST = 'The first words.';
const SECOND = 'The second words.';

const layers = () => document.querySelectorAll('.kb-landing-layer, .kb-landing-flood').length;
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const shuts = () => pass(landingBeats('cover', feelTokens('smooth').pace).shutAt);

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, '', '/');
  Element.prototype.scrollIntoView = vi.fn();
  document.documentElement.setAttribute('data-kb-motion', 'full');
  /* jsdom has no Web Animations, and a browser without them draws no landing. */
  Element.prototype.animate = (() => ({ cancel: () => {}, effect: null, finished: Promise.resolve() })) as never;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  document.documentElement.removeAttribute('data-kb-motion');
  delete (Element.prototype as { animate?: unknown }).animate;
});

/** Ana's post, edited after the edit grace so its first version is a point. `early` is played before the point and each of `after` after it. Bo, who reads, holds the Clock. */
async function world(after: readonly string[] = ['late']) {
  const fake = createFake({ instance });
  const ana = fake.seed.account('ana');
  const bo = fake.seed.account('bo');
  const anaFace = fake.seed.character(ana, 'Ana Face', 'face');
  const boFace = fake.seed.character(bo, 'Bo Face', 'face');
  const { thread, act: opener } = fake.seed.thread('general', anaFace, 'Hello', FIRST);
  fake.seed.cards(bo, { clock: 3, early: 3 });
  fake.clock.advance(MINUTE);
  fake.seed.card(boFace, opener, 'early', { message: '' });
  fake.clock.advance(2 * MINUTE);
  fake.signInAs(ana);
  await fake.edit(opener, anaFace, SECOND);
  fake.clock.advance(MINUTE);
  for (const key of after) fake.seed.card(boFace, opener, key, { message: '' });
  fake.clock.advance(MINUTE);
  const spun = await fake.spin(opener, anaFace, 'About it', 'b');
  if (!spun.ok) throw new Error(spun.error);
  fake.signInAs(bo);
  vi.useFakeTimers({ shouldAdvanceTime: true, now: fake.clock.now() });
  return { fake, thread, spun: spun.value.thread.id, opener, boFace };
}
type World = Awaited<ReturnType<typeof world>>;
const post = () => document.getElementById('post-1')!;
const box = () => screen.getByRole('group', { name: 'Origin' });
const show = (w: World, thread = w.thread) => renderIn(w.fake, <LoadedThread thread={thread} />, { path: `/t/${thread}`, instance, cards });
async function open(w: World, thread = w.thread) {
  show(w, thread);
  await screen.findByRole('article', { name: /^Post 1 by /u });
  await pass(1_000);
  expect(layers()).toBe(0);
}
/** Bo's play arrives on the channel, and the read of its view, if it is a rewind, has answered. */
async function plays(w: World, key: string) {
  await act(async () => {
    const played = await w.fake.playCard(key, w.boFace, w.opener, key === 'clock' ? { to: w.opener } : {}, '');
    if (!played.ok) throw new Error(played.error);
  });
  await pass(0);
}
const wraps = (el: HTMLElement) => [...el.querySelectorAll('[data-kb-wrap]')].map((x) => x.getAttribute('data-kb-wrap')).sort();
const marks = (el: HTMLElement) => within(el).queryAllByRole('button', { name: /cards on this post\.$/u }).map((m) => m.getAttribute('aria-label')!.replace(/,.*$/u, '')).sort();

describe('while a rewind is in the air the post is as it was, and once the cover has shut it is as it is', () => {
  test('the words, the "Last edited" line, and the later card\'s effect and mark', async () => {
    const w = await world();
    await open(w);
    await plays(w, 'clock');
    expect(layers()).toBe(2);
    expect(post()).toHaveTextContent(SECOND);
    expect(post()).not.toHaveTextContent(FIRST);
    expect(post()).toHaveTextContent(/Last edited/u);
    expect(wraps(post())).toEqual(['early', 'late']);
    expect(marks(post())).toEqual(['Early', 'Late']);
    await shuts();
    expect(layers()).toBe(2);
    expect(post()).toHaveTextContent(FIRST);
    expect(post()).not.toHaveTextContent(SECOND);
    expect(post()).not.toHaveTextContent(/Last edited/u);
    expect(wraps(post())).toEqual(['clock', 'early']);
    expect(marks(post())).toEqual(['Clock', 'Early']);
  });

  test('the row: a later card\'s layer over it, and the reactions a later card holds', async () => {
    const w = await world(['fills', 'loose']);
    await open(w);
    const layer = () => post().querySelector('[data-kb-row-layer][data-kb-card="fills"]');
    expect(layer()).not.toBeNull();
    await plays(w, 'clock');
    expect(layers()).toBe(2);
    expect(layer()).not.toBeNull();
    expect(within(post()).getByText(LOOSE)).toBeInTheDocument();
    await shuts();
    expect(layer()).toBeNull();
    expect(within(post()).queryByText(LOOSE)).toBeNull();
  });

  test.each([['the post\'s Quote link', () => within(post()).getByRole('button', { name: 'Quote' })], ['the toolbar\'s quote of the last post', () => screen.getByRole('button', { name: 'Quote the last post shown' })]] as const)('%s takes the words the post shows', async (_name, button) => {
    const w = await world();
    await open(w);
    const reply = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: /message|reply/iu }).value;
    await plays(w, 'clock');
    expect(layers()).toBe(2);
    /* A click with no pointer press before it, so the landing goes on. */
    fireEvent.click(button());
    await pass(0);
    expect(layers()).toBe(2);
    expect(reply()).toContain(SECOND);
    expect(reply()).not.toContain(FIRST);
    await shuts();
    fireEvent.click(button());
    await pass(0);
    expect(reply()).toContain(FIRST);
  });

  test('an open Lens: the rewind\'s tile for the present and its count of hidden cards', async () => {
    const w = await world();
    await open(w);
    fireEvent.click(within(post()).getByRole('button', { name: /^Early,/u }));
    const lens = () => screen.getByRole('dialog', { name: 'Cards on this post' });
    await pass(0);
    await plays(w, 'clock');
    expect(layers()).toBe(2);
    /* The Lens lists the play for what it is, landing or not; what the post does under it waits. */
    fireEvent.click(within(lens()).getByRole('tab', { name: 'Clock' }));
    await pass(0);
    expect(layers()).toBe(2);
    expect(within(lens()).queryByRole('button', { name: 'Return to present' })).toBeNull();
    expect(within(lens()).queryByText(/hidden until it ends/u)).toBeNull();
    await shuts();
    expect(within(lens()).getByRole('button', { name: 'Return to present' })).toBeInTheDocument();
    expect(within(lens()).getByText('1 later card hidden until it ends')).toBeInTheDocument();
  });

  test('the live ORIGIN box, with its own "Last edited" line', async () => {
    const w = await world();
    await open(w, w.spun);
    await plays(w, 'clock');
    expect(layers()).toBe(2);
    expect(box()).toHaveTextContent(SECOND);
    expect(box()).not.toHaveTextContent(FIRST);
    expect(box()).toHaveTextContent(/Last edited/u);
    expect(wraps(box())).toEqual(['early', 'late']);
    await shuts();
    expect(box()).toHaveTextContent(FIRST);
    expect(box()).not.toHaveTextContent(SECOND);
    expect(box()).not.toHaveTextContent(/Last edited/u);
    expect(wraps(box())).toEqual(['clock', 'early']);
  });
});

describe('nothing is held past the landing, or without one', () => {
  test('a press inside the post ends the landing, with the post rewound', async () => {
    const w = await world();
    await open(w);
    await plays(w, 'clock');
    expect(post()).toHaveTextContent(SECOND);
    fireEvent.pointerDown(within(post()).getByText(SECOND));
    expect(layers()).toBe(0);
    expect(post()).toHaveTextContent(FIRST);
    expect(post()).not.toHaveTextContent(SECOND);
  });

  test('with motion reduced the post is rewound at once', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    const w = await world();
    await open(w);
    await plays(w, 'clock');
    expect(layers()).toBe(0);
    expect(post()).toHaveTextContent(FIRST);
    expect(wraps(post())).toEqual(['clock', 'early']);
  });

  test('a rewind already up when the page is read is drawn from the first paint: the present is never in the page', async () => {
    const w = await world();
    const played = await w.fake.playCard('clock', w.boFace, w.opener, { to: w.opener }, '');
    expect(played.ok).toBe(true);
    let flashed = false;
    const watch = new MutationObserver(() => { flashed ||= document.body.textContent?.includes(SECOND) === true; });
    watch.observe(document.body, { childList: true, subtree: true, characterData: true });
    await open(w);
    watch.disconnect();
    expect(post()).toHaveTextContent(FIRST);
    expect(flashed).toBe(false);
  });
});

/* The landing's cover waits for the rewind's view as it waits for an effect still moving the words, so it does not open on the present post and change it in sight (issue #2391). */
describe('a rewind whose view is late', () => {
  const beats = () => landingBeats('cover', feelTokens('smooth').pace);
  const late = (w: World) => {
    let answer: () => void = () => {};
    const real = w.fake.rewindView.bind(w.fake);
    vi.spyOn(w.fake, 'rewindView').mockImplementation((id) => new Promise((resolve) => { answer = () => { void real(id).then(resolve); }; }));
    return () => act(async () => { answer(); await vi.advanceTimersByTimeAsync(0); });
  };

  test('the cover stays shut past its time and opens once the view is in', async () => {
    const w = await world();
    await open(w);
    const answer = late(w);
    await plays(w, 'clock');
    await pass(beats().openAt + beats().fallMs + 100);
    expect(layers()).toBe(2);
    await answer();
    expect(post()).toHaveTextContent(FIRST);
    await pass(beats().fallMs + 100);
    expect(layers()).toBe(0);
  });

  test('past the wait every effect is given, it opens anyway', async () => {
    const w = await world();
    await open(w);
    late(w);
    await plays(w, 'clock');
    await pass(beats().openAt + SETTLE_CAP_MS + beats().fallMs + 100);
    expect(layers()).toBe(0);
    expect(post()).toHaveTextContent(SECOND);
  });
});
