/**
 * The caster's own play from a card played on the post itself (CardUi.Compose, e.g. Graffiti's draw mode; issue #1833): the same rule as the play form's. The play goes through, the post is
 * scrolled to where it is not framed (and left where it is framed), and the landing starts at once. The page's own host is stood in for by one that joins the post's landings and never
 * says it is framed, so only the caster's own rule can start a landing here.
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
import type { CardUi, ComposeProps } from './types.ts';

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
const instance: Instance = { ...testInstance, cards: [tapper] };
function Draw({ submit }: ComposeProps) {
  return <button type="button" onClick={() => void submit({}, { strokes: 1 })}>Tag it</button>;
}
const cards: CardUi[] = [
  { key: 'tap', art: { color: '#ffd23f', ink: '#1a1300', canvas: '', mark: '', credit: 'Test' }, Compose: Draw, summary: 'x', lasts: () => 'Until it ends', effect: () => 'Taps a post.' },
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
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

async function composeOn(seq: number) {
  const fake = buildWorld({ postMaxLength: 1000 }, instance);
  const me = fake.seed.account('me');
  const other = fake.seed.account('other');
  const pipe = fake.seed.character(me, 'Pipewrench', 'heel');
  const gloomba = fake.seed.character(other, 'Gloomba', 'heel');
  const { thread, act: p1 } = fake.seed.thread('general', gloomba, 'a thread', 'the first post');
  const p2 = fake.seed.post(thread, gloomba, 'the second');
  fake.seed.post(thread, gloomba, 'the third');
  fake.seed.cards(me, { tap: 2 });
  fake.seed.wallet(me, 462);
  fake.signInAs(me);
  localStorage.setItem(hudKey(me), pipe);
  renderIn(fake, <Frame><LoadedThread thread={thread} /></Frame>, { path: `/t/${thread}`, instance, cards, settings: { postMaxLength: 1000, cardEconomy: (await fake.settings()).cardEconomy } });
  await screen.findByRole('article', { name: /^Post 3 /u });
  const ids = [p1, p2];
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: /^Hand, \d+ postcards?/u }));
  await user.click(within(screen.getByRole('dialog', { name: 'Your hand' })).getByRole('button', { name: /^Tap, Sweet/u }));
  await user.click(within(document.getElementById(`post-${seq}`)!).getByRole('button', { name: `Play Tap on post ${seq}` }));
  scrolled.length = 0;
  /* Each time the post's landing is flying, whether the compose is still on the page: the landing must start only once it is gone. */
  const composeOnPage: boolean[] = [];
  const off = landingsOf(seen.plays as Plays).subscribe(ids[seq - 1]!, () => {
    if (landingsOf(seen.plays as Plays).state(ids[seq - 1]!).run?.phase === 'flying') composeOnPage.push(screen.queryByRole('button', { name: 'Tag it', hidden: true }) !== null);
  });
  await user.click(await screen.findByRole('button', { name: 'Tag it' }));
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Tag it' })).toBeNull());
  off();
  return { composeOnPage, post: ids[seq - 1]!, area: document.querySelector(`#post-${seq} .kb-act-main`)! };
}

describe('the caster\'s own play from a card played on the post', () => {
  test('the landing starts only once the compose is gone from the page', async () => {
    areas.set(2, { top: 900, bottom: 1300 });
    const { composeOnPage } = await composeOn(2);
    expect(composeOnPage).toEqual([false]);
  });

  test('on a post that is not framed, the page scrolls to the post and the landing starts at once', async () => {
    areas.set(2, { top: 900, bottom: 1300 });
    const { post, area } = await composeOn(2);
    expect(scrolled).toContain(area);
    expect(landingsOf(seen.plays as Plays).state(post).run?.phase).toBe('flying');
  });

  test('on a post already framed, the page is not scrolled, and the landing still starts at once', async () => {
    areas.set(2, { top: 100, bottom: 400 });
    const { post, area } = await composeOn(2);
    expect(scrolled).not.toContain(area);
    expect(landingsOf(seen.plays as Plays).state(post).run?.phase).toBe('flying');
  });
});
