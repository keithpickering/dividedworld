/**
 * A veil's own play lands in full on the page that hears it (issue #2225). The play changes the byline of the post it lands on: the page reads the post again, and on the fake that
 * read answers at once. The post keeps its byline until the cover has shut (issue #2368) and is drawn under the stand-in from then, with the landing still running, so its host rejoins under
 * the new character. The landing's host is the real one, on a real thread over the fake; the card is
 * the engine's own test card.
 */
import { act, cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { landsOn, ok, type CardRules } from '../../rules/cards.ts';
import type { Instance } from '../../rules/types.ts';
import { feelTokens } from '../glass/motion.ts';
import { LoadedThread } from '../loaded.tsx';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { landingBeats } from './landing-beats.ts';
import type { CardUi } from './types.ts';

const veil: CardRules = {
  key: 'veil', name: 'Veil', alignment: 'pepperoni', rarity: 'rare', reaches: ['post'], lasts: { unit: 'minute', count: 10 }, veil: 'author',
  playPrice: () => 0, validateConfig: (c) => ok(c ?? {}), canApply: (t, e, _c, now) => landsOn({ key: 'veil', reaches: ['post'] }, t, e, now),
};
const instance: Instance = { ...testInstance, anonymous: { name: 'Nobody', tagline: 'Could be anyone.' }, cards: [veil] };
const cards: CardUi[] = [{
  key: 'veil', art: { color: '#ffd23f', ink: '#1a1300', canvas: '', mark: '', credit: 'Test' }, summary: 'x', lasts: () => 'Until it ends', effect: () => 'Hides an author.',
  Effect: ({ children }) => <div data-testid="veiled">{children}</div>,
}];
const layers = (): Element[] => [...document.querySelectorAll('.kb-landing-layer, .kb-landing-flood')];
const cancel = vi.fn();

beforeEach(() => {
  cancel.mockClear();
  document.documentElement.setAttribute('data-kb-motion', 'full');
  /* jsdom has no Web Animations, and a browser without them draws no landing. */
  Element.prototype.animate = (() => ({ cancel, effect: null, finished: Promise.resolve() })) as never;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  document.documentElement.removeAttribute('data-kb-motion');
  delete (Element.prototype as { animate?: unknown }).animate;
});

test('the post is read again under the stand-in while the card is in the air, is drawn under it once the cover has shut, and the landing plays to its end', async () => {
  const fake = buildWorld({}, instance);
  vi.useFakeTimers({ shouldAdvanceTime: true, now: fake.clock.now() });
  const me = fake.seed.account('me');
  const other = fake.seed.account('other');
  const pipe = fake.seed.character(me, 'Pipewrench', 'heel');
  const { thread, act: post } = fake.seed.thread('general', fake.seed.character(other, 'Gloomba', 'heel'), 'a thread', 'the first post');
  fake.seed.cards(me, { veil: 1 });
  fake.signInAs(me);
  renderIn(fake, <LoadedThread thread={thread} />, { path: `/t/${thread}`, instance, cards });
  await screen.findByRole('article', { name: /^Post 1 by Gloomba$/u });
  await act(async () => { await vi.advanceTimersByTimeAsync(1_000); });
  expect(layers()).toHaveLength(0);

  const read = vi.spyOn(fake, 'threadPage');
  await act(async () => { expect((await fake.playCard('veil', pipe, post, {}, '')).ok).toBe(true); });
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
  /* The post has been read again, and the byline and the effect wait under the card and its flood. */
  expect(read).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('article', { name: /^Post 1 by Gloomba$/u })).toBeInTheDocument();
  const drawn = layers();
  expect(drawn).toHaveLength(2);
  expect(cancel).not.toHaveBeenCalled();
  expect(screen.queryByTestId('veiled')).toBeNull();

  const beats = landingBeats('cover', feelTokens('smooth').pace);
  await act(async () => { await vi.advanceTimersByTimeAsync(beats.shutAt); });
  expect(layers()).toEqual(drawn);
  expect(screen.getByRole('article', { name: /^Post 1 by Nobody$/u })).toBeInTheDocument();
  expect(screen.getByTestId('veiled')).toBeInTheDocument();
  await act(async () => { await vi.advanceTimersByTimeAsync(beats.endsAt + 500); });
  expect(layers()).toHaveLength(0);
  expect(screen.getByTestId('veiled')).toBeInTheDocument();
});
