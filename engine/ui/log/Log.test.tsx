/**
 * My log at /log (the web plan's Task 8 with its glass amendment; the log shares plan's Task 5): the
 * open window's estimate first, then each settlement as the Log board draws its row, with the Turns
 * and rank changes it made; a tab per character and All; the cap's overflow and the floor said
 * plainly. Out of character and true: it names the Act, what changed and how much, never who reacted
 * or anyone's class but the player's own.
 */
import { PRONOUN_PRESETS } from '../../rules/pronouns.ts';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Fake } from '../data/fake.ts';
import { hudKey } from '../player.tsx';
import { buildWorld, holdReads, renderIn, testInstance } from '../test-world.tsx';
import { utcWhen } from './lines.ts';
import { LoadedLog } from '../loaded.tsx';
import { loadLog, logKey, type LogDoc } from '../glass-docs.ts';
import { Routes, type Route } from '../routes.tsx';
import { isSignedOutDoc } from '../screen-docs.ts';
import { LogScreen } from './Log.tsx';
import { logDataOf } from './useLog.ts';
import { usePlayer } from '../player.tsx';
import { Link, useRouterAccount } from '../router.tsx';
import logCss from './log.css?raw';
import { readEntrants } from '../glass/entrants.ts';

const entered = vi.hoisted(() => ({ calls: [] as Element[] }));
vi.mock('motion/react', async (orig) => ({
  ...(await orig<typeof import('motion/react')>()),
  animate: (el: Element) => { entered.calls.push(el); return { then: () => {}, stop: () => {} }; },
}));

const at = (day: number, hour = 12, minute = 0) => Date.UTC(2026, 9, day, hour, minute);

/**
 * The player plays Pipewrench (a Heel who Turns to Face at the Oct 29 settlement, announced with its old class) and Mrs.
 * Hooligan (a Face); the rival plays Gloomba, who reacted to Pipewrench's post. Two settlements: Oct 28's, made before shares
 * were kept, and Oct 29's, which took Pipewrench from Jobber to Midcarder.
 */
function world() {
  const fake = buildWorld();
  const { seed } = fake;
  seed.season({ number: 1, startsAt: new Date(at(1, 0)).toISOString() });
  const me = seed.account('me');
  const rival = seed.account('rival');
  const pipe = seed.character(me, 'Pipewrench', 'heel', { at: at(2), pronouns: PRONOUN_PRESETS.she });
  const hoo = seed.character(me, 'Mrs. Hooligan', 'face', { at: at(3), pronouns: PRONOUN_PRESETS.they });
  const glo = seed.character(rival, 'Gloomba', 'heel', { at: at(4) });
  const turns = seed.thread('announcements', null, 'Season 1: Who Turned', 'Every Turn.', { at: at(2) });
  const { thread } = seed.thread('general', glo, 'a thread', 'Opening.', { at: at(27) });
  const p2 = seed.post(thread, pipe, 'Pipewrench speaks.', { at: at(28, 10) });
  const h3 = seed.post(thread, hoo, 'Mrs. Hooligan speaks.', { at: at(28, 11) });
  seed.react(rival, glo, p2, 'tomato');
  seed.wallet(me, 200);
  seed.settle({ at: at(28, 8, 17), sharesKept: false, ledger: [{ character: pipe, reason: 'heel.drewHeat', amount: 50 }, { character: hoo, reason: 'face.cheered', amount: 40 }] });
  seed.turn(pipe, 'face', { loudness: 'silent' });
  seed.settle({
    at: at(29, 8, 17), turns: true,
    ledger: [
      { character: pipe, reason: 'heel.drewHeat', amount: 280, shares: [{ act: p2, quadrant: 'excitedNegative', amount: 280 }] },
      { character: pipe, reason: 'heel.shrugged', amount: -5, shares: [{ act: p2, quadrant: 'calmPositive', amount: -5 }] },
    ],
  });
  seed.announceTurn(pipe, turns.thread, { was: 'heel', at: at(29, 8, 17) });
  seed.estimate(me, { lines: [{ character: hoo, reason: 'face.cheered', amount: 10, act: h3, quadrant: 'excitedPositive', at: at(29, 11, 5) }] });
  fake.signInAs(me);
  return { fake, me, rival, pipe, hoo, glo, p2, h3, thread };
}

/* Boot is read as the app's first load reads it: the player's characters and the next settlement are the frame's when the page is drawn. */
async function open(fake: Fake, me: string, hud: string | null, path = '/log', state?: unknown) {
  localStorage.clear();
  if (hud) localStorage.setItem(hudKey(me), hud);
  return renderIn(fake, <LoadedLog />, { path, state, boot: await fake.boot() });
}

/** A navigation that opens the log on All: a tab that is none of the player's characters. All reads no older page by itself. */
const ON_ALL = { character: 'all' };

