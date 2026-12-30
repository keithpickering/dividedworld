/**
 * Rankings at /rankings (the web plan's glass amendment to Task 10): the season's public standings
 * in their order, the player's own rows marked with their classes, another character's class only
 * as its player made it public. Its requests are the same for every player but the own-row read,
 * so nothing it asks for or shows is computed from another player's private rows.
 */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { useLayoutEffect, useState } from 'react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { usePlayer } from '../player.tsx';
import type { Fake } from '../data/fake.ts';
import { buildWorld, renderIn } from '../test-world.tsx';
import { Link, useLocation } from '../router.tsx';
import { RankingsScreen as RankingsFromDoc } from './Rankings.tsx';
import { useMemo } from 'react';
import { useKayfa } from '../context.tsx';
import { loadSeason, seasonKey } from '../glass-docs.ts';
import { isSignedOutDoc } from '../screen-docs.ts';
import { Routes, type Route } from '../routes.tsx';
import { SignInPrompt } from '../mini.tsx';
import userEvent from '@testing-library/user-event';
import { addressOf } from '../router.tsx';
import { readFileSync } from 'node:fs';
import { readEntrants } from '../glass/entrants.ts';

function Where() {
  const l = useLocation();
  return <output data-testid="where">{addressOf(l)}</output>;
}

/**
 * The Rankings tab as the app draws it: the season page's route loads the document (`/rankings` is the same page, as the old address), and the
 * tab is drawn from it. `season` and `character` are the address's, as the season page passes them.
 */
function RankingsScreen({ embedded = false, season, character, href }: { readonly embedded?: boolean; readonly season?: number; readonly character?: string; readonly href?: (page: number) => string } = {}) {
  const { api } = useKayfa();
  const routes = useMemo<readonly Route[]>(() => {
    const env = { api, signedIn: async () => (await api.session()).signedIn };
    const load = ({ query }: { readonly query: URLSearchParams }) => loadSeason(env, query, () => Promise.resolve());
    const draw = (_: unknown, doc?: unknown) => (isSignedOutDoc(doc) ? <SignInPrompt /> : <RankingsFromDoc doc={doc as never} embedded={embedded} season={season} character={character} {...(href ? { href } : {})} />);
    return ['/season', '/rankings'].map((path) => ({ path, load, key: (_: unknown, query: URLSearchParams) => seasonKey(query), render: draw }));
  }, [api, embedded, season, character, href]);
  return <Routes routes={routes} />;
}

const at = (day: number, hour = 12) => Date.UTC(2026, 9, day, hour);

function world() {
  const fake = buildWorld();
  const { seed } = fake;
  seed.season({ number: 1 });
  const me = seed.account('me');
  const other = seed.account('other');
  const pipe = seed.character(me, 'Pipewrench', 'heel', { at: at(1) });
  const spritey = seed.character(other, 'Spritey', 'face', { at: at(1) });
  const gloomba = seed.character(other, 'Gloomba', 'heel', { at: at(1) });
  const quiet = seed.character(other, 'Quiet', 'face', { at: at(1) });
  const system = seed.thread('announcements', null, 'Turns', 'All of them.', { at: at(1) });
  const said = seed.thread('general', spritey, 'here it is', 'Fine.', { at: at(3) });
  seed.reveal(spritey, said.thread, { at: at(3, 13) });
  const gloat = seed.thread('general', gloomba, 'me too', 'Fine.', { at: at(5) });
  seed.reveal(gloomba, gloat.thread, { at: at(5, 13) });
  /* A Turn announced before Gloomba's reveal changes nothing it says; one after Spritey's makes it out of date. */
  seed.announceTurn(gloomba, system.thread, { at: at(4) });
  seed.announceTurn(spritey, system.thread, { at: at(20, 8) });
  seed.settle({ at: at(29, 8), standings: { [spritey]: 650, [pipe]: 330, [gloomba]: 180, [quiet]: 40 } });
  return { fake, me, other, pipe, spritey, gloomba, quiet };
}

afterEach(() => { vi.restoreAllMocks(); });

/** A season of `count` characters, named in order, signed in as their player. */
function crowd(count: number) {
  const fake = buildWorld();
  const account = fake.seed.account('x');
  for (let i = 0; i < count; i++) fake.seed.character(account, `Name ${String(i).padStart(3, '0')}`, 'face', { at: at(1) });
  fake.signInAs(account);
  return fake;
}

