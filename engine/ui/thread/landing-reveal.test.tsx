/**
 * What a play changes in the post's own furniture shows only under the landing's shut cover (issue #2368; docs/plans/2026-12-16-play-landing-design.md, section 2): the byline under an
 * author veil, the totals under a totals veil, the tiles a card draws in the row's place and the kind a card adds. Each is read on a real thread over the fake, with the real host, while
 * the card is in the air and again once the cover has shut. The cards are the engine's own test cards.
 */
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { landsOn, ok, type CardRules } from '../../rules/cards.ts';
import type { Instance } from '../../rules/types.ts';
import { landingBeats } from '../cards/landing-beats.ts';
import type { CardUi, EffectProps } from '../cards/types.ts';
import { feelTokens } from '../glass/motion.ts';
import { LoadedThread } from '../loaded.tsx';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';

const rules = (key: string, more: Partial<CardRules> = {}): CardRules => ({
  key, name: key, alignment: 'pepperoni', rarity: 'rare', reaches: ['post'], lasts: { unit: 'day', count: 1 },
  playPrice: () => 0, validateConfig: (c) => ok(c ?? {}), canApply: (t, e, _c, now) => landsOn({ key, reaches: ['post'] }, t, e, now), ...more,
});
const instance: Instance = {
  ...testInstance, anonymous: { name: 'Nobody', tagline: 'Could be anyone.' },
  cards: [rules('veil', { veil: 'author' }), rules('blind', { veil: 'totals' }), rules('loose'), rules('adds', { reaction: true }), rules('counter'),
    rules('oldveil', { veil: 'author', lasts: { unit: 'minute', count: 10 } }), rules('clock', { rewind: { upTo: 'common' } })],
};
const art = { color: '#ffd23f', ink: '#1a1300', canvas: '', mark: '', credit: 'Test' };
const cardUi = (key: string, more: Partial<CardUi> = {}): CardUi => ({
  key, art, summary: 'x', lasts: () => 'Until it ends', effect: () => key, Effect: ({ children }) => <div data-testid={`fx-${key}`}>{children}</div>, ...more,
});
const Counter = ({ tally, localKinds, children }: EffectProps) => (
  <div data-testid="fx-counter" data-tally={JSON.stringify(tally)} data-local={(localKinds ?? []).map((k) => k.emoji).join('')}>{children}</div>
);
const cards: CardUi[] = [cardUi('veil'), cardUi('blind'), cardUi('loose', { drawsReactions: true }), cardUi('adds'), cardUi('counter', { Effect: Counter, readsTally: true }), cardUi('oldveil'), cardUi('clock')];
const BLIND = /^Reaction totals are hidden on this post until /u;
const LOOSE = "This post's reactions are loose inside it.";
const SKULL = '\u{1F480}';

const layers = () => document.querySelectorAll('.kb-landing-layer, .kb-landing-flood').length;
const post = () => document.getElementById('post-1')!;
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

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