const bodyRows = () => within(screen.getByRole('table')).getAllByRole('row').slice(1);
const cells = (row: HTMLElement) => within(row).getAllByRole('cell').map((c) => c.textContent?.replace(/\s+/gu, ' ').trim());
const tab = (name: string) => within(screen.getByRole('navigation', { name: 'Whose log' })).getByRole('button', { name });

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('My log', () => {
  test('opens on the HUD\'s character, with a tab for All and each character, and says it is true', async () => {
    const { fake, me, pipe } = world();
    await open(fake, me, pipe);
    expect(await screen.findByRole('heading', { level: 1, name: 'My log' })).toBeInTheDocument();
    const tabs = within(screen.getByRole('navigation', { name: 'Whose log' })).getAllByRole('button').map((b) => b.textContent);
    /* In the order the characters debuted, as the boards and the roster list them. */
    expect(tabs).toEqual(['All', 'Pipewrench', 'Mrs. Hooligan']);
    expect(tab('Pipewrench')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/^Everything on this page is true\./u)).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Pipewrench\'s log, newest first' })).toBeInTheDocument();
    const foot = document.querySelector('.kb-log-foot')!;
    expect(foot).toHaveTextContent('If a line here looks wrong, that is a bug and not the game. Tell an admin.');
    /* "Tell an admin" is the way to one: the page that says how (/contact). */
    expect(within(foot as HTMLElement).getByRole('link', { name: 'Tell an admin' })).toHaveAttribute('href', '/contact');
  });

  test('draws each settlement as the board does, its Turn and rank change beside it, newest first, in UTC', async () => {
    const { fake, me, pipe } = world();
    await open(fake, me, pipe);
    await screen.findByRole('table', { name: 'Pipewrench\'s log, newest first' });
    const rows = bodyRows().map(cells);
    expect(rows.map((r) => [r[0], r[1]])).toEqual([
      ['Oct 29 · 08:17', 'Settlement'],
      ['Oct 29 · 08:17', 'Turn took effect'],
      ['Oct 29 · 08:17', 'Rank up'],
      ['Oct 28 · 08:17', 'Settlement'],
    ]);
    expect(rows[0]![2]).toMatch(/^Scored as a Heel for Oct 28: drew heat \+2\.80, shrugged off −0\.05\./u);
    expect(rows[0]!.slice(3)).toEqual(['+2.75', '5.65']);
    expect(rows[1]![2]).toBe('Pipewrench is a Face now. Announced with her old class in Season 1: Who Turned.');
    expect(rows[1]!.slice(3)).toEqual(['0.00', '5.65']);
    expect(rows[2]![2]).toBe('Jobber to Midcarder. Standing 0.50 to 3.25 this season.');
    expect(rows[3]![2]).toMatch(/^Scored as a Heel for Oct 27: drew heat \+0\.50\./u);
    expect(rows[3]!.slice(3)).toEqual(['+0.50', '2.90']);
    /* The Turn's line links the announcement, on the staff board. */
    expect(within(bodyRows()[1]!).getByRole('link', { name: 'Season 1: Who Turned' })).toHaveAttribute('href', expect.stringMatching(/^\/t\//u));
  });

  test('Show posts names the breakdown it controls, closed as well as open', async () => {
    const { fake, me, pipe } = world();
    await open(fake, me, pipe);
    const button = await screen.findByRole('button', { name: 'Show posts' });
    const id = button.getAttribute('aria-controls');
    expect(id).toBeTruthy();
    expect(document.getElementById(id!)).not.toBeNull();
    expect(document.getElementById(id!)).not.toBeVisible();
  });

  test('says a settlement\'s reasons as the board does, what it paid first and the largest first, whatever order they were read in', async () => {
    const fake = buildWorld();
    const me = fake.seed.account('me');
    const pipe = fake.seed.character(me, 'Pipewrench', 'heel', { at: at(2) });
    fake.seed.settle({ at: at(29, 8, 17), ledger: [
      { character: pipe, reason: 'heel.shrugged', amount: -5 }, { character: pipe, reason: 'heel.stoleThunder', amount: 20 }, { character: pipe, reason: 'heel.drewHeat', amount: 20 },
    ] });
    fake.signInAs(me);
    await open(fake, me, pipe);
    await screen.findByRole('table');
    expect(bodyRows().map(cells)[0]![2]).toMatch(/^Scored as a Heel for Oct 28: drew heat \+0\.20, stole the thunder \+0\.20, shrugged off −0\.05\./u);
  });

  test('says a settled line with the numbers it was settled under, and a line with none with the numbers in force (#57)', async () => {
    const fake = buildWorld();
    const me = fake.seed.account('me');
    const pipe = fake.seed.character(me, 'Pipewrench', 'heel', { at: at(2) });
    fake.seed.settle({ at: at(28, 8, 17), ledger: [{ character: pipe, reason: 'heel.postedTooMuch', amount: -10, params: { 'heel.postsAllowed': 4 } }] });
    fake.seed.settle({ at: at(29, 8, 17), ledger: [{ character: pipe, reason: 'heel.postedTooMuch', amount: -10 }] });
    fake.signInAs(me);
    localStorage.clear();
    localStorage.setItem(hudKey(me), pipe);
    renderIn(fake, <LoadedLog />, { path: '/log', settings: { economy: { 'heel.postsAllowed': 3 } } });
    await screen.findByRole('table');
    const [newer, older] = await screen.findAllByRole('button', { name: 'Show posts' });
    await userEvent.click(older!);
    await userEvent.click(newer!);
    const said = [...document.querySelectorAll('.kb-log-reason [data-kb-reason]')].map((e) => e.textContent);
    expect(said).toEqual(['Posted too much: a post past three in one day', 'Posted too much: a post past four in one day']);
  });

  test('gives each line\'s amount to the instance\'s words, so a boost that takes pay back is worded apart from one that pays', async () => {
    const fake = buildWorld();
    const me = fake.seed.account('me');
    const pipe = fake.seed.character(me, 'Pipewrench', 'heel', { at: at(2) });
    fake.seed.settle({ at: at(29, 8, 17), ledger: [{ character: pipe, reason: 'card.boost', amount: 6, params: { card: 'y' } }, { character: pipe, reason: 'card.boost', amount: -4, params: { card: 'x' } }] });
    fake.signInAs(me);
    localStorage.clear();
    localStorage.setItem(hudKey(me), pipe);
    renderIn(fake, <LoadedLog />, { path: '/log' });
    await screen.findByRole('table');
    await userEvent.click(await screen.findByRole('button', { name: 'Show posts' }));
    const sections = [...document.querySelectorAll('.kb-log-reason')];
    expect(sections.map((e) => e.querySelector('[data-kb-reason]')!.textContent)).toEqual(['Boost: paid more', 'Boost: took pay back']);
    expect(sections.map((e) => e.getAttribute('aria-label'))).toEqual(['Boost', 'Boost']);
  });

  test('puts the open window\'s estimate first, labeled as one, with "up to" and no reactor', async () => {
    const { fake, me, hoo } = world();
    await open(fake, me, hoo);
    await screen.findByRole('table', { name: 'Mrs. Hooligan\'s log, newest first' });
    const [first] = bodyRows();
    expect(first).toHaveAttribute('data-kb-estimate');
    const [when, what, details, aura, wallet] = cells(first!);
    expect([when, what, aura, wallet]).toEqual(['Oct 29 · 11:05', 'Estimate', 'up to +0.10', '—']);
    expect(details).toBe('A Hype reaction on your post #3. It counts at the next settlement, before the settlement\'s own adjustments. Who reacted is never shown.');
    expect(within(first!).getByRole('link', { name: 'your post #3' })).toHaveAttribute('href', expect.stringMatching(/#post-3$/u));
  });

  test('All holds every character\'s lines, each settlement once, its Aura the sum of the player\'s', async () => {
    const { fake, me, pipe } = world();
    await open(fake, me, pipe);
    await screen.findByRole('table', { name: 'Pipewrench\'s log, newest first' });
    fireEvent.click(tab('All'));
    expect(tab('All')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('table', { name: 'Your log, newest first' })).toBeInTheDocument();
    const settlements = bodyRows().map(cells).filter((r) => r[1] === 'Settlement');
    expect(settlements.map((r) => r[0])).toEqual(['Oct 29 · 08:17', 'Oct 28 · 08:17']);
    expect(settlements[1]![2]).toMatch(/^Scored for Oct 27\. Mrs\. Hooligan as a Face: cheered \+0\.40\. Pipewrench as a Heel: drew heat \+0\.50\./u);
    expect(settlements[1]![3]).toBe('+0.90');
    expect(bodyRows().map(cells)[0]![1]).toBe('Estimate');
  });

  test('a character\'s tab holds only that character\'s lines', async () => {
    const { fake, me, hoo } = world();
    await open(fake, me, hoo);
    await screen.findByRole('table', { name: 'Mrs. Hooligan\'s log, newest first' });
    expect(bodyRows().map(cells).map((r) => r[1])).toEqual(['Estimate', 'Settlement']);
    expect(screen.getByRole('table').textContent).not.toContain('Pipewrench');
  });

  test('says plainly what the cap held back of a credit, and what the floor held back of a loss', async () => {
    const fake = buildWorld();
    const me = fake.seed.account('me');
    const pipe = fake.seed.character(me, 'Pipewrench', 'heel', { at: at(2) });
    fake.seed.wallet(me, 590);
    fake.seed.settle({ at: at(27, 8, 17), ledger: [{ character: pipe, reason: 'heel.drewHeat', amount: 30 }] });
    fake.seed.wallet(me, 2);
    fake.seed.settle({ at: at(28, 8, 17), ledger: [{ character: pipe, reason: 'heel.shrugged', amount: -5 }] });
    fake.signInAs(me);
    await open(fake, me, pipe);
    await screen.findByRole('table');
    const [loss, gain] = bodyRows().map(cells);
    expect(loss![2]).toContain('Your wallet cannot go below 0.00, so 0.03 of this loss was not taken.');
    expect(loss!.slice(3)).toEqual(['−0.05', '0.00']);
    expect(gain![2]).toContain('Your wallet holds at most 6.00, so 0.20 of this was not added.');
    expect(gain!.slice(3)).toEqual(['+0.30', '6.00']);
  });

  /** A player with Pipewrench and Mrs. Hooligan debuted and nothing settled, the next settlement 7 h 42 min off (the empty log's board). */
  function nothingYet(from: number | null = (7 * 60 + 42) * 60_000) {
    const fake = buildWorld();
    const next = from === null ? null : fake.clock.now() + from;
    const me = fake.seed.account('me');
    const pipe = fake.seed.character(me, 'Pipewrench', 'heel', { pronouns: PRONOUN_PRESETS.she });
    const hoo = fake.seed.character(me, 'Mrs. Hooligan', 'face', { pronouns: PRONOUN_PRESETS.they });
    if (next !== null) fake.seed.nextSettlementAt(next);
    fake.signInAs(me);
    return { fake, me, pipe, hoo, next };
  }

  test('before the first settlement the table keeps its head and draws one row: when it comes, "Nothing yet", and what its first line will be', async () => {
    const { fake, me, hoo, next } = nothingYet();
    await open(fake, me, hoo);
    const table = await screen.findByRole('table');
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['When (UTC)', 'What', 'Details', 'Aura', 'Wallet']);
    expect(bodyRows()).toHaveLength(1);
    expect(cells(bodyRows()[0]!)).toEqual([
      utcWhen(new Date(next!).toISOString()), 'Nothing yet',
      'Nothing has settled for Mrs. Hooligan yet. A line comes here when a settlement scores them; the next is in 7 h 42 min.', '', '—',
    ]);
    expect(screen.queryByText('Nothing has settled for you yet. Your first settlement is the first line here.')).toBeNull();
  });

  test('the character filters are the glass\'s toggles: a group of tab faces inside the navigation, the current one pressed and barred, and no row of the log\'s own scrolls', async () => {
    const { fake, me, hoo } = nothingYet();
    await open(fake, me, hoo);
    await screen.findByRole('table');
    const nav = screen.getByRole('navigation', { name: 'Whose log' });
    const group = within(nav).getByRole('group', { name: 'Characters' });
    const buttons = within(group).getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual(['All', 'Mrs. Hooligan', 'Pipewrench']);
    for (const b of buttons) {
      expect(b, `${b.textContent} is a tab's face`).toHaveClass('kb-glass-tab');
      expect(b, `${b.textContent} is no button's face`).not.toHaveClass('kb-glass-button');
    }
    expect(buttons.map((b) => [b.getAttribute('aria-pressed'), b.querySelector('.kb-glass-tab-bar') !== null])).toEqual([['false', false], ['true', true], ['false', false]]);
    fireEvent.click(tab('All'));
    expect(within(nav).getAllByRole('button').map((b) => [b.getAttribute('aria-pressed'), b.querySelector('.kb-glass-tab-bar') !== null])).toEqual([['true', true], ['false', false], ['false', false]]);
    /* The row that scrolls on the phone, and keeps its current tab in view, is the Tabs part's (tabs.css, Tabs.tsx); the log has none of its own. */
    expect(group).toHaveClass('kb-tabs');
    expect(document.querySelector('.kb-log-tabs')).toBeNull();
    expect(logCss.replace(/\/\*[\s\S]*?\*\//gu, '')).not.toMatch(/\.kb-log-tabs/u);
  });

  test('on All it says "you", and where no settlement is set it names no time and leaves the row\'s when empty', async () => {
    const { fake, me, hoo } = nothingYet();
    await open(fake, me, hoo);
    await screen.findByRole('table');
    fireEvent.click(tab('All'));
    expect(cells(bodyRows()[0]!)[2]).toBe('Nothing has settled for you yet. A line comes here when a settlement scores one of your characters; the next is in 7 h 42 min.');
    cleanup();
    const none = nothingYet(null);
    await open(none.fake, none.me, none.pipe);
    await screen.findByRole('table');
    expect(cells(bodyRows()[0]!)).toEqual(['—', 'Nothing yet', 'Nothing has settled for Pipewrench yet. A line comes here when a settlement scores her.', '', '—']);
  });

  /* A settlement writes a line only for a character it scored: a quiet one gets none, so the empty log promises a line only when one scores it, never that the next settlement writes it. */
  test('where nothing has settled but other lines are read (an estimate, a card), a note under the table still says so, truly', async () => {
    const { fake, me, hoo } = nothingYet();
    const th = fake.seed.thread('general', hoo, 'a thread', 'Opening.', { at: at(27) });
    const post = fake.seed.post(th.thread, hoo, 'Mrs. Hooligan speaks.', { at: at(28, 11) });
    fake.seed.estimate(me, { lines: [{ character: hoo, reason: 'face.cheered', amount: 10, act: post, quadrant: 'excitedPositive', at: at(29, 11, 5) }] });
    await open(fake, me, hoo);
    await screen.findByRole('table');
    expect(bodyRows().length).toBeGreaterThan(0);
    expect(screen.queryByText('Nothing yet')).toBeNull();
    expect(screen.getByText('Nothing has settled for Mrs. Hooligan yet. A line comes here when a settlement scores them; the next is in 7 h 42 min.', { selector: 'p' })).toBeInTheDocument();
  });

  test('a settlement that is due names no time either, and one settled leaves no empty row', async () => {
    const due = nothingYet(-60_000);
    await open(due.fake, due.me, due.pipe);
    await screen.findByRole('table');
    expect(cells(bodyRows()[0]!)[2]).toBe('Nothing has settled for Pipewrench yet. A line comes here when a settlement scores her.');
    /* No time is named, so none is shown in the When cell either: a dash, never the due time. */
    expect(cells(bodyRows()[0]!)[0]).toBe('—');
    cleanup();
    const { fake, me, pipe } = world();
    await open(fake, me, pipe);
    await screen.findByRole('table');
    expect(screen.queryByText('Nothing yet')).toBeNull();
  });

  test('names no one who reacted, and no class but the player\'s own: it never asks for anyone else\'s', async () => {
    const { fake, me, pipe, hoo } = world();
    const reveals = vi.spyOn(fake, 'classReveals');
    const turns = vi.spyOn(fake, 'turnsAnnounced');
    await open(fake, me, pipe);
    await screen.findByRole('table');
    fireEvent.click(tab('All'));
    const text = document.body.textContent ?? '';
    expect(text).not.toContain('Gloomba');
    expect(text).not.toMatch(/tomato|reacted by/iu);
    /* A class it names is the player's own: no reveal is read, and the announced Turns are the document's, of the player's characters alone. */
    expect(reveals).not.toHaveBeenCalled();
    expect(turns).not.toHaveBeenCalled();
    const doc = await fake.logPage(null);
    expect(new Set(doc.turns.map((t) => t.character))).toEqual(new Set([pipe]));
    expect(doc.standings).toEqual(expect.objectContaining({ [pipe]: expect.any(Number) }));
    expect(Object.keys(doc.standings).sort()).toEqual([pipe, hoo].sort());
  });

  /** The first page cut to its newest settlement, as the document holds it, with an older page from the settlement before it. */
  async function pagedAfterFirst(fake: Fake, older: (first: Awaited<ReturnType<Fake['log']>>) => Awaited<ReturnType<Fake['log']>> | Error) {
    const page = await fake.logPage(null);
    const first = page.log;
    const cut = { ...page, log: { ...first, settlements: first.settlements.slice(0, 1), wallet: first.wallet.filter((e) => e.settlement === first.settlements[0]!.id), before: first.settlements[1]!.endsAt } };
    const spy = vi.spyOn(fake, 'logPage').mockImplementation(async (before) => {
      if (before === null) return cut;
      const got = older(first);
      if (got instanceof Error) throw got;
      return { ...page, log: got };
    });
    return { first, page, spy };
  }

  test('reads an older page from the last one\'s cursor, and adds its lines below', async () => {
    const { fake, me, pipe } = world();
    const { first, spy } = await pagedAfterFirst(fake, (f) => ({ ...f, settlements: f.settlements.slice(1), wallet: f.wallet.filter((e) => e.settlement === f.settlements[1]!.id), before: null }));
    await open(fake, me, pipe, '/log', ON_ALL);
    await screen.findByRole('table');
    expect(bodyRows().map(cells).filter((r) => r[1] === 'Settlement').map((r) => r[0])).toEqual(['Oct 29 · 08:17']);
    fireEvent.click(screen.getByRole('button', { name: 'Show older lines' }));
    await waitFor(() => expect(bodyRows().map(cells).filter((r) => r[1] === 'Settlement').map((r) => r[0])).toEqual(['Oct 29 · 08:17', 'Oct 28 · 08:17']));
    expect(spy).toHaveBeenLastCalledWith(first.settlements[1]!.endsAt);
    expect(screen.queryByRole('button', { name: 'Show older lines' })).toBeNull();
  });

  test('an older page is one logPage: nothing of the player\'s own is read again, and no Act by its id', async () => {
    const { fake, me, pipe } = world();
    const { spy } = await pagedAfterFirst(fake, (f) => ({ ...f, settlements: f.settlements.slice(1), wallet: [], before: null }));
    const mine = vi.spyOn(fake, 'myCharacters');
    const acts = vi.spyOn(fake, 'actsById');
    await open(fake, me, pipe, '/log', ON_ALL);
    await screen.findByRole('table');
    acts.mockClear();
    spy.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Show older lines' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Show older lines' })).toBeNull());
    expect(spy).toHaveBeenCalledTimes(1);
    expect(mine).not.toHaveBeenCalled();
    /* The fake's own logPage reads Acts inside itself, never through the api the screen holds. */
    expect(acts).not.toHaveBeenCalled();
    /* Show older lines is gone, so focus is on the table it filled, not lost to the page. */
    await waitFor(() => expect(screen.getByRole('table')).toHaveFocus());
  });

  test('Show older lines is busy until its read lands, and the lines it adds are handed to enterRows', async () => {
    const { fake, me, pipe } = world();
    let land!: () => void;
    const { spy } = await pagedAfterFirst(fake, (f) => ({ ...f, settlements: f.settlements.slice(1), wallet: f.wallet.filter((e) => e.settlement === f.settlements[1]!.id), before: null }));
    const answer = spy.getMockImplementation()!;
    spy.mockImplementation((at) => (at === null ? answer(at) : new Promise((resolve) => { land = () => resolve(answer(at)); })));
    await open(fake, me, pipe, '/log', ON_ALL);
    await screen.findByRole('table');
    const before = bodyRows().length;
    entered.calls.length = 0;
    fireEvent.click(screen.getByRole('button', { name: 'Show older lines' }));
    expect(screen.getByRole('button', { name: 'Show older lines' })).toHaveAttribute('aria-busy', 'true');
    expect(entered.calls).toHaveLength(0);
    land();
    await waitFor(() => expect(bodyRows().length).toBeGreaterThan(before));
    await waitFor(() => expect(entered.calls.length).toBeGreaterThan(0));
    const rows = entered.calls;
    expect(rows.length).toBe(bodyRows().length - before);
    expect(rows.every((r) => r.tagName === 'TR' && r.isConnected)).toBe(true);
    /* Only the lines the press brought: none of the first page's. */
    expect(rows.map((r) => r.textContent)).toEqual(bodyRows().slice(before).map((r) => r.textContent));
    expect(document.querySelector('[data-kb-entering]')).toBeNull();
  });

  test('lines that appear while the read is out (another tab) do not enter; only the read\'s own lines do', async () => {
    const { fake, me, hoo } = world();
    let land!: () => void;
    const { spy } = await pagedAfterFirst(fake, (f) => ({ ...f, settlements: f.settlements.slice(1), wallet: f.wallet.filter((e) => e.settlement === f.settlements[1]!.id), before: null }));
    const answer = spy.getMockImplementation()!;
    /* Her tab holds few lines of its own, so it reads by itself as it opens; that read fails, which leaves the button to press. */
    let reads = 0;
    spy.mockImplementation((at) => {
      if (at === null) return answer(at);
      reads += 1;
      return reads === 1 ? Promise.reject(new Error('lost')) : new Promise((resolve) => { land = () => resolve(answer(at)); });
    });
    await open(fake, me, hoo);
    await screen.findByRole('table');
    await screen.findByText(/The older lines could not be read/u);
    const had = bodyRows().length;
    entered.calls.length = 0;
    fireEvent.click(screen.getByRole('button', { name: 'Show older lines' }));
    fireEvent.click(tab('All'));
    const meanwhile = bodyRows();
    expect(meanwhile.length).toBeGreaterThan(had);
    land();
    await waitFor(() => expect(bodyRows().length).toBeGreaterThan(meanwhile.length));
    await waitFor(() => expect(entered.calls.length).toBeGreaterThan(0));
    for (const el of meanwhile) expect(entered.calls).not.toContain(el);
  });

  test('an older page that cannot be read says so and keeps what is shown; a failed estimate leaves the rest of the log', async () => {
    const { fake, me, pipe } = world();
    await pagedAfterFirst(fake, () => new Error('lost'));
    vi.spyOn(fake, 'estimate').mockRejectedValue(new Error('lost'));
    await open(fake, me, pipe, '/log', ON_ALL);
    await screen.findByRole('table');
    expect(bodyRows().map(cells)[0]![1]).toBe('Settlement');
    fireEvent.click(screen.getByRole('button', { name: 'Show older lines' }));
    expect(await screen.findByText(/The older lines could not be read\. Try again\./u)).toBeInTheDocument();
    expect(bodyRows().length).toBeGreaterThan(0);
  });

  test('a document that names nothing beside its lines leaves the log, in plain words', async () => {
    const { fake, me, pipe } = world();
    const page = await fake.logPage(null);
    vi.spyOn(fake, 'logPage').mockResolvedValue({ ...page, threads: [], people: [], boards: [] });
    await open(fake, me, pipe);
    await screen.findByRole('table');
    expect(bodyRows().map(cells)[1]![2]).toMatch(/^Pipewrench is a Face now\. Announced with her old class in the board\./u);
  });

  test('a tab with nothing on the pages read says so, rather than an empty table', async () => {
    const { fake, me, pipe } = world();
    fake.seed.character(me, 'Spritey', 'face', { at: at(5) });
    await open(fake, me, pipe);
    await screen.findByRole('table');
    fireEvent.click(tab('Spritey'));
    expect(screen.getByText('Nothing on these pages is Spritey\'s yet.')).toBeInTheDocument();
  });

  test('with the player\'s characters unread, an empty log says so with Try again, not that nothing is here yet', async () => {
    const fake = buildWorld();
    fake.signInAs(fake.seed.account('me'));
    vi.spyOn(fake, 'myCharacters').mockRejectedValue(new Error('down'));
    renderIn(fake, <LoadedLog />, { path: '/log' });
    expect(await screen.findByText('Your characters couldn\'t be loaded.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.queryByText(/Nothing here yet|Nothing on these pages/u)).toBeNull();
  });

  test('with the characters unread and settlements read that show no line, it says so with Try again, not that nothing is here', async () => {
    const fake = buildWorld();
    const me = fake.seed.account('me');
    const pipe = fake.seed.character(me, 'Pipewrench', 'heel', { at: at(2) });
    fake.seed.settle({ at: at(28, 8, 17), ledger: [{ character: pipe, reason: 'heel.drewHeat', amount: 50 }] });
    fake.signInAs(me);
    const page = await fake.logPage(null);
    vi.spyOn(fake, 'logPage').mockResolvedValue({ ...page, log: { ...page.log, settlements: page.log.settlements.map((x) => ({ ...x, lines: [] })), wallet: [], saves: [] }, turns: [] });
    vi.spyOn(fake, 'myCharacters').mockRejectedValue(new Error('down'));
    renderIn(fake, <LoadedLog />, { path: '/log' });
    expect(await screen.findByText('Your characters couldn\'t be loaded.')).toBeInTheDocument();
    expect(screen.queryByText(/Nothing on these pages/u)).toBeNull();
  });

  test('signed out, asks the player to sign in and reads nothing', async () => {
    const { fake, me, pipe } = world();
    fake.signInAs(null);
    const spy = vi.spyOn(fake, 'logPage');
    const estimate = vi.spyOn(fake, 'estimate');
    localStorage.setItem(hudKey(me), pipe);
    renderIn(fake, <LoadedLog />, { path: '/log' });
    expect(await screen.findByRole('link', { name: /sign in/iu })).toBeInTheDocument();
    expect(spy).not.toHaveBeenCalled();
    expect(estimate).not.toHaveBeenCalled();
  });

  test('another account signing in reads its own log, never the last one\'s, not for a moment', async () => {
    const { fake, me, rival, pipe } = world();
    /* The app tells the router whose session this is (web/src/App.tsx), which empties the document held for the last account. */
    function Account() { useRouterAccount(usePlayer().session.account); return null; }
    localStorage.setItem(hudKey(me), pipe);
    renderIn(fake, <><LoadedLog /><Account /></>, { path: '/log', boot: await fake.boot() });
    await screen.findByRole('table');
    expect(document.body.textContent).toContain('Pipewrench');
    /* The next account's log is slow to come: nothing of the last one's is drawn meanwhile. */
    const real = fake.logPage.bind(fake);
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    vi.spyOn(fake, 'logPage').mockImplementation(async (b) => { await gate; return real(b); });
    act(() => fake.signInAs(rival));
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    expect(document.body.textContent).not.toContain('Pipewrench');
    expect(screen.queryByRole('table')).toBeNull();
    release();
    await waitFor(() => expect(screen.getByText(/^Nothing has settled for Gloomba yet\. A line comes here when a settlement scores it/u)).toBeInTheDocument());
    expect(document.body.textContent).not.toContain('Pipewrench');
  });
});

describe('My log is its document', () => {
  test('carries since when the player has held each character, and nothing where the document does not say', async () => {
    const { fake, pipe } = world();
    const page = await fake.logPage(null);
    const at = '2026-10-30T09:00:00.000Z';
    const held = (over: object) => logDataOf({ page: { ...page, ...over }, estimate: null }, [], null, null).heldSince;
    expect(held({ heldSince: [{ character: pipe, at }] })).toEqual(new Map([[pipe, at]]));
    expect(held({ heldSince: undefined })).toBeUndefined();
  });

  test('is whole in its first render, from the document: the lines, the tabs, the estimate and its words; nothing is read', async () => {
    const { fake, me, hoo } = world();
    localStorage.setItem(hudKey(me), hoo);
    const boot = await fake.boot();
    const estimate = await fake.estimate();
    const page = await fake.logPage(null);
    const estimateActs = await fake.actsById(estimate.lines.flatMap((l) => (l.act ? [l.act] : [])));
    const read = holdReads(fake, ['session']);
    renderIn(fake, <LogScreen doc={{ page, estimate, estimateActs }} />, { path: '/log', boot });
    expect(screen.getByRole('table', { name: 'Mrs. Hooligan\'s log, newest first' })).toBeInTheDocument();
    expect(within(screen.getByRole('navigation', { name: 'Whose log' })).getAllByRole('button')).toHaveLength(3);
    expect(cells(bodyRows()[0]!)[2]).toMatch(/^A Hype reaction on your post #3\./u);
    expect(bodyRows().map(cells).some((r) => r[1] === 'Settlement')).toBe(true);
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();
    await new Promise((r) => setTimeout(r, 30));
    expect(read).toEqual([]);
  });

  test('a match no settlement decided is said to be never settled once boot knows a later window settled, and not while it is only late', async () => {
    const DAY = 86_400_000;
    const instance = { ...testInstance, cards: [...testInstance.cards, { ...testInstance.cards[0]!, key: 'face-off', name: 'Face Off', reaches: ['character'] as const, lasts: { unit: 'day', count: 2 } as const, playPrice: () => 0, canApply: () => ({ ok: true, value: undefined }) as const, duel: { banDays: 3, restDays: 7 } }] } as unknown as typeof testInstance;
    const fake = buildWorld(undefined, instance);
    const me = fake.seed.account('me');
    const ash = fake.seed.character(me, 'Ash', 'face');
    const birch = fake.seed.character(fake.seed.account('rival'), 'Birch', 'heel');
    const { thread } = fake.seed.thread('general', ash, 'a thread', 'Opening.');
    const post = fake.seed.post(thread, birch, 'Birch speaks.');
    fake.seed.cards(me, { 'face-off': 1 });
    const start = fake.clock.now();
    fake.seed.settle({ at: start, ledger: [] });
    fake.seed.nextSettlementAt(start + DAY);
    fake.clock.advance(1000);
    fake.signInAs(me);
    expect(await fake.playCard('face-off', ash, birch, {}, '', 'character', post)).toMatchObject({ ok: true });
    const shown = async () => {
      const boot = await fake.boot();
      const view = renderIn(fake, <LogScreen doc={{ page: await fake.logPage(null), estimate: null }} />, { path: '/log', boot, instance });
      const text = document.body.textContent!;
      view.unmount();
      return text;
    };
    /* The match's window closes two days after `start`; a day past that nothing has settled, so it is only late. */
    fake.clock.advance(3 * DAY);
    const late = await shown();
    expect(late).toContain('Face Off');
    expect(late).not.toContain('never settled');
    fake.seed.settle({ at: start + 3 * DAY, ledger: [] });
    expect(await shown()).toContain('The match was never settled, so nobody was banned for it.');
  });

  test('the route reads one logPage and one estimate, and none of the reads they replace', async () => {
    const { fake, me, pipe } = world();
    const page = vi.spyOn(fake, 'logPage');
    const estimate = vi.spyOn(fake, 'estimate');
    const own = ['log', 'myCharacters', 'standingAmounts', 'season', 'turnsAnnounced', 'nextSettlementAt', 'effectStates'] as const;
    const spies = own.map((n) => vi.spyOn(fake, n));
    await open(fake, me, pipe);
    await screen.findByRole('table');
    expect(page).toHaveBeenCalledTimes(1);
    expect(page).toHaveBeenCalledWith(null);
    expect(estimate).toHaveBeenCalledTimes(1);
    expect(spies.map((spy) => spy.mock.calls.length)).toEqual(own.map(() => 0));
  });

  test('an estimate that is late fills in when it lands, with the Acts its lines name; the page does not wait for it', async () => {
    const { fake, me, hoo } = world();
    localStorage.setItem(hudKey(me), hoo);
    const real = fake.estimate.bind(fake);
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    vi.spyOn(fake, 'estimate').mockImplementation(async () => { await gate; return real(); });
    const boot = await fake.boot();
    const doc = await loadLog({ api: fake, signedIn: () => true }, () => Promise.resolve());
    expect(isSignedOutDoc(doc)).toBe(false);
    expect((doc as LogDoc).estimate).toBeNull();
    renderIn(fake, <LogScreen doc={doc as LogDoc} />, { path: '/log', boot });
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(bodyRows().some((r) => r.hasAttribute('data-kb-estimate'))).toBe(false);
    release();
    await waitFor(() => expect(bodyRows()[0]).toHaveAttribute('data-kb-estimate'));
    await waitFor(() => expect(cells(bodyRows()[0]!)[2]).toMatch(/^A Hype reaction on your post #3\./u));
  }, 10_000);

  test('the log says plainly when an admin hid a post and when it ended, in order with the other lines, naming no reporter', async () => {
    const { fake, me, pipe, p2 } = world();
    fake.seed.conductDecision({ account: me, outcome: 'hide', version: p2, at: at(29, 20) });
    fake.seed.conductDecision({ account: me, outcome: 'unhide', version: p2, at: at(30, 9) });
    await open(fake, me, pipe);
    await waitFor(() => expect(bodyRows().some((r) => /brought back your post/u.test(r.textContent ?? ''))).toBe(true));
    const said = bodyRows().map((r) => cells(r)[2] ?? '');
    const hidden = said.findIndex((t) => t.startsWith('An admin hid your post in a thread (code of conduct). An admin may have emailed you the details.'));
    const back = said.findIndex((t) => t === 'An admin brought back your post in a thread.');
    expect(hidden).toBeGreaterThan(-1);
    expect(back).toBeGreaterThan(-1);
    expect(back).toBeLessThan(hidden);
    expect(said.filter((t) => /An admin hid your post/u.test(t))).toHaveLength(1);
    expect(said.join(' ')).not.toMatch(/report(ed|er)/iu);
  });

  test('a hover on the Log tab makes one log_page, and writes nothing: no see_* call, no mark read', async () => {
    const { fake, me, pipe } = world();
    localStorage.setItem(hudKey(me), pipe);
    const env = { api: fake, signedIn: () => true };
    const routes: Route[] = [
      { path: '/', render: () => <Link to="/log">Log tab</Link> },
      { path: '/log', load: () => loadLog(env, () => Promise.resolve()), key: logKey, render: (_, doc) => <LogScreen doc={doc as LogDoc} /> },
    ];
    const page = vi.spyOn(fake, 'logPage');
    const writes = (['seeAlerts', 'seeSettlement', 'seeWelcome', 'markRead'] as const).map((n) => vi.spyOn(fake, n));
    renderIn(fake, <Routes routes={routes} />, { path: '/', boot: await fake.boot() });
    await userEvent.hover(screen.getByRole('link', { name: 'Log tab' }));
    await waitFor(() => expect(page).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, 150));
    expect(page).toHaveBeenCalledTimes(1);
    expect(writes.map((w) => w.mock.calls.length)).toEqual([0, 0, 0, 0]);
    expect(window.location.pathname).toBe('/');
  });
});

describe('the log\'s card lines (the cards plan\'s Task 6)', () => {
  /** The player plays Pipewrench and Mrs. Hooligan; the rival plays Gloomba; each has a post in one thread. */
  function cardWorld() {
    const fake = buildWorld();
    const { seed } = fake;
    const me = seed.account('me');
    const rival = seed.account('rival');
    const pipe = seed.character(me, 'Pipewrench', 'heel', { at: at(2) });
    const hoo = seed.character(me, 'Mrs. Hooligan', 'face', { at: at(3) });
    const glo = seed.character(rival, 'Gloomba', 'heel', { at: at(4) });
    const { thread, act: g1 } = seed.thread('general', glo, 'a thread', 'Gloomba opens.', { at: at(28, 9) });
    const p2 = seed.post(thread, pipe, 'Pipewrench speaks.', { at: at(28, 10) });
    const h3 = seed.post(thread, hoo, 'Mrs. Hooligan speaks.', { at: at(28, 11) });
    seed.wallet(me, 300);
    fake.signInAs(me);
    return { fake, me, rival, pipe, hoo, glo, g1, p2, h3 };
  }
  /* Whoops!'s look, as an instance gives the log a save worth a line (CardUi.logSave). */
  const cards = [{ key: 'whoops', lasts: () => 'Until it ends', effect: () => '', art: { color: '#000', ink: '#fff', canvas: '', mark: '', credit: 'Test' }, logSave: (state: unknown) => ((state as { clean?: boolean }).clean ? { what: 'Washed clean', said: 'The layer is washed clean, for every reader.' } : undefined) }];
  const show = async (fake: Fake, me: string, hud: string) => { localStorage.clear(); localStorage.setItem(hudKey(me), hud); return renderIn(fake, <LoadedLog />, { path: '/log', cards: cards as never, boot: await fake.boot() }); };
  const rowsOf = async () => { await screen.findByRole('table'); return bodyRows().map(cells); };

  test('a card bought: from the machine, at its price, in every tab, with the wallet after', async () => {
    const { fake, me, pipe, hoo } = cardWorld();
    fake.seed.buy(me, 'whoops', { at: at(28, 12) });
    await show(fake, me, pipe);
    expect(await rowsOf()).toEqual([['Oct 28 · 12:00', 'You bought Whoops!', 'From the Shop, for 1.00.', '−1.00', '2.00']]);
    fireEvent.click(tab('Mrs. Hooligan'));
    expect(bodyRows().map(cells)[0]![1]).toBe('You bought Whoops!');
    void hoo;
  });

  test('a card played: as which character, on whose post, and what the post added past the card', async () => {
    const { fake, me, pipe, g1 } = cardWorld();
    fake.seed.card(pipe, g1, 'whoops', { at: at(28, 13), paid: 25 });
    await show(fake, me, pipe);
    const [row] = await rowsOf();
    expect(row).toEqual(['Oct 28 · 13:00', 'You played Whoops!', 'As Pipewrench, on Gloomba\'s post #1. This play cost 0.25 more.', '−0.25', '2.75']);
    expect(within(bodyRows()[0]!).getByRole('link', { name: 'Gloomba\'s post #1' })).toHaveAttribute('href', expect.stringMatching(/#post-1$/u));
  });

  test('a play that cost nothing past the card says so, and leaves the wallet it cannot see unsaid', async () => {
    const { fake, me, pipe, g1 } = cardWorld();
    fake.seed.card(pipe, g1, 'whoops', { at: at(28, 13), paid: 0 });
    await show(fake, me, pipe);
    expect((await rowsOf())[0]!.slice(2)).toEqual(['As Pipewrench, on Gloomba\'s post #1. This play cost nothing more.', '0.00', '—']);
  });

  test('a play on one of the player\'s own characters\' posts is in both characters\' tabs', async () => {
    const { fake, me, pipe, hoo, h3 } = cardWorld();
    fake.seed.card(pipe, h3, 'whoops', { at: at(28, 13), paid: 0 });
    await show(fake, me, pipe);
    expect((await rowsOf())[0]![2]).toBe('As Pipewrench, on Mrs. Hooligan\'s post #3. This play cost nothing more.');
    fireEvent.click(tab('Mrs. Hooligan'));
    expect(bodyRows().map(cells)[0]![1]).toBe('You played Whoops!');
    void hoo;
  });

  test('a play on the player\'s post by someone else: who played what, with the caster\'s message, in the post\'s character\'s tab', async () => {
    const { fake, me, pipe, hoo, glo, p2 } = cardWorld();
    fake.seed.card(glo, p2, 'whoops', { at: at(28, 14), message: 'you dropped your ink' });
    await show(fake, me, pipe);
    expect((await rowsOf())[0]).toEqual(['Oct 28 · 14:00', 'A card on your post', 'Gloomba played Whoops! on your post #2, with the message “you dropped your ink”.', '0.00', '—']);
    fireEvent.click(tab('Mrs. Hooligan'));
    expect(screen.queryByRole('table')?.textContent ?? '').not.toContain('Gloomba played');
    void hoo;
  });

  test('a layer washed clean on the player\'s post: the card\'s own words for the save, when it is worth a line', async () => {
    const { fake, me, pipe, glo, p2 } = cardWorld();
    const play = fake.seed.card(glo, p2, 'whoops', { at: at(28, 14) });
    must(await fake.saveEffect(play, pipe, { strokes: [], clean: false }));
    const first = await show(fake, me, pipe);
    expect((await rowsOf()).map((r) => r[1])).toEqual(['A card on your post']);
    first.unmount();
    must(await fake.saveEffect(play, pipe, { strokes: [], clean: true }));
    await show(fake, me, pipe);
    const rows = await rowsOf();
    expect(rows.map((r) => r[1])).toContain('Washed clean');
    expect(rows.find((r) => r[1] === 'Washed clean')![2]).toBe('Gloomba\'s Whoops! on your post #2. The layer is washed clean, for every reader.');
  });

  test('each purchase and play shows its own wallet after it, two at one instant and at one price included', async () => {
    const { fake, me, pipe, g1, p2 } = cardWorld();
    fake.seed.wallet(me, 500);
    fake.seed.buy(me, 'whoops', { at: at(28, 12) });
    fake.seed.buy(me, 'whoops', { at: at(28, 12) });
    fake.seed.card(pipe, g1, 'whoops', { at: at(28, 13), paid: 25 });
    fake.seed.card(pipe, p2, 'whoops', { at: at(28, 14), paid: 50 });
    await show(fake, me, pipe);
    const rows = (await rowsOf()).map((r) => [r[1], r[3], r[4]]);
    expect(rows).toEqual([
      ['You played Whoops!', '−0.50', '2.25'],
      ['You played Whoops!', '−0.25', '2.75'],
      ['You bought Whoops!', '−1.00', '3.00'],
      ['You bought Whoops!', '−1.00', '4.00'],
    ]);
  });

  test('a play the log cannot read, or a card the instance no longer has, is said in plain words, never as a key or "undefined"', async () => {
    const { fake, me, pipe, glo, p2, g1 } = cardWorld();
    fake.seed.card(glo, p2, 'retired-card', { at: at(28, 14), message: '   ' });
    const mine = fake.seed.card(pipe, g1, 'whoops', { at: at(28, 15), paid: 0 });
    const page = await fake.logPage(null);
    vi.spyOn(fake, 'logPage').mockResolvedValue({ ...page, acts: page.acts.filter((a) => a.id !== mine) });
    await show(fake, me, pipe);
    const rows = await rowsOf();
    const text = rows.map((r) => r.join(' ')).join(' ');
    expect(text).not.toMatch(/undefined|retired-card|null/u);
    expect(rows.find((r) => r[1] === 'A card on your post')![2]).toBe('Gloomba played a card on your post #2.');
    expect(rows.find((r) => r[1] === 'You played Whoops!')![2]).toBe('As one of your characters, on a post. This play cost nothing more.');
  });

  test('a release from Stick Around is reading, and the log does not track it', async () => {
    const { fake, me, pipe, glo, p2 } = cardWorld();
    fake.signInAs(me);
    const play = fake.seed.card(glo, p2, 'whoops', { at: at(28, 14) });
    must(await fake.releaseEffect(play));
    await show(fake, me, pipe);
    expect((await rowsOf()).map((r) => r[1])).toEqual(['A card on your post']);
  });
});

function must<T>(a: { ok: true; value: T } | { ok: false; error: string }): T {
  if (!a.ok) throw new Error(a.error);
  return a.value;
}

/*
 * The breakdown as "12 Log, open" draws it (#88; the owner: "Looks good"): opened and closed from the keyboard with focus kept on
 * Show posts, each reason's shares adding up on screen to the reason's exact total, and the two sentences that say what a share is.
 */
describe('the breakdown', () => {
  /** The world, with a settlement on Oct 30 whose drew heat is split across three posts, whose shrug across two, and whose stolen thunder is scored over the window. */
  function split() {
    const w = world();
    const { seed } = w.fake;
    const p4 = seed.post(w.thread, w.pipe, 'Pipewrench again.', { at: at(29, 14) });
    const p5 = seed.post(w.thread, w.pipe, 'And again.', { at: at(29, 15) });
    seed.settle({
      at: at(30, 8, 17), turns: false,
      ledger: [
        { character: w.pipe, reason: 'heel.drewHeat', amount: 287, shares: [
          { act: w.p2, quadrant: 'excitedNegative', amount: 143 }, { act: p4, quadrant: 'excitedNegative', amount: 96 }, { act: p5, quadrant: 'boredNegative', amount: 48 },
        ] },
        { character: w.pipe, reason: 'heel.shrugged', amount: -7, shares: [{ act: w.p2, quadrant: 'calmPositive', amount: -4 }, { act: p4, quadrant: 'calmPositive', amount: -3 }] },
        { character: w.pipe, reason: 'heel.stoleThunder', amount: 12 },
      ],
    });
    return w;
  }
  /** Hundredths, as a share or a total is drawn: "+1.43", "−0.07". */
  const hundredths = (drawn: string) => Math.round(Number(drawn.replace('−', '-').replace('+', '')) * 100);

  test('opens and closes from the keyboard, with focus kept on Show posts and returned to it from inside', async () => {
    const { fake, me, pipe } = split();
    await open(fake, me, pipe);
    await screen.findByRole('table');
    const button = within(bodyRows()[0]!).getByRole('button', { name: 'Show posts' });
    const user = userEvent.setup();
    for (let k = 0; k < 40 && document.activeElement !== button; k++) await user.tab();
    expect(button).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(button).toHaveAttribute('aria-expanded', 'true');
    const breakdown = document.getElementById(button.getAttribute('aria-controls')!)!;
    expect(breakdown).toBeVisible();
    expect(button).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(breakdown).not.toBeVisible();
    expect(button).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(breakdown).toBeVisible();
    await user.tab();
    expect(breakdown).toContainElement(document.activeElement as HTMLElement);
    await user.keyboard('{Escape}');
    expect(breakdown).not.toBeVisible();
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(button).toHaveFocus();
  });

  test('each reason\'s shares, as drawn, add up to its total as drawn', async () => {
    const { fake, me, pipe } = split();
    await open(fake, me, pipe);
    await screen.findByRole('table');
    fireEvent.click(within(bodyRows()[0]!).getByRole('button', { name: 'Show posts' }));
    const reasons = document.querySelectorAll<HTMLElement>('.kb-log-breakdown:not([hidden]) .kb-log-reason');
    expect(reasons).toHaveLength(3);
    let shared = 0;
    for (const reason of reasons) {
      const total = hundredths(reason.querySelector('[data-kb-amount]')!.textContent!);
      const shares = [...reason.querySelectorAll('.kb-log-share .kb-log-num')].map((n) => hundredths(n.textContent!));
      if (shares.length === 0) continue;
      shared++;
      expect(shares.reduce((a, b) => a + b, 0)).toBe(total);
    }
    expect(shared).toBe(2);
    expect([...reasons].map((r) => r.getAttribute('aria-label'))).toEqual(['Drew heat', 'Stole the thunder', 'Shrugged off']);
  });

  test('two lines of one character and one reason that name different cards are both drawn, each under its own key', async () => {
    const w = world();
    const { seed } = w.fake;
    seed.settle({
      at: at(30, 8, 17), turns: false,
      ledger: [
        { character: w.pipe, reason: 'card.skim', amount: 30, params: { card: 'mooch' } },
        { character: w.pipe, reason: 'card.skim', amount: 20, params: { card: 'toll' } },
      ],
    });
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    await open(w.fake, w.me, w.pipe);
    await screen.findByRole('table');
    fireEvent.click(within(bodyRows()[0]!).getByRole('button', { name: 'Show posts' }));
    const reasons = document.querySelectorAll<HTMLElement>('.kb-log-breakdown:not([hidden]) .kb-log-reason');
    expect([...reasons].map((r) => r.querySelector('[data-kb-amount]')!.textContent)).toEqual(['+0.30', '+0.20']);
    expect(errors.mock.calls.filter((c) => /same key/u.test(String(c[0])))).toEqual([]);
  });

  test('it says what a share is, and that a reason with no post was scored over the whole window', async () => {
    const { fake, me, pipe } = split();
    await open(fake, me, pipe);
    await screen.findByRole('table');
    fireEvent.click(within(bodyRows()[0]!).getByRole('button', { name: 'Show posts' }));
    const breakdown = document.querySelector<HTMLElement>('.kb-log-breakdown:not([hidden])')!;
    expect(within(breakdown).getByText('Each reason\'s total is exact. It is split across your posts by how the live estimate valued their reactions.')).toBeInTheDocument();
    const thunder = within(breakdown).getByRole('region', { name: 'Stole the thunder' });
    expect(within(thunder).getByText('Scored over the whole window, not post by post.')).toBeInTheDocument();
    expect(within(within(breakdown).getByRole('region', { name: 'Drew heat' })).queryByText('Scored over the whole window, not post by post.')).toBeNull();
  });

  test('every nested amount, a reason\'s total and each post\'s share, stands in the Aura column, and the Wallet column is empty there', () => {
    /* Rendered below; here the rule the columns rest on: one set of widths for the table and the breakdown, so they cannot drift. */
    const css = logCss.replace(/\/\*[\s\S]*?\*\//gu, '');
    expect(css).toMatch(/--kb-log-aura:\s*110px/u);
    expect(css).toMatch(/--kb-log-wallet:\s*120px/u);
    expect(css).toMatch(/\.kb-log-breakdown-body\s*\{[^}]*margin-left:\s*calc\(var\(--kb-log-when\) \+ var\(--kb-log-what\)\)/u);
    for (const selector of ['.kb-log-reason-head', '.kb-log-share']) {
      const rule = new RegExp(`${selector.replace('.', '\\.')}\\s*\\{[^}]*grid-template-columns:([^;]*);`, 'u').exec(css)?.[1] ?? '';
      expect(rule, selector).toMatch(/var\(--kb-log-aura\)\s+var\(--kb-log-wallet\)/u);
    }
  });

  test('on the phone each post\'s kind stands beside its link, and no Wallet gap is drawn', () => {
    const css = logCss.replace(/\/\*[\s\S]*?\*\//gu, '');
    expect(css).toMatch(/\[data-kb-layout='phone'\]\) \.kb-log-share \{[^}]*grid-template-areas:\s*'post quadrant amount'/u);
    expect(css).toMatch(/\[data-kb-layout='phone'\]\) \.kb-log-wallet \{ display: none; \}/u);
  });

  test('on the phone the empty row draws no Aura or Wallet label over nothing, and the rule outweighs the cells\' own', () => {
    const css = logCss.replace(/\/\*[\s\S]*?\*\//gu, '');
    const rule = /\[data-kb-layout='phone'\]\) \.kb-log-table tbody > tr\[data-kb-kind='nothing'\] > td\.kb-log-num \{([^}]*)\}/u.exec(css);
    expect(rule, 'the nothing row has a phone rule for its number cells').not.toBeNull();
    expect(rule![1]).toMatch(/display:\s*none/u);
  });

  test('each nested row is its words, then its amount in the Aura column, then an empty Wallet cell', async () => {
    const { fake, me, pipe } = split();
    await open(fake, me, pipe);
    await screen.findByRole('table');
    fireEvent.click(within(bodyRows()[0]!).getByRole('button', { name: 'Show posts' }));
    const breakdown = document.querySelector<HTMLElement>('.kb-log-breakdown:not([hidden])')!;
    const nested = [...breakdown.querySelectorAll<HTMLElement>('.kb-log-reason-head, .kb-log-share')];
    /* Three reasons and the five shares of the two that were split across posts. */
    expect(nested).toHaveLength(3 + 5);
    for (const row of nested) {
      const aura = row.querySelector<HTMLElement>(':scope > [data-kb-column="aura"]')!;
      const wallet = row.querySelector<HTMLElement>(':scope > [data-kb-column="wallet"]')!;
      expect(aura, row.textContent ?? '').not.toBeNull();
      expect(aura.textContent).toMatch(/^[+−]\d\.\d\d$/u);
      expect(wallet.textContent).toBe('');
      expect(wallet).toHaveAttribute('aria-hidden', 'true');
      /* In order: the words, the Aura amount, the Wallet gap. */
      expect(row.lastElementChild).toBe(wallet);
      expect(wallet.previousElementSibling).toBe(aura);
    }
    /* Nothing under Wallet but the settlement's own balance. */
    expect(breakdown.querySelectorAll('[data-kb-column="wallet"]:not(:empty)')).toHaveLength(0);
  });
});

describe('My log: the Mod Bots\' lines (the design, section 9)', () => {
  /** The Clerk filed a visit on Pipewrench's post, a ban followed, and Pipewrench reported Gloomba's post; each is the player's own. */
  function modded() {
    const w = world();
    const clerk = w.fake.seed.staff('clerk', 'The Clerk', 'mod');
    const visit = w.fake.seed.visit(clerk, w.p2, { at: at(30, 9), endsInMs: 3_600_000 });
    w.fake.seed.visitEnd(visit, { outcome: 'filed', line: 'Filed.', at: at(30, 12), unposted: true });
    const inf = w.fake.seed.infraction(visit, { points: 2, at: at(30, 12) });
    const gp = w.fake.seed.post(w.thread, w.glo, 'Gloomba again.', { at: at(30, 13) });
    /* Through the door, as a player reports: it is paid from the wallet, and the log reads what was paid from the wallet's event. */
    void w.fake.fileReport(w.pipe, gp, 'rude');
    return { ...w, clerk, visit, inf };
  }

  test('says each in plain words in the character\'s tab, and nothing of the rival\'s', async () => {
    const { fake, me, pipe, hoo } = modded();
    await open(fake, me, pipe);
    await screen.findByRole('table');
    const text = bodyRows().map((r) => cells(r).join(' | ')).join('\n');
    expect(text).toContain('Warn points: 2 points');
    expect(text).toContain('The Clerk\'s visit to your post #2 filed Rule 2: No double posting: 2 warn points for Pipewrench, dropping off');
    expect(text).toContain('You reported a post');
    expect(text).toContain('Pipewrench reported post #4, for 0.25 Aura. The report is public. The Clerk dismissed it. The 0.25 Aura was spent.');
    /* The other mask's tab has none of them. */
    await userEvent.click(tab('Mrs. Hooligan'));
    expect(bodyRows().map((r) => cells(r).join(' ')).join('\n')).not.toContain('Warn points');
    void hoo;
  });

  test('a report whose judgment failed shows the refunded line, and the same for an appeal', async () => {
    const { fake, me, pipe, glo, thread } = modded();
    const gp = fake.seed.post(thread, glo, 'Gloomba once more.', { at: at(30, 16) });
    fake.seed.judging({ report: 'failed' });
    void fake.fileReport(pipe, gp, 'rude');
    await open(fake, me, pipe);
    await screen.findByRole('table');
    const text = bodyRows().map((r) => cells(r).join(' | ')).join('\n');
    expect(text).toMatch(/could not hear it, so your Aura came back \(0\.25\), and you can make it again\./u);
  });

  test('a report whose visit opened none (a repeat after the earlier visit ended) shows its line in the character\'s tab, and nothing of it in another player\'s log', async () => {
    const { fake, me, pipe, glo, thread, clerk } = modded();
    const gp = fake.seed.post(thread, glo, 'Gloomba a third time.', { at: at(30, 16) });
    const earlier = fake.seed.visit(clerk, gp, { at: at(30, 14), charges: [{ cause: 'report' }] });
    fake.seed.visitEnd(earlier, { outcome: 'filed', line: 'Filed.', at: at(30, 15) });
    fake.seed.judging({ report: 'visit' });
    void fake.fileReport(pipe, gp, 'rude again');
    await open(fake, me, pipe);
    await screen.findByRole('table');
    const text = bodyRows().map((r) => cells(r).join(' | ')).join('\n');
    expect(text).toContain('The Clerk judged it a visit, but no visit opened: the post had already been visited after a report on that charge, and a post is not charged twice for one breach. Your Aura came back (0.25). It still counts as one of Pipewrench\'s reports for that day.');
    fake.signInAs(fake.seed.account('rival3'));
    expect((await fake.log()).reports).toEqual([]);
  });

  test('an appeal and its ruling are a line of their own, and the player reads only their own characters\' lines', async () => {
    const { fake, me, pipe, clerk, inf } = modded();
    void fake.fileAppeal(pipe, inf, 'It was a mistake.');
    void clerk;
    await open(fake, me, pipe);
    await screen.findByRole('table');
    expect(bodyRows().map((r) => cells(r).join(' | ')).join('\n')).toContain('Pipewrench appealed the warn points from your post #2, for 0.50 Aura. The plea is public. The Clerk upheld it. Nothing changed.');
    /* The rival's view of the same world holds none of these lines. */
    fake.signInAs(fake.seed.account('rival2'));
    expect((await fake.log()).infractions).toEqual([]);
    expect((await fake.log()).reports).toEqual([]);
    expect((await fake.log()).appeals).toEqual([]);
  });
});


describe('My log: Spin thread on a report\'s and an appeal\'s answer', () => {
  function answered() {
    const w = world();
    const clerk = w.fake.seed.staff('clerk', 'The Clerk', 'mod');
    const visit = w.fake.seed.visit(clerk, w.p2, { at: at(30, 9), endsInMs: 3_600_000 });
    w.fake.seed.visitEnd(visit, { outcome: 'filed', line: 'Filed.', at: at(30, 12) });
    const inf = w.fake.seed.infraction(visit, { points: 2, at: at(30, 12) });
    const gp = w.fake.seed.post(w.thread, w.glo, 'Gloomba again.', { at: at(30, 13) });
    return { ...w, clerk, inf, gp };
  }

  test('a report row with a verdict has "Spin thread", labeled by the Mod\'s name, which opens the spin form from the verdict and returns focus on cancel', async () => {
    const { fake, me, pipe, gp } = answered();
    await fake.fileReport(pipe, gp, 'rude');
    await open(fake, me, pipe);
    await screen.findByRole('table');
    const verdict = (await fake.log()).reports[0]!.answer!;
    const button = await screen.findByRole('button', { name: 'Spin thread from The Clerk\'s verdict' });
    expect(button).toHaveTextContent('Spin thread');
    await userEvent.click(button);
    const form = await screen.findByRole('form', { name: /The Clerk's verdict/u });
    expect(form).toHaveTextContent('Spinning a thread from The Clerk\'s verdict');
    expect(form.querySelector('input')!.id).toBe(`spin-title-${verdict}`);
    await userEvent.type(within(form).getByRole('textbox', { name: 'Thread title' }), 'Draft');
    await userEvent.click(within(form).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(button).toHaveFocus());
  });

  test('when the opener is gone as the form closes, focus goes to the log\'s table and not to the page', async () => {
    const { fake, me, pipe, gp } = answered();
    await fake.fileReport(pipe, gp, 'rude');
    await open(fake, me, pipe);
    const table = await screen.findByRole('table');
    const button = await screen.findByRole('button', { name: 'Spin thread from The Clerk\'s verdict' });
    await userEvent.click(button);
    const form = await screen.findByRole('form', { name: /The Clerk's verdict/u });
    button.remove();
    await userEvent.click(within(form).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(table).toHaveFocus());
  });

  test('moving to another row\'s Spin thread keeps the first one\'s draft for when it is pressed again', async () => {
    const { fake, me, pipe, inf, gp } = answered();
    await fake.fileReport(pipe, gp, 'rude');
    await fake.fileAppeal(pipe, inf, 'It was a mistake.');
    await open(fake, me, pipe);
    await screen.findByRole('table');
    const first = await screen.findByRole('button', { name: 'Spin thread from The Clerk\'s verdict' });
    const second = await screen.findByRole('button', { name: 'Spin thread from The Clerk\'s ruling' });
    await userEvent.click(first);
    await userEvent.type(await screen.findByRole('textbox', { name: 'Thread title' }), 'First draft');
    await userEvent.click(second);
    const other = await screen.findByRole('form', { name: /ruling/u });
    expect(within(other).getByRole('textbox', { name: 'Thread title' })).toHaveValue('');
    await userEvent.type(within(other).getByRole('textbox', { name: 'Thread title' }), 'Second draft');
    await userEvent.click(first);
    expect(await screen.findByRole('textbox', { name: 'Thread title' })).toHaveValue('First draft');
    await userEvent.click(second);
    expect(await screen.findByRole('textbox', { name: 'Thread title' })).toHaveValue('Second draft');
  });

  test('an appeal row with a ruling has it too, labeled as the ruling; a row with no answer has none', async () => {
    const { fake, me, pipe, inf, gp } = answered();
    await fake.fileAppeal(pipe, inf, 'It was a mistake.');
    fake.seed.judging({ report: 'failed' });
    await fake.fileReport(pipe, gp, 'rude');
    await open(fake, me, pipe);
    await screen.findByRole('table');
    /* The failed report's row is there, and has no answer, so no button of its own. */
    expect(await screen.findByText(/could not hear it, so your Aura came back/u)).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Spin thread from The Clerk\'s ruling' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /verdict/u })).toBeNull();
    expect(screen.getAllByRole('button', { name: /^Spin thread from/u })).toHaveLength(1);
  });
});


describe('My log: the way out of a ban', () => {
  function banned() {
    const w = world();
    const clerk = w.fake.seed.staff('clerk', 'The Clerk', 'mod');
    const visit = w.fake.seed.visit(clerk, w.p2, { at: w.fake.clock.now() - 4 * 3_600_000, endsInMs: 3_600_000 });
    const inf = w.fake.seed.infraction(visit, { points: 10, band: 'severe' });
    const ban = w.fake.seed.ban(w.pipe, w.fake.clock.now() + 86_400_000, { infraction: inf, days: 1 });
    return { ...w, ban };
  }

  test('the ban\'s line offers "Appeal to the Boss", which opens the form and sends the ban\'s Act; once appealed the offer is gone', async () => {
    const { fake, me, pipe, ban } = banned();
    await open(fake, me, pipe);
    await screen.findByRole('table');
    await userEvent.click(await screen.findByRole('button', { name: 'Appeal to the Boss · 0.50 Aura' }));
    const form = await screen.findByRole('dialog', { name: 'Appeal the ban' });
    await userEvent.type(await within(form).findByRole('textbox', { name: 'Your plea (public)' }), 'I have learned.');
    await userEvent.click(within(form).getByRole('button', { name: 'Appeal · 0.50 Aura' }));
    await waitFor(() => expect(within(form).getByRole('status')).toHaveTextContent('The Boss heard it'));
    expect((await fake.log()).appeals[0]).toMatchObject({ punishment: ban, punishmentKind: 'ban' });
  });

  test('the ban appeal\'s answer spins from the log: the overlay closes, the spin form opens named for the ruling (never "the Boss", who may not be the hearer), and focus is not left on the page', async () => {
    const { fake, me, pipe } = banned();
    await open(fake, me, pipe);
    await screen.findByRole('table');
    const appeal = await screen.findByRole('button', { name: 'Appeal to the Boss · 0.50 Aura' });
    await userEvent.click(appeal);
    const overlay = await screen.findByRole('dialog', { name: 'Appeal the ban' });
    await userEvent.type(await within(overlay).findByRole('textbox', { name: 'Your plea (public)' }), 'I have learned.');
    await userEvent.click(within(overlay).getByRole('button', { name: 'Appeal · 0.50 Aura' }));
    await userEvent.click(await within(overlay).findByRole('button', { name: 'Spin thread from the ruling' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Appeal the ban' })).toBeNull());
    const form = await screen.findByRole('form', { name: /the ruling/u });
    await userEvent.click(within(form).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('form', { name: /the ruling/u })).toBeNull());
    await waitFor(() => expect(document.body).not.toHaveFocus());
  });

  test('an appeal whose judgment failed leaves the offer, as its own line says you can appeal again', async () => {
    const { fake, me, pipe, ban } = banned();
    fake.seed.judging({ appeal: 'failed' });
    void fake.fileAppeal(pipe, ban, 'Please.');
    await open(fake, me, pipe);
    await screen.findByRole('table');
    expect(await screen.findByRole('button', { name: 'Appeal to the Boss · 0.50 Aura' })).toBeInTheDocument();
    expect(document.body).toHaveTextContent('No one could hear it, so your Aura came back and you can appeal again.');
  });

  test('is on no one else\'s log', async () => {
    const { fake } = banned();
    const stranger = fake.seed.account('stranger');
    fake.seed.character(stranger, 'Stranger', 'face');
    fake.signInAs(stranger);
    await open(fake, stranger, null);
    await screen.findByRole('heading', { level: 1, name: 'My log' });
    await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).toBeNull());
    expect(screen.queryByRole('button', { name: /^Appeal to the Boss/u })).toBeNull();
    expect((await fake.log()).bans).toEqual([]);
  });
});

/* The entrance's marks (the glass entrances plan, Task 7), read as the entrance reads them. */
describe('My log, as an entrance reads it', () => {
  test('a line is a row of text cells whose Aura figure is a figure (never a count), and Show posts is a control', async () => {
    const { fake, me, pipe } = world();
    await open(fake, me, pipe);
    await screen.findByRole('table', { name: 'Pipewrench\'s log, newest first' });
    const found = readEntrants(document.querySelector<HTMLElement>('.kb-log')!, 5000);
    const first = bodyRows()[0]!;
    expect(found.find((f) => f.el === first)?.role).toBe('row');
    const roles = found.filter((f) => f.within === found.findIndex((g) => g.el === first)).map((f) => [f.role, f.el.getAttribute('data-kb-label')]);
    expect(roles).toEqual([['text', 'When (UTC)'], ['text', 'What'], ['text', 'Details'], ['figure', 'Aura'], ['text', 'Wallet']]);
    const posts = within(first).getByRole('button', { name: 'Show posts' });
    expect(found.find((f) => f.el === posts)?.role).toBe('control');
    expect(found.some((f) => f.role === 'count')).toBe(false);
  });
});
