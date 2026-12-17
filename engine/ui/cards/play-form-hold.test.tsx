/**
 * A hold the play form takes on the post's landings is let go on every way the form can end or stay open (CLAUDE.md, "No player is ever stuck"): a caught cast leaves the form open, a play
 * the page's account changed under, a form closed by Esc while the play is still being read. After each, a later landing on the same post is not withheld. The cases here are the
 * form's own; the first is Esc, the rest need a cast that replies (Line Cutter's rule). The original header follows.
 *
 * The caster's own play lands at once on the post they pressed Play on (issue #1833, the owner's answer): when the play goes through and the post is not framed, the page is scrolled
 * to it just before the form closes and its landing starts without waiting to be framed; a post already framed keeps the page where it is. The page's own host is stood in for by one
 * that joins the post's landings and never says it is framed, so only the caster's own rule can start a landing here. The cards are the engine's own test cards.
 */
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLayoutEffect } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { landsOn, ok, type CardRules } from '../../rules/cards.ts';
import { testCutter } from '../test-world.tsx';
import type { Instance } from '../../rules/types.ts';
import { Frame } from '../frame/Frame.tsx';
import { hudKey } from '../player.tsx';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { LoadedThread } from '../loaded.tsx';
import { landingsOf } from './landings.ts';
import type { Plays } from './plays.ts';
import type { Act } from '../data/api.ts';
import type { CardUi } from './types.ts';

const seen = vi.hoisted(() => ({ plays: null as unknown, joined: [] as string[] }));
vi.mock('./Landing.tsx', async () => {
  const { landingsOf: of } = await import('./landings.ts');
  return {
    Landing: ({ plays, post }: { plays: Plays; post: Act }) => {
      useLayoutEffect(() => {
        seen.plays = plays;
        seen.joined.push(post.id);
        return of(plays).join(post.id, { homes: [], rank: 0 });
      }, [plays, post.id]);
      return null;
    },
  };
});

const tapper: CardRules = {
  key: 'tap', name: 'Tap', alignment: 'sweet', rarity: 'common', stack: 3, playPrice: () => 0,
  canApply: (target, effects, _config, now) => landsOn({ key: 'tap', reaches: ['post'] }, target, effects, now),
  validateConfig: (config) => ok(config),
};
/** A second card, so another caster's play on the same post is never a second Tap. */
const tipper: CardRules = { ...tapper, key: 'tip', name: 'Tip' };
const instance: Instance = { ...testInstance, cards: [tapper, tipper, testCutter] };
const cards: CardUi[] = [
  { key: 'tap', art: { color: '#ffd23f', ink: '#1a1300', canvas: '', mark: '', credit: 'Test' }, summary: 'x', lasts: () => 'Until it ends', effect: () => 'Taps a post.' },
  { key: 'cutter', art: { color: '#e8a33d', ink: '#1a1300', canvas: '', mark: '', credit: 'Test' }, summary: 'x', lasts: () => 'Until it ends', effect: () => 'Cuts a reply in under a post.' },
  { key: 'tip', art: { color: '#3fd2ff', ink: '#001a13', canvas: '', mark: '', credit: 'Test' }, summary: 'x', lasts: () => 'Until it ends', effect: () => 'Tips a post.' },
];

class Observer { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } }

/** Where each post's content area is, by its seq: the page's geometry, said by the test. */
const areas = new Map<number, { top: number; bottom: number }>();
const scrolled: Element[] = [];

beforeEach(() => {
  vi.stubGlobal('IntersectionObserver', Observer);
  vi.stubGlobal('innerHeight', 1120);
  Element.prototype.scrollIntoView = function (this: Element) { scrolled.push(this); };
  const real = Element.prototype.getBoundingClientRect;
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const seq = this.classList.contains('kb-act-main') ? Number(this.closest('[id^="post-"]')?.id.slice(5)) : NaN;
    const at = areas.get(seq);
    return at ? ({ top: at.top, bottom: at.bottom, left: 0, right: 600, width: 600, height: at.bottom - at.top, x: 0, y: at.top, toJSON: () => ({}) }) : real.call(this);
  });
  areas.clear();
  scrolled.length = 0;
  seen.plays = null;
  seen.joined.length = 0;
  localStorage.clear();
  window.history.replaceState(null, '', '/');
  /* At full motion the form's close plays out on the page (layer.tsx), which is what the landing must wait for. */
  document.documentElement.setAttribute('data-kb-motion', 'full');
});
afterEach(() => { cleanup(); document.documentElement.removeAttribute('data-kb-motion'); vi.unstubAllGlobals(); vi.restoreAllMocks(); });


