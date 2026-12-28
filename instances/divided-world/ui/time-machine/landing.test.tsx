/**
 * A real Time Machine landing live (issue #2380): the post keeps its words until the landing's cover has shut, and the tape's own arrival, its streaks and REW, starts under the cover with the old
 * words and is still running when the cover opens, so a reader sees it.
 */
import { act, cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { landingBeats } from '../../../../engine/ui/cards/landing-beats.ts';
import { createFake } from '../../../../engine/ui/data/fake.ts';
import { feelTokens } from '../../../../engine/ui/glass/motion.ts';
import { LoadedThread } from '../../../../engine/ui/loaded.tsx';
import { renderIn } from '../../../../engine/ui/test-world.tsx';
import { timeMachine } from '../../cards/time-machine.ts';
import { instance } from '../../index.ts';
import { instanceUi } from '../index.ts';
import { STREAK_MS } from './Effect.tsx';

const HOUR = 3_600_000;
const FIRST = 'The first words.';
const SECOND = 'The second words.';
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

beforeEach(() => {
  localStorage.clear();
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

test('the words wait for the cover, and the streaks are still running as it opens', async () => {
  const fake = createFake({ instance });
  const role = instance.classes[0]!.key;
  const author = fake.seed.character(fake.seed.account('author', { seasoned: true }), 'Spritey', role);
  const caster = fake.seed.account('caster', { seasoned: true });
  const hooligan = fake.seed.character(caster, 'Mrs. Hooligan', role);
  const now = fake.clock.now();
  const { thread, act: post } = fake.seed.thread(instance.boards.find((b) => !b.system)!.slug, author, 'Season Two', FIRST, { at: now - 48 * HOUR });
  fake.seed.edit(post, author, SECOND, { at: now - 24 * HOUR });
  fake.seed.cards(caster, { [timeMachine.key]: 1 });
  fake.signInAs(caster);
  vi.useFakeTimers({ shouldAdvanceTime: true, now });
  renderIn(fake, <LoadedThread thread={thread} />, { path: `/t/${thread}`, instance, cards: instanceUi.cards });
  await screen.findByRole('article', { name: /^Post 1 by /u });
  await pass(1_000);
  const article = document.getElementById('post-1')!;
  const streaks = () => article.querySelectorAll('[data-tm-streak]').length;

  await act(async () => { expect((await fake.playCard(timeMachine.key, hooligan, post, { to: post }, '', 'post')).ok).toBe(true); });
  await pass(0);
  expect(document.querySelector('.kb-landing-flood')).not.toBeNull();
  expect(article).toHaveTextContent(SECOND);
  expect(streaks()).toBe(0);

  const beats = landingBeats('cover', feelTokens('smooth').pace);
  await pass(beats.shutAt);
  expect(article).toHaveTextContent(FIRST);
  expect(article).not.toHaveTextContent(SECOND);
  expect(streaks()).toBeGreaterThan(0);
  /* The flood is leaving, and the tape is still rewinding behind it. */
  await pass(beats.recedeAt - beats.shutAt + 20);
  expect(streaks()).toBeGreaterThan(0);
  await pass(STREAK_MS);
  expect(streaks()).toBe(0);
});
