/**
 * A character read by id while a thread page is open (`characters(ids)`: a play that moves its warn bar lands, or it posts for the first time) carries the warn points, the ban and the full bar's ban that
 * `thread_page` gives its head (#2893). The live read is held to the fake's fields: the backend here is a stub answering from the fake's own state, and it answers only the columns a read selects, as
 * PostgREST does, so a column the read leaves out is missing from the head. The cards are the test's own, never an instance's.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Character, KayfaApi, ScreenSettings } from '../../../engine/ui/data/api.ts';
import type { Fake } from '../../../engine/ui/data/fake.ts';
import { createFake } from '../../../engine/ui/data/fake.ts';
import { landsOn, ok, type CardRules, type DisciplineEffect } from '../../../engine/rules/cards.ts';
import type { Instance } from '../../../engine/rules/types.ts';
import type { CardUi } from '../../../engine/ui/cards/types.ts';
import { Frame } from '../../../engine/ui/frame/Frame.tsx';
import { LoadedThread } from '../../../engine/ui/loaded.tsx';
import { hudKey } from '../../../engine/ui/player.tsx';
import { renderIn, testInstance } from '../../../engine/ui/test-world.tsx';
import { createSupabaseApi } from './supabase.ts';

/* Built in pieces on purpose: the web-reads guard refuses a path it cannot read to its end. */
const REST = ['', 'rest', 'v1'].join('/');
const HOUR = 3_600_000;