const REPLY = 'Excuse me, I was next.';
/** Whether a landing that arrives on the post now would start: the run on it is ended first, so only a hold can keep it waiting. */
function probe(post: string): boolean {
  const landings = landingsOf(seen.plays as Plays);
  landings.done(post);
  landings.arrive({ play: 'probe-play', home: post, beyond: false, own: post });
  const started = landings.state(post).run?.play === 'probe-play';
  landings.done(post);
  return started;
}

async function cutOn(seq: number) {
  const fake = buildWorld({ postMaxLength: 1000 }, instance);
  const me = fake.seed.account('me');
  const other = fake.seed.account('other');
  const pipe = fake.seed.character(me, 'Pipewrench', 'heel');
  const gloomba = fake.seed.character(other, 'Gloomba', 'heel');
  const { thread, act: p1 } = fake.seed.thread('general', gloomba, 'a thread', 'the first post');
  const p2 = fake.seed.post(thread, gloomba, 'the second');
  const ids = [p1, p2];
  fake.seed.cards(me, { cutter: 2, tap: 2 });
  fake.seed.wallet(me, 462);
  fake.signInAs(me);
  localStorage.setItem(hudKey(me), pipe);
  renderIn(fake, <Frame><LoadedThread thread={thread} /></Frame>, { path: `/t/${thread}`, instance, cards, settings: { postMaxLength: 1000, cardEconomy: (await fake.settings()).cardEconomy } });
  await screen.findByRole('article', { name: /^Post 2 /u });
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: /^Hand, \d+ postcards?/u }));
  await user.click(within(screen.getByRole('dialog', { name: 'Your hand' })).getByRole('button', { name: /^Cutter, /u }));
  await user.click(within(document.getElementById(`post-${seq}`)!).getByRole('button', { name: `Play Cutter on post ${seq}` }));
  const form = await screen.findByRole('dialog', { name: 'Cutter' });
  await user.type(within(form).getByRole('textbox', { name: 'Your reply' }), REPLY);
  return { fake, me, other, user, form, post: ids[seq - 1]! };
}

describe('a hold the play form took on the post is let go', () => {
  test('a caught cast, which leaves the form open: the post\'s landings are not withheld by it', async () => {
    const { fake, user, form, post } = await cutOn(2);
    const real = fake.playCard.bind(fake);
    vi.spyOn(fake, 'playCard').mockImplementationOnce(async (...args) => {
      const answer = await real(...args);
      return answer.ok ? { ok: true, value: { ...answer.value, payload: { ...answer.value.payload, caught: 'a-set' } } } : answer;
    });
    await user.click(within(form).getByRole('button', { name: /^Play as Pipewrench/u }));
    await within(form).findByRole('status', { name: 'What came of the play' });
    expect(screen.getByRole('dialog', { name: 'Cutter' })).toBeInTheDocument();
    expect(probe(post)).toBe(true);
  });

  test('the account changing after the play was added: the post\'s landings are not withheld', async () => {
    const { fake, other, user, form, post } = await cutOn(2);
    const real = fake.myCards.bind(fake);
    vi.spyOn(fake, 'myCards').mockImplementationOnce(async () => { const hand = await real(); fake.signInAs(other); return hand; });
    await user.click(within(form).getByRole('button', { name: /^Play as Pipewrench/u }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Cutter', hidden: true })).toBeNull(), { timeout: 3000 });
    expect(probe(post)).toBe(true);
  });

  test('Esc after the play started, while the page is still reading the hand: the form goes and the post\'s landings are not withheld', async () => {
    const { fake, user, form, post } = await cutOn(2);
    const real = fake.myCards.bind(fake);
    let release!: () => void;
    const slow = new Promise<void>((resolve) => { release = resolve; });
    const reading = vi.spyOn(fake, 'myCards').mockImplementationOnce(async () => { await slow; return real(); });
    await user.click(within(form).getByRole('button', { name: /^Play as Pipewrench/u }));
    await waitFor(() => expect(reading).toHaveBeenCalled());
    await user.keyboard('{Escape}');
    release();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Cutter', hidden: true })).toBeNull(), { timeout: 3000 });
    expect(probe(post)).toBe(true);
  });

  test('Esc while the play\'s answer is still out, the answer arriving after the form is gone: the post\'s landings are not withheld', async () => {
    const { fake, user, form, post } = await cutOn(2);
    const real = fake.playCard.bind(fake);
    let answer!: () => void;
    const late = new Promise<void>((resolve) => { answer = resolve; });
    const out = vi.spyOn(fake, 'playCard').mockImplementationOnce(async (...args) => { await late; return real(...args); });
    await user.click(within(form).getByRole('button', { name: /^Play as Pipewrench/u }));
    await waitFor(() => expect(out).toHaveBeenCalled());
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Cutter', hidden: true })).toBeNull(), { timeout: 3000 });
    answer();
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(probe(post)).toBe(true);
  });
});
