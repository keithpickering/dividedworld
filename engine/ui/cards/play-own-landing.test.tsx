/**
 * The caster's own play lands at once on the post they pressed Play on (issue #1833, the owner's answer): when the play goes through and the post is not framed, the page is scrolled
 * to it just before the form closes and its landing starts without waiting to be framed; a post already framed keeps the page where it is. The page's own host is stood in for by one
 * that joins the post's landings and never says it is framed, so only the caster's own rule can start a landing here. The cards are the engine's own test cards.
 */
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLayoutEffect } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { landsOn, ok, type CardRules } from '../../rules/cards.ts';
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
const instance: Instance = { ...testInstance, cards: [tapper, tipper] };
const cards: CardUi[] = [
  { key: 'tap', art: { color: '#ffd23f', ink: '#1a1300', canvas: '', mark: '', credit: 'Test' }, summary: 'x', lasts: () => 'Until it ends', effect: () => 'Taps a post.' },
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

/** `lost`: the play's answer is lost though it went through. `rival`: another caster's play lands on the post in the same moment, so the look's read returns it too. */
async function playOn(seq: number, how: { readonly lost?: true; readonly rival?: true } = {}) {
  const fake = buildWorld({ postMaxLength: 1000 }, instance);
  const me = fake.seed.account('me');
  const other = fake.seed.account('other');
  const pipe = fake.seed.character(me, 'Pipewrench', 'heel');
  const gloomba = fake.seed.character(other, 'Gloomba', 'heel');
  const { thread, act: p1 } = fake.seed.thread('general', gloomba, 'a thread', 'the first post');
  const p2 = fake.seed.post(thread, gloomba, 'the second');
  const p3 = fake.seed.post(thread, gloomba, 'the third');
  fake.seed.cards(me, { tap: 2 });
  fake.seed.wallet(me, 462);
  fake.signInAs(me);
  localStorage.setItem(hudKey(me), pipe);
  renderIn(fake, <Frame><LoadedThread thread={thread} /></Frame>, { path: `/t/${thread}`, instance, cards, settings: { postMaxLength: 1000, cardEconomy: (await fake.settings()).cardEconomy } });
  await screen.findByRole('article', { name: /^Post 3 /u });
  const ids = [p1, p2, p3];
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: /^Hand, \d+ postcards?/u }));
  await user.click(within(screen.getByRole('dialog', { name: 'Your hand' })).getByRole('button', { name: /^Tap, Sweet/u }));
  await user.click(within(document.getElementById(`post-${seq}`)!).getByRole('button', { name: `Play Tap on post ${seq}` }));
  const form = await screen.findByRole('dialog', { name: 'Tap' });
  scrolled.length = 0;
  /* Each time the post's landing is flying, whether the form is still on the page (closing or not): the landing must start only once it is gone. */
  const formOnPage: boolean[] = [];
  const off = landingsOf(seen.plays as Plays).subscribe(ids[seq - 1]!, () => {
    if (landingsOf(seen.plays as Plays).state(ids[seq - 1]!).run?.phase === 'flying') formOnPage.push(screen.queryByRole('dialog', { name: 'Tap', hidden: true }) !== null);
  });
  if (how.lost) fake.seed.loseNextAnswer(true);
  let rival: string | null = null;
  if (how.rival) {
    const real = fake.playCard.bind(fake);
    vi.spyOn(fake, 'playCard').mockImplementationOnce(async (...a) => { rival = fake.seed.card(gloomba, ids[seq - 1]!, 'tip'); return real(...a); });
  }
  await user.click(within(form).getByRole('button', { name: 'Play as Pipewrench' }));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Tap', hidden: true })).toBeNull(), { timeout: 3000 });
  off();
  return { formOnPage, rival, post: ids[seq - 1]!, area: document.querySelector(`#post-${seq} .kb-act-main`)! };
}

describe('the caster\'s own play', () => {
  test('the landing starts only once the form is gone from the page, not while its close is still playing', async () => {
    areas.set(2, { top: 900, bottom: 1300 });
    const { post, formOnPage } = await playOn(2);
    expect(formOnPage).toEqual([false]);
    expect(landingsOf(seen.plays as Plays).state(post).run?.phase).toBe('flying');
  });

  test('on a post that is not framed, the page scrolls to the post and the landing starts at once', async () => {
    areas.set(2, { top: 900, bottom: 1300 });
    const { post, area } = await playOn(2);
    expect(scrolled).toContain(area);
    expect(landingsOf(seen.plays as Plays).state(post).run?.phase).toBe('flying');
  });

  test('on a post already framed, the page is not scrolled and the landing starts as it does today', async () => {
    areas.set(2, { top: 100, bottom: 400 });
    const { post, area } = await playOn(2);
    expect(scrolled).not.toContain(area);
    /* The host here never says framed, so only the caster's own rule starts it. */
    expect(landingsOf(seen.plays as Plays).state(post).run?.phase).toBe('flying');
  });

  test('an answer lost after the play went through: the look finds the play, the page scrolls to the post and the landing starts at once', async () => {
    areas.set(2, { top: 900, bottom: 1300 });
    const { post, area, formOnPage } = await playOn(2, { lost: true });
    expect(formOnPage).toEqual([false]);
    expect(scrolled).toContain(area);
    const run = landingsOf(seen.plays as Plays).state(post).run;
    expect(run?.phase).toBe('flying');
  });

  test('an answer lost: only the caster\'s own play found by the look is the caster\'s, another play the read returns still waits on an unframed post', async () => {
    areas.set(2, { top: 900, bottom: 1300 });
    const { post, rival } = await playOn(2, { lost: true, rival: true });
    expect(rival).not.toBeNull();
    const state = landingsOf(seen.plays as Plays).state(post);
    expect(state.run?.phase).toBe('flying');
    expect(state.run?.play).not.toBe(rival);
    expect(state.withheld.has(rival!)).toBe(true);
  });
});