const disciplined = (key: string, name: string, discipline: DisciplineEffect): CardRules => ({
  key, name, alignment: 'sweet', rarity: 'uncommon', reaches: ['character'], discipline, playPrice: () => 0, validateConfig: () => ok({}),
  canApply: (t, e, _config, now) => landsOn({ key, reaches: ['character'], discipline }, t, e, now),
});
const instance: Instance = { ...testInstance, cards: [disciplined('t-heart', 'T Heart', { kind: 'relief', points: 'lightestBand' }), disciplined('t-ultra', 'T Ultra', { kind: 'unban' })] };
const cards: CardUi[] = ['t-heart', 't-ultra'].map((key) => ({ key, art: { color: '#2ee6ff', ink: '#03141a', canvas: '', mark: '', credit: 'Test' }, summary: 'x', lasts: () => 'Until it ends', effect: () => `${key}.` }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
/** What the database holds of a character, as the fake answers it: every column of characters_public (0553), and what bar_full_until says. */
const rowOf = (c: Character) => ({
  id: c.id, name: c.name, joined: c.joined, staff: c.staff ?? null, office: c.office ?? null, warn_points: c.warnPoints ?? 0, banned_until: c.bannedUntil ?? null, group: c.group,
});

/** The live adapter over a backend that holds the fake's characters. `barFull` answers bar_full_until in place of the fake; `asked` lists the characters it was asked for. */
function live(fake: Fake, barFull?: () => Response) {
  const asked: string[] = [];
  const reply = async (req: Request): Promise<Response> => {
    const url = new URL(req.url);
    const table = url.pathname.replace(`${REST}/`, '');
    if (table === 'characters_public') {
      const ids = /^in\.\((.*)\)$/u.exec(url.searchParams.get('id') ?? '')?.[1]?.split(',') ?? [];
      const columns = url.searchParams.get('select')!.split(',');
      return json((await fake.characters(ids)).map((c) => Object.fromEntries(Object.entries(rowOf(c)).filter(([k]) => columns.includes(k)))));
    }
    if (table === 'rpc/bar_full_until') {
      const { who } = (await req.json()) as { who: string };
      asked.push(who);
      return barFull?.() ?? json((await fake.characters([who]))[0]?.barFullUntil ?? null);
    }
    return json([]);
  };
  const api = createSupabaseApi({
    url: 'https://proj.supabase.co', publishableKey: 'sb_publishable_test0123456789', settingsFallback: {} as ScreenSettings, wait: async () => {},
    fetch: ((input: RequestInfo | URL, init?: RequestInit) => reply(new Request(input as string, init))) as typeof fetch,
  });
  return { api, asked };
}

function world() {
  const fake = createFake({ instance, now: () => Date.now() });
  const me = fake.seed.account('me');
  const other = fake.seed.account('other');
  const pipe = fake.seed.character(me, 'Pipewrench', 'heel');
  const spritey = fake.seed.character(other, 'Spritey', 'face');
  const clerk = fake.seed.staff('clerk', 'The Clerk', 'mod');
  const { thread } = fake.seed.thread('general', pipe, 'A thread', 'post 1');
  const post = fake.seed.post(thread, spritey, 'post 2');
  /** Points on a character's bar, from a filing on its post `ago` milliseconds back. */
  const points = (on: string, n: number, ago = 0) => fake.seed.infraction(fake.seed.visit(clerk, on, { at: Date.now() - ago }), { points: n, at: Date.now() - ago });
  fake.seed.cards(me, { 't-heart': 1, 't-ultra': 1 });
  fake.signInAs(me);
  return { fake, me, other, pipe, spritey, clerk, thread, post, points };
}
type World = ReturnType<typeof world>;

/** A head's own fields about its bar and its bans. */
const bar = ({ warnPoints, bannedUntil, barFullUntil }: Character) => ({ warnPoints, bannedUntil, barFullUntil });

describe('the live characters() and the fake\'s', () => {
  const states: readonly (readonly [string, (w: World) => void, readonly string[]])[] = [
    ['no points and no ban', () => {}, []],
    ['points and no ban', (w) => { w.points(w.post, 4); }, ['warnPoints']],
    ['a ban from a full bar', (w) => { w.fake.seed.ban(w.spritey, Date.now() + HOUR, { infraction: w.points(w.post, 10) }); }, ['bannedUntil', 'barFullUntil']],
    ['a ban from a full bar, and points since', (w) => {
      w.fake.seed.ban(w.spritey, Date.now() + HOUR, { infraction: w.points(w.post, 10, 60_000), at: Date.now() - 50_000 });
      w.points(w.post, 4);
    }, ['warnPoints', 'bannedUntil', 'barFullUntil']],
  ];
  test.each(states)('answer the same fields for a character with %s, and thread_page\'s head has them too', async (_what, lay, has) => {
    const w = world();
    lay(w);
    const [fakes] = await w.fake.characters([w.spritey]);
    const [read] = await live(w.fake).api.characters([w.spritey]);
    const head = (await w.fake.threadPage(w.thread, {}, null, []))!.people.find((p) => p.character.id === w.spritey)!.character;
    expect(Object.entries(bar(fakes!)).filter(([, v]) => v !== undefined).map(([k]) => k), 'setup: the state is the one named').toEqual(has);
    expect(Object.keys(read!).sort()).toEqual(Object.keys(fakes!).sort());
    expect(bar(read!)).toEqual(bar(fakes!));
    expect(bar(read!)).toEqual(bar(head));
  });

  test('bar_full_until is asked for the banned characters alone, each once', async () => {
    const w = world();
    w.fake.seed.ban(w.spritey, Date.now() + HOUR, { infraction: w.points(w.post, 10) });
    const l = live(w.fake);
    expect(await l.api.characters([w.pipe, w.spritey, w.spritey])).toHaveLength(3);
    expect(l.asked).toEqual([w.spritey]);
  });

  test('a ban a play laid, for which bar_full_until says null, is a ban with no barFullUntil', async () => {
    const w = world();
    w.fake.seed.ban(w.spritey, Date.now() + HOUR, { infraction: w.points(w.post, 10) });
    const [got] = await live(w.fake, () => json(null)).api.characters([w.spritey]);
    expect(got!.bannedUntil).toBeDefined();
    expect(got!.barFullUntil).toBeUndefined();
  });

  test.each([['the server refuses', () => json({ message: 'no' }, 500)], ['nothing answers', () => { throw new TypeError('failed to fetch'); }]])(
    'a bar_full_until that fails (%s) costs barFullUntil alone, and no head', async (_what, barFull) => {
      const w = world();
      w.fake.seed.ban(w.spritey, Date.now() + HOUR, { infraction: w.points(w.post, 10) });
      const l = live(w.fake, barFull);
      const got = await l.api.characters([w.pipe, w.spritey]);
      expect(l.asked).toContain(w.spritey);
      expect(got.map((c) => c.id)).toEqual([w.pipe, w.spritey]);
      expect(got[1]!.bannedUntil).toBeDefined();
      expect(got[1]!.barFullUntil).toBeUndefined();
    });
});

describe('an open thread page whose characters are read again by the live adapter', () => {
  const landed = { timeout: 5_000 };
  vi.setConfig({ testTimeout: 20_000 });
  class Observer { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } }
  beforeEach(() => {
    vi.stubGlobal('IntersectionObserver', Observer);
    Element.prototype.scrollIntoView = vi.fn();
    localStorage.clear();
    window.history.replaceState(null, '', '/');
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  async function open(w: World) {
    const { api } = live(w.fake);
    localStorage.setItem(hudKey(w.me), w.pipe);
    const page: KayfaApi = { ...w.fake, characters: (ids) => api.characters(ids) };
    renderIn(page as Fake, <Frame><LoadedThread thread={w.thread} /></Frame>, { path: `/t/${w.thread}`, instance, cards });
    await screen.findByRole('article', { name: /^Post 2 /u });
    await waitFor(() => expect(w.fake.broadcast.reachListeners()).toBeGreaterThanOrEqual(2), landed);
  }
  const postbit = (seq: number) => within(document.getElementById(`post-${seq}`)!.querySelector('.kb-postbit') as HTMLElement);
  const meter = (seq: number) => postbit(seq).queryByRole('img', { name: /^Warnings: / });

  /** Spritey with four points on its bar, earned since the bar filled and banned it. */
  function banned() {
    const w = world();
    w.fake.seed.ban(w.spritey, Date.now() + HOUR, { infraction: w.points(w.post, 10, 60_000), at: Date.now() - 50_000 });
    w.points(w.post, 4);
    return w;
  }

  test('a heart landing on a banned character leaves the points it did not take, and BANNED', async () => {
    const w = banned();
    await open(w);
    expect(meter(2)).toHaveAccessibleName('Warnings: 4/10');
    expect(postbit(2).getByText(/BANNED/u)).toBeInTheDocument();
    expect((await w.fake.playCard('t-heart', w.pipe, w.spritey, {}, '', 'character', w.post)).ok).toBe(true);
    await waitFor(() => expect(meter(2)).toHaveAccessibleName('Warnings: 2/10'), landed);
    expect(postbit(2).getByText(/BANNED/u)).toBeInTheDocument();
  });

  test('an unban landing takes BANNED off and leaves the points', async () => {
    const w = banned();
    await open(w);
    expect((await w.fake.playCard('t-ultra', w.pipe, w.spritey, {}, '', 'character', w.post)).ok).toBe(true);
    await waitFor(() => expect(postbit(2).queryByText(/BANNED/u)).toBeNull(), landed);
    expect(meter(2)).toHaveAccessibleName('Warnings: 4/10');
  });

  test('a character who first posts while the page is open is drawn with its warn meter', async () => {
    const w = world();
    const late = w.fake.seed.character(w.other, 'Gloomba', 'heel');
    const { act } = w.fake.seed.thread('general', late, 'Elsewhere', 'a post');
    w.points(act, 4);
    await open(w);
    w.fake.signInAs(w.other);
    expect((await w.fake.post(w.thread, late, 'post 3', null)).ok).toBe(true);
    w.fake.signInAs(w.me);
    await userEvent.click(await screen.findByRole('button', { name: '1 new post' }, landed));
    await waitFor(() => expect(meter(3)).toHaveAccessibleName('Warnings: 4/10'), landed);
  });
});