/** Move to an address as Back or Forward does, which the router hears. */
const goTo = (path: string) => act(() => {
  window.history.pushState(null, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
});

const bodyRows = () => screen.getAllByRole('row').slice(1);
const rowOf = (name: string) => bodyRows().find((r) => within(r).queryByRole('rowheader', { name: new RegExp(`^${name}`, 'u') }))!;
const names = () => bodyRows().map((r) => within(r).getByRole('link').textContent);

/** Season 1 ended Oct 30 with `count` characters ranked and results landed; season 2 is open. Signed in as the owner of the character named `Name 060`. */
function finished(count = 120) {
  const fake = buildWorld();
  const { seed } = fake;
  const me = seed.account('me');
  const other = seed.account('other');
  const ids: string[] = [];
  for (let i = 0; i < count; i++) ids.push(seed.character(i === 60 ? me : other, `Name ${String(i).padStart(3, '0')}`, 'face', { at: at(1) }));
  const shown = [
    { kind: 'reveal' as const, act: 'a1', at: new Date(at(3)).toISOString(), class: 'heel', was: null },
    { kind: 'turn' as const, act: 'a2', at: new Date(at(9)).toISOString(), class: null, was: null },
  ];
  const current = [{ kind: 'reveal' as const, act: 'a3', at: new Date(at(5)).toISOString(), class: 'face', was: null }];
  seed.season({ number: 1, endsAt: new Date(at(30)).toISOString() });
  seed.season({ number: 2, startsAt: new Date(at(30)).toISOString() });
  seed.seasonResults(1, ids.map((character, i) => ({ character, place: i + 1, standing: 1000 - i, shown: i === 0 ? shown : i === 2 ? current : [] })), { at: at(30, 9) });
  fake.signInAs(me);
  return { fake, ids, me };
}

describe('a finished season', () => {
  test('draws its first page of fifty, headed with its number, final standings and end date', async () => {
    const w = finished();
    renderIn(w.fake, <RankingsScreen embedded season={1} />, { path: '/season?tab=rankings&season=1' });
    await waitFor(() => expect(bodyRows()).toHaveLength(50));
    expect(screen.getByText('Season 1 · Final standings · Ended Oct 30')).toBeInTheDocument();
    expect(names()[0]).toBe('Name 000');
    expect(names()[49]).toBe('Name 049');
    expect(screen.getByText(/Page 1 of 3/u)).toBeInTheDocument();
  });

  test('shows the class its player made public unless a Turn was announced after it, and no class for anyone else', async () => {
    const w = finished();
    renderIn(w.fake, <RankingsScreen embedded season={1} />, { path: '/season?tab=rankings&season=1' });
    await waitFor(() => expect(bodyRows()).toHaveLength(50));
    const first = rowOf('Name 000');
    expect(first).toHaveTextContent('Not revealed');
    expect(first).not.toHaveTextContent('Heel');
    expect(first).not.toHaveTextContent('Has Turned since');
    const third = rowOf('Name 002');
    expect(third).toHaveTextContent('Face');
    expect(within(third).getByText('Revealed Oct 5')).toBeInTheDocument();
    expect(rowOf('Name 001')).toHaveTextContent('Not revealed');
  });

  test('the select is labeled Season, lists this season as now and then the finished ones, and navigates with replace', async () => {
    const w = finished();
    const user = userEvent.setup();
    renderIn(w.fake, <><RankingsScreen embedded season={1} /><Where /></>, { path: '/season?tab=rankings&season=1' });
    const select = await screen.findByRole('combobox', { name: 'Season' });
    expect(select.tagName).toBe('SELECT');
    expect([...select.querySelectorAll('option')].map((o) => o.textContent)).toEqual(['Season 2 (now)', 'Season 1']);
    expect(select).toHaveValue('1');
    const before = window.history.length;
    await user.selectOptions(select, 'Season 2 (now)');
    expect(screen.getByTestId('where')).toHaveTextContent('/season?tab=rankings');
    expect(screen.getByTestId('where')).not.toHaveTextContent('season=');
    expect(window.history.length).toBe(before);
  });

  test('a character in the link opens the page holding its row, highlighted, and marks the player\'s own', async () => {
    const w = finished();
    renderIn(w.fake, <RankingsScreen embedded season={1} character={w.ids[60]} />, { path: `/season?tab=rankings&season=1&character=${w.ids[60]}` });
    await waitFor(() => expect(screen.getByText(/Page 2 of 3/u)).toBeInTheDocument());
    const row = rowOf('Name 060');
    expect(row).toHaveAttribute('data-kb-highlight');
    expect(row).toHaveAttribute('aria-current', 'true');
    /* The player's own characters are the provider's (boot's, in the app). */
    expect(await within(row).findByText('Yours')).toBeInTheDocument();
    expect(bodyRows().filter((r) => r.hasAttribute('data-kb-highlight'))).toHaveLength(1);
    expect(names()[0]).toBe('Name 050');
  });

  test('the pager keeps to the season', async () => {
    const w = finished();
    renderIn(w.fake, <RankingsScreen embedded season={1} href={(p) => `/season?tab=rankings&season=1&page=${p}`} />, { path: '/season?tab=rankings&season=1' });
    expect(await screen.findByRole('link', { name: 'Next page' })).toHaveAttribute('href', '/season?tab=rankings&season=1&page=2');
  });

  test('one that ended with no character says the page is empty, and never that a new character shows there', async () => {
    const w = finished(0);
    renderIn(w.fake, <RankingsScreen embedded season={1} />, { path: '/season?tab=rankings&season=1' });
    expect(await screen.findByText('Nothing on this page.')).toBeInTheDocument();
    expect(screen.queryByText(/No characters? /u)).toBeNull();
  });

  test('the current season, named or not, is today\'s standings', async () => {
    const w = finished(3);
    renderIn(w.fake, <RankingsScreen embedded season={2} />, { path: '/season?tab=rankings&season=2' });
    await screen.findByRole('table');
    expect(screen.queryByText(/Final standings/u)).toBeNull();
    expect(screen.getByRole('combobox', { name: 'Season' })).toHaveValue('');
  });

  test('a season with no final standings is a document that is not there: the router says nothing is here', async () => {
    const w = finished(3);
    renderIn(w.fake, <RankingsScreen embedded season={7} />, { path: '/season?tab=rankings&season=7' });
    expect(await screen.findByRole('heading', { name: 'There is no page at this address.' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Name 000' })).toBeNull();
  });
});

/** What the season page does: the season and character come from the address, so a change of the choice changes the props. */
function Host() {
  const { query } = useLocation();
  const s = Number.parseInt(query.get('season') ?? '', 10);
  return <RankingsScreen embedded season={Number.isNaN(s) ? undefined : s} character={query.get('character') ?? undefined} />;
}

describe('a finished season, beyond what the eye sees', () => {
  test('the season choice keeps keyboard focus when it changes: the old table stays until the new one lands, and the select is never replaced', async () => {
    const w = finished();
    const user = userEvent.setup();
    renderIn(w.fake, <Host />, { path: '/season?tab=rankings&season=1' });
    const select = await screen.findByRole('combobox', { name: 'Season' });
    select.focus();
    const real = w.fake.seasonPage.bind(w.fake);
    let answer: () => void = () => {};
    vi.spyOn(w.fake, 'seasonPage').mockImplementationOnce(async (...args) => { await new Promise<void>((resolve) => { answer = resolve; }); return real(...args); });
    await user.selectOptions(select, 'Season 2 (now)');
    /* While it loads: the same select, still focused, and the table of the season shown until the new one has landed. */
    expect(screen.getByRole('combobox', { name: 'Season' })).toBe(select);
    expect(document.activeElement).toBe(select);
    expect(screen.getByText(/Final standings/u)).toBeInTheDocument();
    await act(async () => { answer(); });
    await screen.findByRole('table');
    expect(screen.queryByText(/Final standings/u)).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent("Showing Season 2's standings.");
    expect(screen.getByRole('combobox', { name: 'Season' })).toBe(select);
    expect(document.activeElement).toBe(select);
  });

  test('the highlighted row says so in words, not only in color, and is scrolled into view', async () => {
    const w = finished();
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    try {
      renderIn(w.fake, <RankingsScreen embedded season={1} character={w.ids[60]} />, { path: `/season?tab=rankings&season=1&character=${w.ids[60]}` });
      await waitFor(() => expect(screen.getByText(/Page 2 of 3/u)).toBeInTheDocument());
      expect(within(rowOf('Name 060')).getByText('(the character you followed)')).toBeInTheDocument();
      expect(within(rowOf('Name 061')).queryByText('(the character you followed)')).toBeNull();
      /* The scroll is a passive effect, which can run after the table is in the DOM and the wait above has resolved. */
      await waitFor(() => expect(scroll).toHaveBeenCalled());
      expect(scroll).toHaveBeenCalledTimes(1);
      expect(scroll.mock.contexts[0]).toBe(rowOf('Name 060'));
    } finally {
      delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
    }
  });

  test('reached by Back, the highlighted row is not scrolled to: the page is where it was read (#2931)', async () => {
    const w = finished();
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    const linked = `/season?tab=rankings&season=1&character=${w.ids[60]}`;
    function Away() {
      const { path } = useLocation();
      return path === '/season' ? <><Link to="/away">away</Link><RankingsScreen embedded season={1} character={w.ids[60]} /></> : <p>gone</p>;
    }
    try {
      renderIn(w.fake, <Away />, { path: linked });
      await waitFor(() => expect(scroll).toHaveBeenCalledTimes(1));
      await userEvent.click(screen.getByRole('link', { name: 'away' }));
      await screen.findByText('gone');
      act(() => window.history.back());
      await waitFor(() => expect(screen.getByText('(the character you followed)')).toBeInTheDocument());
      await act(async () => { await new Promise((done) => setTimeout(done, 20)); });
      expect(scroll).toHaveBeenCalledTimes(1);
    } finally {
      delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
    }
  });

  test('a re-render of the screen does not scroll the highlighted row again', async () => {
    const w = finished();
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    function Again() {
      const [n, setN] = useState(0);
      return <><button type="button" onClick={() => setN(n + 1)}>again {n}</button><RankingsScreen embedded season={1} character={w.ids[60]} /></>;
    }
    try {
      renderIn(w.fake, <Again />, { path: `/season?tab=rankings&season=1&character=${w.ids[60]}` });
      await waitFor(() => expect(scroll).toHaveBeenCalledTimes(1));
      await userEvent.click(screen.getByRole('button', { name: /^again/u }));
      await screen.findByRole('button', { name: 'again 1' });
      await act(async () => { await Promise.resolve(); });
      expect(scroll).toHaveBeenCalledTimes(1);
    } finally {
      delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
    }
  });

  test('a linked character with no row that season is said plainly above the table', async () => {
    const w = finished(3);
    const stranger = w.fake.seed.character(w.me, 'Latecomer', 'face', { at: at(31) });
    renderIn(w.fake, <RankingsScreen embedded season={1} character={stranger} />, { path: `/season?tab=rankings&season=1&character=${stranger}` });
    const note = await screen.findByText('That character has no row in Season 1\'s final standings.');
    const table = await screen.findByRole('table');
    expect(note.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(bodyRows().filter((r) => r.hasAttribute('data-kb-highlight'))).toHaveLength(0);
  });

  test('a mask that finished at 0 or below is listed unplaced, after the placed ones by standing, and the page says why (#492)', async () => {
    const fake = buildWorld();
    const { seed } = fake;
    const me = seed.account('me');
    const top = seed.character(me, 'Top', 'face', { at: at(1) });
    const idle = seed.character(me, 'Idle', 'face', { at: at(1) });
    const idler = seed.character(me, 'Abed', 'face', { at: at(1) });
    const owes = seed.character(me, 'Owes', 'heel', { at: at(1) });
    seed.season({ number: 1, endsAt: new Date(at(30)).toISOString() });
    seed.season({ number: 2, startsAt: new Date(at(30)).toISOString() });
    seed.seasonResults(1, [
      { character: owes, place: null, standing: -40 }, { character: idle, place: null, standing: 0 },
      { character: top, place: 1, standing: 500 }, { character: idler, place: null, standing: 0 },
    ], { at: at(30, 9) });
    fake.signInAs(me);
    renderIn(fake, <RankingsScreen embedded season={1} character={owes} />, { path: `/season?tab=rankings&season=1&character=${owes}` });
    await waitFor(() => expect(bodyRows()).toHaveLength(4));
    expect(names()).toEqual(['Top', 'Abed', 'Idle', 'Owes']);
    const place = (name: string) => rowOf(name).querySelector('.kb-rankings-place')!;
    expect(place('Top')).toHaveTextContent(/^1$/u);
    for (const name of ['Abed', 'Idle', 'Owes']) expect(within(place(name) as HTMLElement).getByText('Unplaced')).toHaveClass('kb-visually-hidden');
    expect(screen.getByText(/A character that finished at 0 Aura or below takes no place\./u)).toBeInTheDocument();
    /* The linked character has its row, unplaced: that is not "no row". */
    expect(screen.queryByText(/has no row in Season 1/u)).toBeNull();
    expect(rowOf('Owes')).toHaveAttribute('data-kb-highlight');
  });

  test('the season choice\'s layout does not depend on the order of the stylesheets', () => {
    const css = readFileSync('engine/ui/rankings/rankings.css', 'utf8');
    expect(css).toMatch(/^\.kb-rankings \.kb-rankings-choice \{/mu);
    expect(css).not.toMatch(/^\.kb-rankings-choice \{/mu);
  });
});

describe('Rankings', () => {
  test('a character standing at 0 or below holds no place on today\'s standings, as the results will list it (#492)', async () => {
    const w = world();
    const idle = w.fake.seed.character(w.other, 'Idle', 'face', { at: at(1) });
    const owes = w.fake.seed.character(w.other, 'Owes', 'face', { at: at(1) });
    w.fake.seed.settle({ at: at(29, 9), standings: { [owes]: -20 } });
    w.fake.signInAs(w.me);
    renderIn(w.fake, <RankingsScreen />, { path: '/rankings' });
    await screen.findByRole('table');
    expect(names().slice(-2)).toEqual(['Idle', 'Owes']);
    expect(rowOf('Quiet').querySelector('.kb-rankings-place')).toHaveTextContent(/^4$/u);
    expect(within(rowOf('Idle').querySelector('.kb-rankings-place') as HTMLElement).getByText('Unplaced')).toBeInTheDocument();
    expect(within(rowOf('Owes').querySelector('.kb-rankings-place') as HTMLElement).getByText('Unplaced')).toBeInTheDocument();
    expect(screen.getByText(/A character at 0 Aura or below takes no place\./u)).toBeInTheDocument();
  });

  test('a character with no reveal shows no class', async () => {
    const w = world();
    w.fake.signInAs(w.me);
    renderIn(w.fake, <RankingsScreen />, { path: '/rankings' });
    await screen.findByRole('table');
    const row = rowOf('Quiet');
    expect(within(row).getByText('Not revealed')).toBeInTheDocument();
    expect(row).not.toHaveTextContent(/Face|Heel/u);
  });

  test('a revealed class shows with the reveal\'s date, and a later announced Turn clears it', async () => {
    const w = world();
    w.fake.signInAs(w.me);
    renderIn(w.fake, <RankingsScreen />, { path: '/rankings' });
    await screen.findByRole('table');
    const spritey = rowOf('Spritey');
    expect(within(spritey).getByText('Not revealed')).toBeInTheDocument();
    expect(spritey).not.toHaveTextContent('Face');
    expect(spritey).not.toHaveTextContent('Revealed Oct 3');
    expect(spritey).not.toHaveTextContent('Has Turned');
    const gloomba = rowOf('Gloomba');
    expect(gloomba).toHaveTextContent('Heel');
    expect(within(gloomba).getByText('Revealed Oct 5')).toBeInTheDocument();
    expect(within(gloomba).queryByText(/Has Turned/u)).toBeNull();
  });

  test('the player\'s own rows are marked Yours, with their classes now, and no one else\'s', async () => {
    const w = world();
    w.fake.signInAs(w.me);
    renderIn(w.fake, <RankingsScreen />, { path: '/rankings' });
    await screen.findByRole('table');
    expect(await within(rowOf('Pipewrench')).findByText('Yours')).toBeInTheDocument();
    expect(rowOf('Pipewrench')).toHaveTextContent('Heel');
    expect(screen.getAllByText('Yours')).toHaveLength(1);
  });

  test('the order is the standings\' order whoever is signed in', async () => {
    const w = world();
    const order = (await w.fake.standingsPage(0, 50)).map((s) => s.name);
    expect(order).toEqual(['Spritey', 'Pipewrench', 'Gloomba', 'Quiet']);
    for (const account of [w.me, w.other]) {
      w.fake.signInAs(account);
      const { unmount } = renderIn(w.fake, <RankingsScreen />, { path: '/rankings' });
      await screen.findByRole('table');
      expect(names()).toEqual(order);
      unmount();
    }
  });

  test('the page\'s requests are the same for every player apart from the player\'s own rows', async () => {
    const w = world();
    /** Every call the screen makes on the backend, with its arguments, in order. */
    /* A callback, or a listener object made of them (subscribeAccount's, subscribeReach's), is fresh on each render: recorded as one, not by its identity. */
    const callback = (a: unknown) => (typeof a === 'function' ? 'a function' : typeof a === 'object' && a !== null && Object.values(a).length > 0 && Object.values(a).every((v) => typeof v === 'function') ? 'listeners' : a);
    const recorded = async (account: string) => {
      w.fake.signInAs(account);
      const calls: { readonly name: string; readonly args: readonly unknown[] }[] = [];
      const api = new Proxy(w.fake, {
        get(target, key, receiver) {
          const value = Reflect.get(target, key, receiver) as unknown;
          if (typeof value !== 'function' || typeof key !== 'string') return value;
          return (...args: unknown[]) => { calls.push({ name: key, args: args.map(callback) }); return (value as (...a: unknown[]) => unknown).apply(target, args); };
        },
      }) as Fake;
      const { unmount } = renderIn(api, <RankingsScreen />, { path: '/rankings' });
      /* The table is drawn once every read has answered. */
      await screen.findByRole('table');
      unmount();
      return calls;
    };
    const mine = await recorded(w.me);
    const theirs = await recorded(w.other);
    const own = (c: { readonly name: string }) => c.name === 'myCharacters';
    expect(mine.filter((c) => !own(c))).toEqual(theirs.filter((c) => !own(c)));
    /* One request for the page, asked the same for every player. */
    expect(mine.filter((c) => c.name === 'seasonPage').map((c) => c.args)).toEqual([['rankings', null, null, null]]);
    /* The reveals and the Turns come for the page's characters, the player's own among them, in the standings' order. */
    const page = [w.spritey, w.pipe, w.gloomba, w.quiet];
    w.fake.signInAs(w.me);
    const doc = (await w.fake.seasonPage('rankings', null, null, null))!;
    if (doc.tab !== 'standings') throw new Error('the standings');
    expect(doc.standings.map((x) => x.character)).toEqual(page);
  });

  test('pages fifty to a page with ?page=, linked from one count', async () => {
    const fake = buildWorld();
    const account = fake.seed.account('x');
    for (let i = 0; i < 120; i++) fake.seed.character(account, `Name ${String(i).padStart(3, '0')}`, 'face', { at: at(1) });
    fake.signInAs(account);
    renderIn(fake, <RankingsScreen />, { path: '/rankings?page=3' });
    await waitFor(() => expect(bodyRows()).toHaveLength(20));
    expect(screen.getByText(/Page 3 of 3/u)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Previous page' })).toHaveAttribute('href', '/rankings?page=2');
  });

  test('a season of exactly fifty is one page with no pager, and fifty-one is two', async () => {
    const { unmount } = renderIn(crowd(50), <RankingsScreen />, { path: '/rankings' });
    await waitFor(() => expect(bodyRows()).toHaveLength(50));
    expect(screen.queryByRole('navigation', { name: 'Pages of the rankings' })).toBeNull();
    unmount();
    renderIn(crowd(51), <RankingsScreen />, { path: '/rankings' });
    await waitFor(() => expect(bodyRows()).toHaveLength(50));
    const pager = screen.getByRole('navigation', { name: 'Pages of the rankings' });
    expect(pager).toHaveTextContent('Page 1 of 2');
    expect(within(pager).getByRole('link', { name: 'Next page' })).toHaveAttribute('href', '/rankings?page=2');
  });

  test('a page change is a load: the old page stays until the new one lands', async () => {
    const fake = crowd(120);
    renderIn(fake, <RankingsScreen />, { path: '/rankings' });
    await screen.findByRole('link', { name: 'Name 000' });
    /* Page 2 is asked for and not yet answered. */
    const real = fake.seasonPage.bind(fake);
    let answer: () => void = () => {};
    const page = vi.spyOn(fake, 'seasonPage').mockImplementationOnce(async (...args) => { await new Promise<void>((resolve) => { answer = resolve; }); return real(...args); });
    await goTo('/rankings?page=2');
    expect(page).toHaveBeenLastCalledWith('rankings', null, null, 2);
    expect(screen.getByRole('link', { name: 'Name 000' })).toBeInTheDocument();
    await act(async () => { answer(); });
    expect(await screen.findByRole('link', { name: 'Name 050' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Name 000' })).toBeNull();
  });

  test('a failed read is the router\'s: the page cannot be displayed, and Try again reads it again', async () => {
    const fake = crowd(120);
    vi.spyOn(fake, 'seasonPage').mockRejectedValueOnce(new Error('the network dropped'));
    renderIn(fake, <RankingsScreen />, { path: '/rankings' });
    expect(await screen.findByRole('heading', { name: 'The page cannot be displayed' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('link', { name: 'Name 000' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'The page cannot be displayed' })).toBeNull();
  });

  test('another account signing in reads the page again, with that account\'s own rows', async () => {
    const w = world();
    w.fake.signInAs(w.me);
    renderIn(w.fake, <RankingsScreen />, { path: '/rankings' });
    await screen.findByRole('table');
    expect(await within(rowOf('Pipewrench')).findByText('Yours')).toBeInTheDocument();
    await act(async () => { w.fake.signInAs(w.other); });
    await waitFor(() => expect(within(rowOf('Spritey')).queryByText('Yours')).not.toBeNull());
    expect(within(rowOf('Pipewrench')).queryByText('Yours')).toBeNull();
  });

  test('no commit after another account signs in paints the last account\'s marks or classes', async () => {
    const w = world();
    w.fake.signInAs(w.me);
    /*
     * Read the page in every commit once the new account is known, after the DOM is written and
     * before any effect of the screen's runs: what a first paint would show.
     */
    const painted: string[][] = [];
    function Probe() {
      const { account } = usePlayer().session;
      useLayoutEffect(() => {
        if (account === w.other) painted.push([...document.querySelectorAll('.kb-rankings-table tr[data-kb-own], .kb-rankings-table [data-kb-tone="class"]:not(.kb-rankings-revealed)')].map((el) => el.closest('tr')?.querySelector('a')?.textContent ?? ''));
      });
      return null;
    }
    renderIn(w.fake, <><RankingsScreen /><Probe /></>, { path: '/rankings' });
    await screen.findByRole('table');
    expect(await within(rowOf('Pipewrench')).findByText('Yours')).toBeInTheDocument();
    await act(async () => { w.fake.signInAs(w.other); });
    await waitFor(() => expect(within(rowOf('Spritey')).queryByText('Yours')).not.toBeNull());
    expect(painted.length).toBeGreaterThan(0);
    for (const marked of painted) expect(marked).not.toContain('Pipewrench');
  });

  test('no commit after a page change paints the last page\'s rows', async () => {
    const fake = crowd(120);
    const painted: string[] = [];
    function Probe() {
      const { query } = useLocation();
      useLayoutEffect(() => {
        if (query.get('page') === '2') painted.push(...[...document.querySelectorAll('.kb-rankings-name a')].map((a) => a.textContent ?? ''));
      });
      return null;
    }
    renderIn(fake, <><RankingsScreen /><Probe /></>, { path: '/rankings' });
    await screen.findByRole('link', { name: 'Name 000' });
    await goTo('/rankings?page=2');
    await screen.findByRole('link', { name: 'Name 050' });
    expect(painted).not.toContain('Name 000');
  });

  test('one page has no pager, and a page past the end says so and links back to the first', async () => {
    const w = world();
    w.fake.signInAs(w.me);
    const { unmount } = renderIn(w.fake, <RankingsScreen />, { path: '/rankings' });
    await screen.findByRole('table');
    expect(screen.queryByRole('navigation', { name: 'Pages of the rankings' })).toBeNull();
    unmount();
    renderIn(w.fake, <RankingsScreen />, { path: '/rankings?page=9' });
    expect(await screen.findByText('Nothing on this page.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'First page' })).toHaveAttribute('href', '/rankings');
  });

  test('an empty season says so, and a signed-out visitor is asked to sign in', async () => {
    const fake = buildWorld();
    fake.seed.season({ number: 1 });
    fake.signInAs(fake.seed.account('x'));
    const { unmount } = renderIn(fake, <RankingsScreen />, { path: '/rankings' });
    expect(await screen.findByText('No characters yet. A new character shows here as soon as it is made.')).toBeInTheDocument();
    unmount();
    fake.signInAs(null);
    renderIn(fake, <RankingsScreen />, { path: '/rankings' });
    expect(await screen.findByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/sign-in');
  });
});

/*
 * Rankings on the parts (the glass look plan, Task 9; the glass language design, sections 8 and 9): the standings stand in a `Pane`, a row's link
 * is the lit state's (`kb-glass-lit`), a class's chip is a `Tag`, and a row under the pointer or the keys is lit across its whole width,
 * its tags inverted as the reference board draws them. Nothing a row shows or carries is new: the markup of the player's row differs from another's
 * only by the marks the page has always drawn for it.
 */
describe('Rankings on the parts', () => {
  const sheet = () => readFileSync('engine/ui/rankings/rankings.css', 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');

  test('the standings stand in a pane', async () => {
    const w = world();
    w.fake.signInAs(w.me);
    renderIn(w.fake, <RankingsScreen />, { path: '/rankings' });
    const table = await screen.findByRole('table');
    const pane = table.closest('.kb-glass-pane');
    expect(pane).not.toBeNull();
    expect(pane).toHaveAttribute('data-kb-pane', 'pane');
    expect(pane).toHaveClass('kb-rankings-board');
  });

  test('each row\'s link is lit by the lit state, and the name is all it holds: nothing stretched over the row', async () => {
    const w = world();
    w.fake.signInAs(w.me);
    renderIn(w.fake, <RankingsScreen />, { path: '/rankings' });
    await screen.findByRole('table');
    for (const row of bodyRows()) {
      const link = within(row).getByRole('link');
      expect(link).toHaveClass('kb-glass-lit', 'kb-rankings-link');
      expect(link.querySelector('.kb-rankings-hit')).toBeNull();
      expect(link.children).toHaveLength(0);
      expect(row.querySelectorAll('a')).toHaveLength(1);
      /* The other cells are not inside the link, so they are text a reader can select. */
      for (const cell of row.querySelectorAll('td')) expect(cell.closest('a')).toBeNull();
    }
  });

  describe('a press elsewhere on the row (#1496: the name is the link)', () => {
    const open = async () => {
      const w = world();
      w.fake.signInAs(w.me);
      const user = userEvent.setup();
      renderIn(w.fake, <><RankingsScreen /><Where /></>, { path: '/rankings' });
      await screen.findByRole('table');
      const row = rowOf('Gloomba');
      return { user, row, to: within(row).getByRole('link').getAttribute('href')! };
    };
    const where = () => screen.getByTestId('where').textContent;
    afterEach(() => { window.getSelection()?.removeAllRanges(); });

    test('opens the character, as the name\'s link does', async () => {
      const { user, row, to } = await open();
      await user.click(row.querySelector('td.kb-rankings-place')!);
      await waitFor(() => expect(where()).toBe(to));
    });

    test('opens it from the standing and the class cells too', async () => {
      const { user, row, to } = await open();
      await user.click(row.querySelector('td.kb-rankings-standing')!);
      await waitFor(() => expect(where()).toBe(to));
      await goTo('/rankings');
      await waitFor(() => expect(where()).toBe('/rankings'));
      await user.click(rowOf('Gloomba').querySelector('td.kb-rankings-cls')!);
      await waitFor(() => expect(where()).toBe(to));
    });

    test('does not open the character when the press ends a text selection', async () => {
      const { row } = await open();
      const cell = row.querySelector('td.kb-rankings-standing')!;
      window.getSelection()!.selectAllChildren(cell);
      expect(window.getSelection()!.toString()).not.toBe('');
      fireEvent.click(cell);
      expect(where()).toBe('/rankings');
    });

    test('a selection standing in another row does not hold this row\'s press back', async () => {
      const { user, row, to } = await open();
      window.getSelection()!.selectAllChildren(rowOf('Spritey').querySelector('td.kb-rankings-standing')!);
      await user.click(row.querySelector('td.kb-rankings-place')!);
      await waitFor(() => expect(where()).toBe(to));
    });

    test('does not open on a modifier-click or a press of another button elsewhere on the row; the link keeps its own', async () => {
      const { row } = await open();
      const cell = row.querySelector('td.kb-rankings-place')!;
      for (const init of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }, { button: 2 }]) fireEvent.click(cell, init);
      expect(where()).toBe('/rankings');
      /* On the link a modified click is the browser's: the link does not navigate in place, and the row does not add a second move. */
      const link = within(row).getByRole('link');
      expect(fireEvent.click(link, { ctrlKey: true })).toBe(true);
      expect(where()).toBe('/rankings');
    });

    test('the link\'s own click is the link\'s alone: one move, and the row adds none', async () => {
      const { user, row, to } = await open();
      const push = vi.spyOn(window.history, 'pushState');
      await user.click(within(row).getByRole('link'));
      await waitFor(() => expect(where()).toBe(to));
      expect(push.mock.calls.filter(([, , url]) => String(url) === to)).toHaveLength(1);
    });

    test('keyboard is unchanged: the link is the row\'s one tab stop, and the row is no new focusable', async () => {
      const { user, row } = await open();
      expect(row).not.toHaveAttribute('tabindex');
      expect(row.querySelectorAll('[tabindex], button, input, select, textarea, a[href]')).toHaveLength(1);
      await user.tab();
      expect(within(rowOf('Spritey')).getByRole('link')).toHaveFocus();
    });
  });

  test('"Yours" is a screen reader\'s word and no badge, and stays in the accessible name of the row header where it was', async () => {
    const w = world();
    w.fake.signInAs(w.me);
    renderIn(w.fake, <RankingsScreen />, { path: '/rankings' });
    await screen.findByRole('table');
    const header = await within(rowOf('Pipewrench')).findByRole('rowheader', { name: 'Pipewrench Yours' });
    const yours = within(header).getByText('Yours');
    expect(yours).toHaveClass('kb-visually-hidden');
    expect(header.querySelector('.kb-glass-tag')).toBeNull();
    expect(rowOf('Pipewrench')).toHaveAttribute('data-kb-own');
    expect(header.querySelector('.kb-glass-lit')).toBe(within(header).getByRole('link'));
    expect(screen.getAllByText('Yours')).toHaveLength(1);
  });

  test('the player\'s own class is a filled class Tag, and a public reveal is the same Tag drawn as an outline', async () => {
    const w = world();
    w.fake.signInAs(w.me);
    renderIn(w.fake, <RankingsScreen />, { path: '/rankings' });
    await screen.findByRole('table');
    await within(rowOf('Pipewrench')).findByText('Yours');
    const own = within(rowOf('Pipewrench')).getByText('Heel').closest('.kb-glass-tag')!;
    expect(own).toHaveAttribute('data-kb-tone', 'class');
    expect(own).not.toHaveClass('kb-rankings-revealed');
    expect(own.getAttribute('style')).toContain('--kb-glass-class-heel-fill');
    const said = within(rowOf('Gloomba')).getByText('Heel').closest('.kb-glass-tag')!;
    expect(said).toHaveAttribute('data-kb-tone', 'class');
    expect(said).toHaveClass('kb-rankings-revealed');
  });

  test('a row carries the same markup whoever owns it: the marks the page has always drawn for the player\'s own are all that differ', async () => {
    const w = world();
    w.fake.signInAs(w.me);
    renderIn(w.fake, <RankingsScreen />, { path: '/rankings' });
    await screen.findByRole('table');
    await within(rowOf('Pipewrench')).findByText('Yours');
    const shape = (row: HTMLElement) => {
      const own = row.hasAttribute('data-kb-own');
      const clone = row.cloneNode(true) as HTMLElement;
      /* What a row draws for the player's own: its mark on the row, "Yours", the chip of its class, and the neon edge of its face (the list faces design). */
      clone.removeAttribute('data-kb-own');
      clone.querySelectorAll('.kb-list-face').forEach((el) => el.removeAttribute('data-kb-own'));
      within(clone).queryAllByText('Yours').forEach((el) => el.remove());
      clone.querySelectorAll('.kb-glass-tag').forEach((el) => el.remove());
      clone.querySelectorAll('.kb-rankings-stated, .kb-rankings-cls > *').forEach((el) => el.remove());
      return { own, html: clone.outerHTML.replace(/>[^<]*</gu, '><').replace(/\s+/gu, ' ') };
    };
    const rows = bodyRows().map(shape);
    expect(rows.some((r) => r.own)).toBe(true);
    expect(rows.some((r) => !r.own)).toBe(true);
    expect(new Set(rows.map((r) => r.html.replace(/ href="[^"]*"/gu, ''))).size).toBe(1);
  });

  test('every row names itself the light\'s host, so the light is written into the row the fill is the row\'s', async () => {
    const w = world();
    w.fake.signInAs(w.me);
    renderIn(w.fake, <RankingsScreen />, { path: '/rankings' });
    await screen.findByRole('table');
    for (const row of bodyRows()) expect(row).toHaveAttribute('data-kb-lit-host');
  });

  test('a marked row draws no ink ring in the high key, and the comment does not say the mark is unwritten there', () => {
    const raw = readFileSync('engine/ui/rankings/rankings.css', 'utf8');
    const squash = (x: string) => x.replace(/\s+/gu, ' ').trim();
    const rules = [...sheet().matchAll(/([^{}]+)\{([^{}]*)\}/gu)].map((m) => [squash(m[1]!), squash(m[2]!)] as const);
    const highOnly = rules.filter(([sel, body]) => /^:root\[data-kb-contrast='high'\] \.kb-rankings-table tbody > tr\[data-kb-ink\]::after$/u.test(sel) && body === 'animation: none;');
    expect(highOnly).toHaveLength(1);
    /* After the rules that start the animation, so it wins at equal weight. */
    expect(raw.lastIndexOf("animation: none;")).toBeGreaterThan(raw.lastIndexOf("animation-name: kb-ink-row-b;"));
    expect(raw).not.toContain('the mark is not written then');
  });

  test('a row under the pointer or the keys is lit across the row, on the link\'s own lit state, and its words keep their colors', () => {
    const css = sheet();
    const squash = (x: string) => x.replace(/\s+/gu, ' ').trim();
    const decls = (selector: string) => {
      const out: string[] = [];
      for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/gu)) if (m[1]!.split(/,(?![^(]*\))/u).map(squash).includes(selector)) out.push(squash(m[2]!));
      return out;
    };
    const keys = '.kb-rankings-table tbody > tr:has(.kb-rankings-link:is(:focus-visible, :active))';
    /* Any part of the row under the pointer lights it, not only the name: the row's own hover. */
    const pointer = '.kb-rankings-table tbody > tr:hover';
    const row = '.kb-rankings-table tbody > tr';
    /* The lit way is the link's own: each of the keys, a press and a pointer that hovers (and only there: the pointer's rule is inside the hover media) turns the one switch on, and nothing else. */
    expect(decls(keys)).toEqual(['--kb-row-lit: ;']);
    expect(css).toMatch(new RegExp(`@media \\(hover: hover\\) \\{\\s*${pointer.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')} \\{`, 'u'));
    expect(decls(pointer)).toEqual(decls(keys));
    /* What the switch lights is written once, on the row: the soft tint of the neon over the field with the light's sheen on it, the neon edge and the rule that goes; each begins with the switch, so none is valid on a row that is not lit. No gradient fill, no bloom and no ink of the row's own. */
    const lit = decls(row).join(' ');
    expect(lit).toMatch(/--kb-row-tint: color-mix\(in srgb, var\(--kb-glass-neon\) var\(--kb-glass-strength-soft\), var\(--kb-glass-field\)\)/u);
    expect(lit).toMatch(/--kb-row-fill: var\(--kb-row-lit\) radial-gradient\(circle at calc\(var\(--kb-light-x\) \+ var\(--kb-rankings-reach\)\) var\(--kb-light-y\), var\(--kb-glass-lit-shine\), transparent \d+px\), linear-gradient\(var\(--kb-row-tint\), var\(--kb-row-tint\)\);/u);
    for (const p of ['--kb-row-edge: var(--kb-row-lit) var(--kb-glass-neon)', '--kb-row-rule: var(--kb-row-lit) transparent']) expect(lit).toContain(p);
    expect(lit).not.toMatch(/lit-hi|lit-lo|bloom|--kb-row-ink:|--kb-row-tag/u);
    expect(css).not.toMatch(/--kb-row-bloom|--kb-row-ink\b(?!-r)|--kb-row-tag|--kb-row-frame/u);
    /* Pressed, the tint is the mid step. */
    expect(decls(`${row}:active`).join(' ')).toContain('--kb-row-tint: color-mix(in srgb, var(--kb-glass-neon) var(--kb-glass-strength-mid), var(--kb-glass-field))');
    /* The pseudo-elements are on every row (the columns never move under the pointer, e2e/rankings-lit.spec.ts): the tint is the row's `::after`, skewed with its corners cut and reaching the reach past the row; the edge is the name cell's, the same polygon with a hole; and the row's `::before` is nothing, which a browser would lay out as a column ahead of the others. */
    expect(decls(`${row}::after`).join(' ')).toMatch(/z-index: -2; clip-path: var\(--kb-row-lit\) polygon\(14px 0, 100% 0, calc\(100% - 14px\) 100%, 0 100%\);.*background: var\(--kb-row-disc\), var\(--kb-row-fill\)/u);
    expect(decls(`${row} > .kb-rankings-name::after`).join(' ')).toMatch(/z-index: -1; clip-path: polygon\(.*\); background: var\(--kb-row-edge\);/u);
    expect(readFileSync('engine/ui/glass/base.css', 'utf8')).not.toContain('kb-rankings');
    expect(decls(`${row}::before`)).toEqual([]);
    /* The link's own fill and bloom are not drawn; nothing is stretched over the row, so its other cells are text a reader selects (#1496). */
    expect(decls('.kb-rankings-table .kb-rankings-link.kb-glass-lit::before')).toEqual(['content: none;']);
    expect(decls('.kb-rankings-table .kb-rankings-link.kb-glass-lit::after')).toEqual(['content: none;']);
    expect(css).not.toContain('kb-rankings-hit');
    expect(decls('.kb-rankings-link')).toEqual([]);
    /* The row is the fill's containing block, even where the browser ignores `position` on a table row (the fill is positioned, and a row that stayed static would give it the pane's box). */
    expect(decls(row).join(' ')).toMatch(/position: relative; transform: translate\(0\)/u);
    /* The tags keep their own look on a lit row: no rule of theirs reads the row's state. */
    expect(decls(".kb-glass-tag.kb-rankings-revealed[data-kb-tone='class']").join(' ')).toMatch(/border-color: var\(--kb-tag-fill\); color: var\(--kb-glass-text\)/u);
  });
});

/* The entrance's marks (the glass entrances plan, Task 7), read as the entrance reads them. */
describe('Rankings, as an entrance reads it', () => {
  test('each row is a row whose standing is a figure and whose other cells are text', async () => {
    const w = finished();
    renderIn(w.fake, <RankingsScreen embedded season={1} />, { path: '/season?tab=rankings&season=1' });
    await waitFor(() => expect(bodyRows()).toHaveLength(50));
    const found = readEntrants(document.querySelector<HTMLElement>('.kb-rankings')!, 5000);
    const first = bodyRows()[0]!;
    expect(found.find((f) => f.el === first)?.role).toBe('row');
    const inside = found.filter((f) => f.within === found.findIndex((g) => g.el === first));
    expect(inside.map((f) => [f.role, f.el.className.split(' ')[0]])).toEqual([
      ['text', 'kb-rankings-place'], ['text', 'kb-rankings-name'], ['text', 'kb-rankings-rank'], ['figure', 'kb-rankings-num'], ['text', 'kb-rankings-cls'],
    ]);
  });
});

describe('the faces in the rows', () => {
  /** Season 1 is over. Each row's frozen name differs from what its character is called now, and neither character has a picture unless given one. */
  function renamed() {
    const fake = buildWorld();
    const { seed } = fake;
    const me = seed.account('me');
    const other = seed.account('other');
    const mine = seed.character(me, 'Zed Now', 'face', { at: at(1) });
    const theirs = seed.character(other, 'Yara Now', 'heel', { at: at(1) });
    seed.season({ number: 1, endsAt: new Date(at(30)).toISOString() });
    seed.season({ number: 2, startsAt: new Date(at(30)).toISOString() });
    seed.seasonResults(1, [{ character: theirs, name: 'Bygone', place: 1, standing: 900 }, { character: mine, name: 'Olden', place: 2, standing: 800 }], { at: at(30, 9) });
    fake.signInAs(me);
    return { fake, mine, theirs };
  }

  const faceOf = (name: string) => rowOf(name).querySelector<HTMLElement>('.kb-list-face')!;
  const show = async (w: ReturnType<typeof renamed>, character?: string) => {
    renderIn(w.fake, <RankingsScreen embedded season={1} {...(character ? { character } : {})} />, { path: '/season?tab=rankings&season=1' });
    await waitFor(() => expect(screen.getAllByText('Yours')).toHaveLength(1));
  };

  test('a results row\'s letter comes from the name frozen at the season\'s end, and its own mark from the character\'s id', async () => {
    await show(renamed());
    expect(names()).toEqual(['Bygone', 'Olden']);
    expect(faceOf('Bygone').textContent).toBe('B');
    expect(faceOf('Olden').textContent).toBe('O');
    expect(faceOf('Olden')).toHaveAttribute('data-kb-own');
    expect(faceOf('Bygone')).not.toHaveAttribute('data-kb-own');
  });

  test('the highlight\'s words and Yours stand after the face and name, outside their box', async () => {
    const w = renamed();
    await show(w, w.mine);
    const cell = within(rowOf('Olden')).getByRole('rowheader');
    const who = cell.querySelector('.kb-list-who')!;
    expect(cell.firstElementChild).toBe(who);
    expect(who.textContent).toBe('OOlden');
    expect(cell.textContent).toBe('OOlden (the character you followed) Yours');
  });
});