/** Gloomba's post with three fires, read by Pipewrench's player, who neither wrote it nor plays the cards: Spritey does. */
async function world(standing: readonly string[] = []): Promise<World> {
  const fake = buildWorld({}, instance);
  vi.useFakeTimers({ shouldAdvanceTime: true, now: fake.clock.now() });
  const reader = fake.seed.account('reader');
  const author = fake.seed.account('author');
  const caster = fake.seed.account('caster');
  fake.seed.character(reader, 'Pipewrench', 'heel');
  const gloomba = fake.seed.character(author, 'Gloomba', 'heel');
  const spritey = fake.seed.character(caster, 'Spritey', 'face');
  const { thread, act: id } = fake.seed.thread('general', gloomba, 'a thread', 'the first words');
  fake.seed.tally(id, { fire: 3 });
  fake.seed.cards(caster, { veil: 2, blind: 1, loose: 1, adds: 1, counter: 1, oldveil: 1, clock: 1 });
  const w = { fake, thread, id, gloomba, spritey, author, caster, reader };
  for (const key of standing) await cast(w, key);
  fake.signInAs(reader);
  return w;
}
/** Spritey plays a card on the post as its own player does. The reader is signed in again before anything is drawn: a page that saw the session change would be read anew. */
async function cast(w: Pick<World, 'fake' | 'caster' | 'reader' | 'spritey' | 'id'>, key: string, config: Record<string, unknown> = {}) {
  w.fake.signInAs(w.caster);
  const answer = w.fake.playCard(key, w.spritey, w.id, config, '');
  w.fake.signInAs(w.reader);
  const played = await answer;
  if (!played.ok) throw new Error(played.error);
  return played.value;
}
interface World { readonly fake: ReturnType<typeof buildWorld>; readonly thread: string; readonly id: string; readonly gloomba: string; readonly spritey: string; readonly author: string; readonly caster: string; readonly reader: string }
async function open(w: World) {
  renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}`, instance, cards });
  await screen.findByRole('article', { name: /^Post 1 by /u });
  await pass(1_000);
  expect(layers()).toBe(0);
}
/** Spritey's play arrives on the channel, and the page's read after it, if it makes one, has answered. */
async function plays(w: World, key: string, config: Record<string, unknown> = {}) {
  await act(async () => { await cast(w, key, config); });
  await pass(0);
}
const shuts = () => pass(landingBeats('cover', feelTokens('smooth').pace).shutAt);
const fires = () => within(post()).queryByRole('button', { name: /Fire/u });

describe('while the card is in the air the post is as it was, and once the cover has shut it is as it is', () => {
  test('an author veil: the byline, its facts and the post\'s name', async () => {
    const w = await world();
    await open(w);
    await plays(w, 'veil');
    expect(layers()).toBe(2);
    expect(post()).toHaveAccessibleName('Post 1 by Gloomba');
    expect(within(post()).getByRole('link', { name: 'Gloomba' })).toBeInTheDocument();
    expect(post()).not.toHaveTextContent('Could be anyone.');
    /* His first post's debut band is his byline too. */
    expect(document.querySelectorAll('[data-kb-debut]')).toHaveLength(1);
    await shuts();
    expect(layers()).toBe(2);
    expect(document.querySelectorAll('[data-kb-debut]')).toHaveLength(0);
    expect(post()).toHaveAccessibleName('Post 1 by Nobody');
    expect(post()).toHaveTextContent('Could be anyone.');
    expect(post()).not.toHaveTextContent('Gloomba');
  });

  test('an author veil on a post a rewind already signs with the stand-in: the author is never named', async () => {
    const w = await world(['oldveil']);
    const edit = async (words: string) => { w.fake.signInAs(w.author); expect((await w.fake.edit(w.id, w.gloomba, words)).ok).toBe(true); return (await w.fake.history(w.id)).at(-1)!.id; };
    w.fake.clock.advance(3 * 60_000);
    const to = await edit('the second words');
    w.fake.clock.advance(20 * 60_000);
    vi.setSystemTime(w.fake.clock.now());
    await edit('the third words');
    await cast(w, 'clock', { to });
    await open(w);
    expect(post()).toHaveTextContent('the second words');
    expect(post()).toHaveAccessibleName('Post 1 by Nobody');
    await plays(w, 'veil');
    expect(layers()).toBe(2);
    expect(post()).toHaveAccessibleName('Post 1 by Nobody');
    expect(post()).not.toHaveTextContent('Gloomba');
    await shuts();
    expect(post()).toHaveAccessibleName('Post 1 by Nobody');
    expect(post()).not.toHaveTextContent('Gloomba');
  });

  test('an author veil: an edit heard meanwhile shows its words at once, under the byline still held', async () => {
    const w = await world();
    await open(w);
    await plays(w, 'veil');
    await act(async () => {
      w.fake.signInAs(w.author);
      const edited = w.fake.edit(w.id, w.gloomba, 'the second words');
      w.fake.signInAs(w.reader);
      expect((await edited).ok).toBe(true);
    });
    await pass(0);
    expect(post()).toHaveTextContent('the second words');
    expect(post()).toHaveAccessibleName('Post 1 by Gloomba');
    await shuts();
    expect(post()).toHaveAccessibleName('Post 1 by Nobody');
  });

  test('a totals veil: the counts stay and its line waits', async () => {
    const w = await world();
    await open(w);
    expect(fires()).toHaveTextContent('3');
    await plays(w, 'blind');
    expect(layers()).toBe(2);
    expect(fires()).toHaveTextContent('3');
    expect(within(post()).queryByText(BLIND)).toBeNull();
    await shuts();
    expect(layers()).toBe(2);
    expect(fires()).toBeNull();
    expect(within(post()).getByText(BLIND)).toBeInTheDocument();
  });

  test('a totals veil: another card\'s effect keeps the counts it was given', async () => {
    const w = await world(['counter']);
    await open(w);
    const tally = () => screen.getByTestId('fx-counter').dataset.tally;
    expect(tally()).toBe('{"fire":3}');
    await plays(w, 'blind');
    expect(layers()).toBe(2);
    expect(tally()).toBe('{"fire":3}');
    await shuts();
    expect(tally()).toBe('null');
  });

  test('a card that draws the reactions: the row keeps its tiles', async () => {
    const w = await world();
    await open(w);
    await plays(w, 'loose');
    expect(layers()).toBe(2);
    expect(fires()).toHaveTextContent('3');
    expect(within(post()).queryByText(LOOSE)).toBeNull();
    await shuts();
    expect(within(post()).getByText(LOOSE)).toBeInTheDocument();
    expect(fires()).toBeNull();
  });

  test('a card that adds a kind: an open picker and another card\'s effect get it then', async () => {
    const w = await world(['counter']);
    await open(w);
    fireEvent.click(within(post()).getByRole('button', { name: 'React' }));
    const picker = await screen.findByRole('dialog', { name: /^React to /u });
    const added = () => within(picker).queryByRole('button', { name: /added by a card/u });
    const local = () => screen.getByTestId('fx-counter').dataset.local;
    await plays(w, 'adds', { emoji: SKULL, quadrant: 'excitedPositive' });
    expect(layers()).toBeGreaterThan(0);
    expect(added()).toBeNull();
    expect(local()).toBe('');
    await shuts();
    expect(added()).not.toBeNull();
    expect(local()).toBe(SKULL);
  });
});

describe('nothing is held past the landing, or without one', () => {
  test('with motion reduced both veils show at once', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    const w = await world();
    await open(w);
    await plays(w, 'veil');
    expect(layers()).toBe(0);
    expect(post()).toHaveAccessibleName('Post 1 by Nobody');
    await plays(w, 'blind');
    expect(within(post()).getByText(BLIND)).toBeInTheDocument();
  });

  test('a press inside the post ends the landing, with the post as it is', async () => {
    const w = await world();
    await open(w);
    await plays(w, 'veil');
    expect(post()).toHaveAccessibleName('Post 1 by Gloomba');
    fireEvent.pointerDown(within(post()).getByText('the first words'));
    expect(layers()).toBe(0);
    expect(post()).toHaveAccessibleName('Post 1 by Nobody');
  });

  test('a post read after the plays is drawn under both from its first frame', async () => {
    const w = await world(['veil', 'blind']);
    renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}`, instance, cards });
    const article = await screen.findByRole('article', { name: /^Post 1 by /u });
    expect(article).toHaveAccessibleName('Post 1 by Nobody');
    expect(within(article).getByText(BLIND)).toBeInTheDocument();
    expect(layers()).toBe(0);
  });

  test('another card\'s landing holds no byline: a veil that ends meanwhile gives the author back at once', async () => {
    const w = await world();
    const veil = await cast(w, 'veil');
    w.fake.seed.admin(w.reader);
    await open(w);
    expect(post()).toHaveAccessibleName('Post 1 by Nobody');
    await plays(w, 'counter');
    expect(layers()).toBe(2);
    await act(async () => { expect((await w.fake.reverseCard(veil.id)).ok).toBe(true); });
    await pass(0);
    expect(layers()).toBe(2);
    expect(post()).toHaveAccessibleName('Post 1 by Gloomba');
  });
});
