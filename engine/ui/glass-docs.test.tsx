import { render } from '@testing-library/react';
import { Suspense, useEffect } from 'react';
import { describe, expect, test, vi } from 'vitest';
import type { KayfaApi } from './data/api.ts';
import { SIGNED_OUT_DOC } from './screen-docs.ts';
import { alertsKey, charactersKey, ESTIMATE_WAIT_MS, isNotAdminDoc, lazyScreen, loadAlerts, loadChunk, loadContact, loadLog, loadMyCharacters, loadQueue, loadSeason, loadSettings, loadTrading, loadUpdates, logKey, NOT_ADMIN_DOC, queueKey, seasonAsked, seasonKey, settingsKey, tradingKey, updatesAsked, updatesKey, withPreload } from './glass-docs.ts';

const q = (s: string) => new URLSearchParams(s);
const deferred = <T = void>() => {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
};
const settled = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };

/** An api whose every read fails the test but the ones named. */
const apiOf = (reads: Record<string, unknown>) => reads as unknown as KayfaApi;
const signed = (is: boolean) => () => is;

describe('the keys', () => {
  test('My characters and Edit profile are one key', () => {
    expect(charactersKey()).toBe('/characters');
  });

  test('a season is keyed by its tab, season, character and page; an address that asks the same thing keys the same', () => {
    expect(seasonKey(q(''))).toBe(seasonKey(q('tab=rankings')));
    expect(seasonKey(q('tab=rankings'))).not.toBe(seasonKey(q('tab=news')));
    expect(seasonKey(q('tab=rankings&page=2'))).not.toBe(seasonKey(q('tab=rankings')));
    expect(seasonKey(q('tab=rankings&season=3'))).not.toBe(seasonKey(q('tab=rankings')));
    expect(seasonKey(q('season=3&character=c1'))).not.toBe(seasonKey(q('season=3')));
    expect(seasonKey(q('page=abc'))).toBe(seasonKey(q('')));
  });

  test('a season asked for is a whole number from 1, a character only with a season, and a page as it is written', () => {
    expect(seasonAsked(q('tab=news'))).toEqual({ tab: 'news', season: null, character: null, page: null });
    expect(seasonAsked(q('season=0&character=c1'))).toEqual({ tab: 'rankings', season: null, character: null, page: null });
    expect(seasonAsked(q('season=2&character=c1&page=3'))).toEqual({ tab: 'rankings', season: 2, character: 'c1', page: 3 });
  });

  test('Settings is keyed by its section', () => {
    expect(settingsKey(q(''))).toBe('accessibility');
    expect(settingsKey(q('section=bogus'))).toBe('accessibility');
    expect(settingsKey(q('section=account'))).toBe('account');
    expect(settingsKey(q('section=notifications'))).toBe('notifications');
  });
});

describe('the loaders', () => {
  test('a lazy screen\'s chunk and its document are awaited together: both start at once, and neither alone lands the route', async () => {
    const chunk = deferred();
    const doc = deferred<unknown>();
    const preload = vi.fn(() => chunk.promise);
    const myCharactersPage = vi.fn(() => doc.promise);
    let landed = false;
    void loadMyCharacters({ api: apiOf({ myCharactersPage }), signedIn: signed(true) }, preload).then(() => { landed = true; });
    await settled();
    expect(preload).toHaveBeenCalledTimes(1);
    expect(myCharactersPage).toHaveBeenCalledTimes(1);
    doc.resolve({ characters: [] });
    await settled();
    expect(landed).toBe(false);
    chunk.resolve();
    await settled();
    expect(landed).toBe(true);
  });

  test('the document alone landing early waits for the chunk, and a chunk that fails fails the load', async () => {
    const preload = vi.fn(() => Promise.reject(new Error('chunk')));
    await expect(loadContact({ api: apiOf({ adminContact: () => Promise.resolve([]) }), signedIn: signed(false) }, preload)).rejects.toThrow('chunk');
  });

  test('signed out, a document loader answers the marker with no request, and the chunk is still loaded', async () => {
    const preload = vi.fn(() => Promise.resolve());
    const read = vi.fn();
    const env = { api: apiOf({ myCharactersPage: read, seasonPage: read, invites: read }), signedIn: signed(false) };
    expect(await loadMyCharacters(env, preload)).toBe(SIGNED_OUT_DOC);
    expect(await loadSeason(env, q('tab=news'), preload)).toBe(SIGNED_OUT_DOC);
    expect(await loadSettings(env, q('section=account'), preload)).toBe(SIGNED_OUT_DOC);
    expect(read).not.toHaveBeenCalled();
    expect(preload).toHaveBeenCalledTimes(3);
  });

  test('Contact reads signed out, one adminContact call', async () => {
    const adminContact = vi.fn(() => Promise.resolve([{ label: 'Mail', href: 'mailto:a@b.c' }]));
    const doc = await loadContact({ api: apiOf({ adminContact }), signedIn: signed(false) }, () => Promise.resolve());
    expect(adminContact).toHaveBeenCalledTimes(1);
    expect(doc).toEqual([{ label: 'Mail', href: 'mailto:a@b.c' }]);
  });

  test('Season asks seasonPage with what the address names', async () => {
    const seasonPage = vi.fn(() => Promise.resolve({ tab: 'news' }));
    const env = { api: apiOf({ seasonPage }), signedIn: signed(true) };
    await loadSeason(env, q('tab=rankings&season=2&character=c1&page=3'), () => Promise.resolve());
    expect(seasonPage).toHaveBeenLastCalledWith('rankings', 2, 'c1', 3);
    await loadSeason(env, q('tab=news'), () => Promise.resolve());
    expect(seasonPage).toHaveBeenLastCalledWith('news', null, null, null);
  });

  test('a season that does not exist answers null, which the router shows as "can\'t be found"', async () => {
    const env = { api: apiOf({ seasonPage: () => Promise.resolve(null) }), signedIn: signed(true) };
    expect(await loadSeason(env, q('season=99'), () => Promise.resolve())).toBeNull();
  });

  test('Settings reads the invites in Account alone; every other section is its chunk alone', async () => {
    const invites = vi.fn(() => Promise.resolve([]));
    const myConnections = vi.fn(() => Promise.resolve([{ provider: 'discord' as const, at: '2026-10-29T12:00:00.000Z' }]));
    const env = { api: apiOf({ invites, signInAddress: () => Promise.resolve('a@b.c'), myConnections }), signedIn: signed(true) };
    const preload = vi.fn(() => Promise.resolve());
    expect(await loadSettings(env, q('section=account'), preload)).toEqual({ invites: [], address: 'a@b.c', connections: [{ provider: 'discord', at: '2026-10-29T12:00:00.000Z' }] });
    expect(invites).toHaveBeenCalledTimes(1);
    expect(await loadSettings(env, q(''), preload)).toBeUndefined();
    expect(await loadSettings(env, q('section=notifications'), preload)).toBeUndefined();
    expect(invites).toHaveBeenCalledTimes(1);
    expect(preload).toHaveBeenCalledTimes(3);
  });

  test('an address or connections that cannot be read do not fail Account: the row says so', async () => {
    const env = { api: apiOf({ invites: () => Promise.resolve([]), signInAddress: () => Promise.reject(new Error('no')), myConnections: () => Promise.reject(new Error('no')) }), signedIn: signed(true) };
    expect(await loadSettings(env, q('section=account'), () => Promise.resolve())).toEqual({ invites: [], address: null, connections: null });
  });

  test('a screen with no document loads its chunk and answers nothing', async () => {
    const preload = vi.fn(() => Promise.resolve('chunk'));
    expect(await loadChunk(preload)).toBeUndefined();
    expect(preload).toHaveBeenCalledTimes(1);
  });
});

describe('withPreload', () => {
  test('lands when the chunk and the extra have, and resolves to the chunk', async () => {
    const chunk = { default: () => null };
    const order: string[] = [];
    const screen = lazyScreen(() => new Promise<typeof chunk>((done) => setTimeout(() => { order.push('chunk'); done(chunk); }, 5)));
    const more = vi.fn(() => new Promise<void>((done) => setTimeout(() => { order.push('more'); done(); }, 15)));
    expect(await withPreload(screen, more).preload()).toBe(chunk);
    expect(order).toEqual(['chunk', 'more']);
    expect(more).toHaveBeenCalledTimes(1);
  });

  test('with no extra it is the screen as it was; an extra that fails does not fail the screen', async () => {
    const chunk = { default: () => null };
    expect(await withPreload(lazyScreen(() => Promise.resolve(chunk))).preload()).toBe(chunk);
    expect(await withPreload(lazyScreen(() => Promise.resolve(chunk)), () => Promise.reject(new Error('offline'))).preload()).toBe(chunk);
    expect(await withPreload(lazyScreen(() => Promise.resolve(chunk)), () => { throw new Error('threw at once'); }).preload()).toBe(chunk);
  });

  test('keeps the screen\'s own component', () => {
    const screen = lazyScreen(() => Promise.resolve({ default: () => null }));
    expect(withPreload(screen).Component).toBe(screen.Component);
  });
});

describe('lazyScreen', () => {
  test('preload imports the chunk once, and the component uses the same import', async () => {
    const importer = vi.fn(() => Promise.resolve({ default: () => null }));
    const screen = lazyScreen(importer);
    await screen.preload();
    await screen.preload();
    expect(importer).toHaveBeenCalledTimes(1);
    expect(screen.Component).toBeDefined();
  });

  test('a screen whose chunk has landed draws its content in the first render, with no Suspense fallback, and keeps its state across re-renders', async () => {
    let mounts = 0;
    const Screen = ({ label }: { readonly label: string }) => { useEffect(() => { mounts += 1; }, []); return <p>{label}</p>; };
    const screen = lazyScreen(() => Promise.resolve({ default: Screen }));
    await screen.preload();
    const Shown = screen.Component;
    const view = render(<Suspense fallback={<div aria-busy="true" data-testid="fallback" />}><Shown label="one" /></Suspense>);
    /* Synchronously after the render: a lazy component would still be on its fallback here. */
    expect(view.queryByTestId('fallback')).toBeNull();
    expect(view.getByText('one')).toBeInTheDocument();
    view.rerender(<Suspense fallback={<div aria-busy="true" data-testid="fallback" />}><Shown label="two" /></Suspense>);
    expect(view.getByText('two')).toBeInTheDocument();
    expect(mounts).toBe(1);
  });

  test('a screen drawn before its chunk lands falls back, then draws the chunk once and is not remounted when the chunk is in', async () => {
    let mounts = 0;
    const Screen = ({ label }: { readonly label: string }) => { useEffect(() => { mounts += 1; }, []); return <p>{label}</p>; };
    const screen = lazyScreen(() => Promise.resolve({ default: Screen }));
    const Shown = screen.Component;
    const tree = (label: string) => <Suspense fallback={<div data-testid="fallback" />}><Shown label={label} /></Suspense>;
    const view = render(tree('one'));
    expect(view.getByTestId('fallback')).toBeInTheDocument();
    await screen.preload();
    expect(await view.findByText('one')).toBeInTheDocument();
    view.rerender(tree('two'));
    expect(view.getByText('two')).toBeInTheDocument();
    expect(mounts).toBe(1);
  });

  test('a chunk that failed is imported again on the next preload', async () => {
    const importer = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ default: () => null });
    const screen = lazyScreen(importer);
    await expect(screen.preload()).rejects.toThrow('offline');
    await screen.preload();
    expect(importer).toHaveBeenCalledTimes(2);
  });
});

describe('the alerts, updates, queue and log keys', () => {
  test('alerts, the queue and the log each have one key; the log and the settlement summary share it', () => {
    expect(alertsKey()).toBe('/alerts');
    expect(queueKey()).toBe('/admin/queue');
    expect(logKey()).toBe('/log');
  });

  test('updates are keyed by the open update, the writer asked for and its handover; an address that asks the same thing keys the same', () => {
    expect(updatesKey(q(''))).toBe(updatesKey(q('foo=bar')));
    expect(updatesKey(q('update=a'))).not.toBe(updatesKey(q('')));
    expect(updatesKey(q('update=a'))).not.toBe(updatesKey(q('update=b')));
    expect(updatesKey(q('write=handover&handover=2'))).not.toBe(updatesKey(q('write=handover&handover=3')));
    expect(updatesKey(q('write=handover&handover=2'))).not.toBe(updatesKey(q('')));
  });

  test('a handover is asked only with the writer, and only a whole number from 1', () => {
    expect(updatesAsked(q('update=a'))).toEqual({ update: 'a', write: null, handover: null });
    expect(updatesAsked(q('write=handover&season=2')).handover).toBeNull();
    expect(updatesAsked(q('handover=2'))).toEqual({ update: null, write: null, handover: null });
    expect(updatesAsked(q('write=handover&handover=2'))).toEqual({ update: null, write: 'handover', handover: 2 });
    expect(updatesAsked(q('write=handover&handover=0')).handover).toBeNull();
    expect(updatesAsked(q('write=handover&handover=3.5')).handover).toBeNull();
    expect(updatesAsked(q('write=handover&handover=abc')).handover).toBeNull();
  });
});

describe('the alerts, updates, queue and log loaders', () => {
  const chunk = () => Promise.resolve();

  test('signed out, each answers the marker with no request, and the chunk is still loaded', async () => {
    const read = vi.fn();
    const env = { api: apiOf({ alertsPage: read, updatesPage: read, queuePage: read, logPage: read, estimate: read }), signedIn: signed(false) };
    const preload = vi.fn(chunk);
    expect(await loadAlerts(env, preload)).toBe(SIGNED_OUT_DOC);
    expect(await loadUpdates(env, q(''), preload)).toBe(SIGNED_OUT_DOC);
    expect(await loadQueue(env, preload)).toBe(SIGNED_OUT_DOC);
    expect(await loadLog(env, preload)).toBe(SIGNED_OUT_DOC);
    expect(read).not.toHaveBeenCalled();
    expect(preload).toHaveBeenCalledTimes(4);
  });

  test('alerts read the newest page, and updates read what the address names', async () => {
    const alertsPage = vi.fn(() => Promise.resolve({ alerts: [] }));
    const updatesPage = vi.fn(() => Promise.resolve({ updates: [] }));
    const env = { api: apiOf({ alertsPage, updatesPage }), signedIn: signed(true) };
    await loadAlerts(env, chunk);
    expect(alertsPage).toHaveBeenCalledWith(null);
    await loadUpdates(env, q('update=a&write=handover&handover=2'), chunk);
    expect(updatesPage).toHaveBeenLastCalledWith('a', null, 2);
    await loadUpdates(env, q('update=a&write=handover&season=2'), chunk);
    expect(updatesPage).toHaveBeenLastCalledWith('a', null, null);
  });

  test('the queue answers the page for an admin and a marker of its own for anyone else, which is no "can\'t be found"', async () => {
    const page = { queue: {} };
    const queuePage = vi.fn().mockResolvedValueOnce(page).mockResolvedValueOnce(null);
    const boards = vi.fn(() => Promise.resolve([{ id: 'b' }]));
    const env = { api: apiOf({ queuePage, boards }), signedIn: signed(true) };
    expect(await loadQueue(env, chunk)).toEqual({ ...page, boards: [{ id: 'b' }] });
    const other = await loadQueue(env, chunk);
    expect(other).toBe(NOT_ADMIN_DOC);
    expect(isNotAdminDoc(other)).toBe(true);
    expect(isNotAdminDoc(page)).toBe(false);
    expect(boards).toHaveBeenCalledTimes(2);
    expect(queuePage).toHaveBeenCalledTimes(2);
  });

  test('nothing a loader reads writes: no see_*, no mark read', async () => {
    const write = vi.fn();
    const api = apiOf({
      alertsPage: () => Promise.resolve({}), updatesPage: () => Promise.resolve({}), queuePage: () => Promise.resolve({}), boards: () => Promise.resolve([]),
      logPage: () => Promise.resolve({ acts: [], log: { cards: [] } }), estimate: () => Promise.resolve({ lines: [] }),
      seeAlerts: write, seeSettlement: write, seeWelcome: write, markRead: write,
    });
    const env = { api, signedIn: signed(true) };
    await Promise.all([loadAlerts(env, chunk), loadUpdates(env, q(''), chunk), loadQueue(env, chunk), loadLog(env, chunk)]);
    expect(write).not.toHaveBeenCalled();
  });

  test('the log reads its page beside the estimate, and the estimate\'s Acts the page did not name', async () => {
    const logPage = vi.fn(() => Promise.resolve({ acts: [{ id: 'a1' }], log: { cards: [] } }));
    const estimate = vi.fn(() => Promise.resolve({ lines: [{ act: 'a1' }, { act: 'a2' }, { act: null }, { act: 'a2' }] }));
    const actsById = vi.fn((ids: readonly string[]) => Promise.resolve(ids.map((id) => ({ id }))));
    const doc = await loadLog({ api: apiOf({ logPage, estimate, actsById }), signedIn: signed(true) }, chunk);
    expect(logPage).toHaveBeenCalledWith(null);
    expect(estimate).toHaveBeenCalledTimes(1);
    expect(actsById).toHaveBeenCalledWith(['a2']);
    expect(doc).toMatchObject({ estimate: { lines: expect.any(Array) }, estimateActs: [{ id: 'a2' }] });
  });

  test('the log reads the pound rows\' Acts its page does not name, and a failed read leaves the page', async () => {
    const logPage = vi.fn(() => Promise.resolve({ acts: [{ id: 'a1' }], log: { cards: [], pound: [{ act: 'a1' }, { act: 'a2' }, { act: null }, { act: 'a2' }] } }));
    const estimate = vi.fn(() => Promise.resolve({ lines: [] }));
    const actsById = vi.fn((ids: readonly string[]) => Promise.resolve(ids.map((id) => ({ id }))));
    const doc = await loadLog({ api: apiOf({ logPage, estimate, actsById }), signedIn: signed(true) }, chunk);
    expect(actsById).toHaveBeenCalledTimes(1);
    expect(actsById).toHaveBeenCalledWith(['a2']);
    expect(doc).toMatchObject({ page: { acts: [{ id: 'a1' }, { id: 'a2' }] } });
    const failed = await loadLog({ api: apiOf({ logPage, estimate, actsById: () => Promise.reject(new Error('down')) }), signedIn: signed(true) }, chunk);
    expect(failed).toMatchObject({ page: { acts: [{ id: 'a1' }] } });
  });

  test('the log asks for no Act when the page holds every pound row\'s', async () => {
    const logPage = vi.fn(() => Promise.resolve({ acts: [{ id: 'a1' }], log: { cards: [], pound: [{ act: 'a1' }] } }));
    const actsById = vi.fn(() => Promise.resolve([]));
    await loadLog({ api: apiOf({ logPage, estimate: () => Promise.resolve({ lines: [] }), actsById }), signedIn: signed(true) }, chunk);
    expect(actsById).not.toHaveBeenCalled();
  });

  test('the conduct read names which versions\' characters are real, leaving out a veil\'s stand-in, and a failed read names none', async () => {
    const logPage = vi.fn(() => Promise.resolve({ acts: [], log: { cards: [] } }));
    const conductLog = vi.fn(() => Promise.resolve([{ versionAct: 'v1', thread: 't1' }, { versionAct: 'v2', thread: 't1' }, { versionAct: 'v3', thread: 't1' }]));
    const actsById = vi.fn(() => Promise.resolve([{ id: 'v1', character: 'c1' }, { id: 'v2', character: 'anon' }, { id: 'v3', character: null }]));
    const characters = vi.fn(() => Promise.resolve([{ id: 'c1' }, { id: 'anon', office: 'anonymous' }]));
    const reads = { logPage, conductLog, actsById, thread: () => Promise.resolve(null), estimate: () => Promise.resolve({ lines: [] }) };
    const doc = await loadLog({ api: apiOf({ ...reads, characters }), signedIn: signed(true) }, chunk);
    expect(characters).toHaveBeenCalledWith(['c1', 'anon']);
    expect(doc).toMatchObject({ conduct: { authors: ['c1'] } });
    const failed = await loadLog({ api: apiOf({ ...reads, characters: () => Promise.reject(new Error('down')) }), signedIn: signed(true) }, chunk);
    expect(failed).toMatchObject({ conduct: { authors: [] } });
  });

  test('the log reads the Acts that cut its page\'s plays, past those the page holds, and a failed read fails the page', async () => {
    /* c0 is a reversed cutter the page names (its ended row): the play it cut is asked too, as another cutter may still hold it. */
    const logPage = () => Promise.resolve({ acts: [{ id: 'k1' }, { id: 'c0', kind: 'card', payload: { cut: { play: 'g9', card: 'kick' } } }], log: { cards: [{ act: 'k1' }, { act: 'k1' }, { act: 'k2' }, { act: null }] } });
    const estimate = () => Promise.resolve({ lines: [] });
    const actsCutting = vi.fn(() => Promise.resolve([{ id: 'c0' }, { id: 'c1' }]));
    const doc = await loadLog({ api: apiOf({ logPage, estimate, actsCutting }), signedIn: signed(true) }, chunk);
    expect(actsCutting).toHaveBeenCalledWith(['k1', 'k2', 'g9']);
    expect((doc as { page: { acts: readonly { id: string }[] } }).page.acts.map((a) => a.id)).toEqual(['k1', 'c0', 'c1']);
    await expect(loadLog({ api: apiOf({ logPage, estimate, actsCutting: () => Promise.reject(new Error('down')) }), signedIn: signed(true) }, chunk)).rejects.toThrow('down');
    const cutting = vi.fn(() => Promise.resolve([]));
    await expect(loadLog({ api: apiOf({ logPage: () => Promise.reject(new Error('lost')), estimate, actsCutting: cutting }), signedIn: signed(true) }, chunk)).rejects.toThrow('lost');
    expect(cutting).not.toHaveBeenCalled();
  });

  test('the second page is read with its own cutting and pound Acts, asking for no play the first asked and no Act the first holds', async () => {
    const since = '2026-10-18T12:00:01.000Z';
    const newest = { endsAt: '2026-10-18T12:00:00.000Z', from: since };
    const first = { newestSettlement: newest, acts: [{ id: 'a1' }], log: { before: '2026-10-19T12:00:00.000Z', cards: [{ act: 'k1' }] } };
    const second = { newestSettlement: newest, acts: [{ id: 'k2' }], log: { before: null, cards: [{ act: 'k1' }, { act: 'k2' }], pound: [{ act: 'a2' }] } };
    const logPage = vi.fn((before: string | null) => Promise.resolve(before === null ? first : second));
    const actsCutting = vi.fn((plays: readonly string[]) => Promise.resolve(plays.map((p) => ({ id: `cut-${p}` }))));
    const actsById = vi.fn((ids: readonly string[]) => Promise.resolve(ids.map((id) => ({ id }))));
    const api = apiOf({ logPage, actsCutting, actsById, estimate: () => Promise.resolve({ lines: [] }) });
    const doc = await loadLog({ api, signedIn: signed(true) }, chunk) as unknown as { settled: { acts: readonly { id: string }[] } };
    expect(logPage.mock.calls).toEqual([[null], [since]]);
    expect(actsCutting.mock.calls).toEqual([[['k1']], [['k2']]]);
    expect(actsById.mock.calls).toEqual([[['a2']]]);
    expect(doc.settled.acts.map((a) => a.id)).toEqual(['k2', 'cut-k2', 'a2']);
  });

  test('a second page that cannot be read fails the load, as the summary would otherwise say something untrue', async () => {
    const since = '2026-10-18T12:00:01.000Z';
    const newest = { endsAt: '2026-10-18T12:00:00.000Z', from: since };
    const logPage = vi.fn((before: string | null) => (before === null ? Promise.resolve({ newestSettlement: newest, acts: [], log: { before: since, cards: [] } }) : Promise.reject(new Error('down'))));
    await expect(loadLog({ api: apiOf({ logPage, estimate: () => Promise.resolve({ lines: [] }) }), signedIn: signed(true) }, chunk)).rejects.toThrow('down');
  });

  test('a failed estimate leaves the log without one, and a slow one is not waited for past its bound', async () => {
    const logPage = () => Promise.resolve({ acts: [], log: { cards: [] } });
    expect(await loadLog({ api: apiOf({ logPage, estimate: () => Promise.reject(new Error('lost')) }), signedIn: signed(true) }, chunk)).toEqual({ page: { acts: [], log: { cards: [] } }, estimate: null });
    vi.useFakeTimers();
    try {
      const slow = deferred<{ lines: [] }>();
      const landed = vi.fn();
      const env = { api: apiOf({ logPage, estimate: () => slow.promise }), signedIn: signed(true) };
      const doc = loadLog(env, chunk).then((d) => { landed(d); return d; });
      await vi.advanceTimersByTimeAsync(ESTIMATE_WAIT_MS - 1);
      expect(landed).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(2);
      const d = await doc;
      expect(d).toMatchObject({ estimate: null });
      expect((d as { estimateLater?: Promise<unknown> }).estimateLater).toBeInstanceOf(Promise);
      slow.resolve({ lines: [] });
      expect(await (d as { estimateLater: Promise<unknown> }).estimateLater).toEqual({ lines: [] });
    } finally {
      vi.useRealTimers();
    }
  });

  test('a chunk and the document of the log are awaited together', async () => {
    const gate = deferred();
    let landed = false;
    void loadLog({ api: apiOf({ logPage: () => Promise.resolve({ acts: [], log: { cards: [] } }), estimate: () => Promise.resolve({ lines: [] }) }), signedIn: signed(true) }, () => gate.promise).then(() => { landed = true; });
    await settled();
    expect(landed).toBe(false);
    gate.resolve();
    await settled();
    expect(landed).toBe(true);
  });
});

describe('the log\'s estimate bound covers its Acts', () => {
  test('an actsById that never answers cannot hold the page: it lands at the bound, the estimate filling in later', async () => {
    vi.useFakeTimers();
    try {
      const logPage = () => Promise.resolve({ acts: [], log: { cards: [] } });
      const estimate = () => Promise.resolve({ lines: [{ act: 'a1' }] });
      const actsById = () => new Promise<never>(() => {});
      const landed = vi.fn();
      const doc = loadLog({ api: apiOf({ logPage, estimate, actsById }), signedIn: signed(true) }, () => Promise.resolve()).then((d) => { landed(d); return d; });
      await vi.advanceTimersByTimeAsync(ESTIMATE_WAIT_MS - 1);
      expect(landed).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(2);
      const d = await doc;
      expect(d).toMatchObject({ estimate: null });
      expect((d as { estimateLater?: unknown }).estimateLater).toBeInstanceOf(Promise);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('the Trading Post key and loader', () => {
  const chunk = () => Promise.resolve();
  const page = (rows: readonly unknown[], next: unknown, open: number) => ({ rows, next, open, openMost: 5 });

  test('the key does not depend on the tab: a change of ?tab= is not a new load', () => {
    expect(tradingKey(q('tab=mine'))).toBe(tradingKey(q('')));
    expect(tradingKey(q('tab=recent&item=x'))).toBe(tradingKey(q('tab=bogus')));
  });

  test('signed out it answers the marker with no request, and the chunk is still loaded', async () => {
    const read = vi.fn();
    const preload = vi.fn(chunk);
    expect(await loadTrading({ api: apiOf({ tradingPage: read, tradesRecent: read }), signedIn: signed(false) }, q(''), preload)).toBe(SIGNED_OUT_DOC);
    expect(read).not.toHaveBeenCalled();
    expect(preload).toHaveBeenCalledTimes(1);
  });

  test('one load reads the open offers, the player\'s own and the recent trades side by side, whatever the tab', async () => {
    const tradingPage = vi.fn((tab: string) => Promise.resolve(page(tab === 'mine' ? ['m'] : ['o'], tab === 'mine' ? 'mn' : 'n', 2)));
    const tradesRecent = vi.fn(() => Promise.resolve({ rows: ['t'], next: 'c' }));
    const env = { api: apiOf({ tradingPage, tradesRecent }), signedIn: signed(true) };
    const whole = { rows: ['o'], next: 'n', mine: { rows: ['m'], next: 'mn', open: 2, openMost: 5 }, traded: ['t'], tradedNext: 'c' };
    expect(await loadTrading(env, q(''), chunk)).toEqual({ tab: 'open', ...whole });
    expect(await loadTrading(env, q('tab=mine'), chunk)).toEqual({ tab: 'mine', ...whole });
    expect(await loadTrading(env, q('tab=recent'), chunk)).toEqual({ tab: 'recent', ...whole });
    expect(tradingPage).toHaveBeenCalledWith('open', null, false, null);
    expect(tradingPage).toHaveBeenCalledWith('mine', null, false, null);
    expect(tradesRecent).toHaveBeenCalledWith(null);
  });

  test('a read that fails is null in the document and the other two stand', async () => {
    const down = () => Promise.reject(new Error('down'));
    const open = vi.fn((tab: string) => (tab === 'mine' ? Promise.resolve(page(['m'], null, 1)) : down()));
    const traded = vi.fn(() => Promise.resolve({ rows: ['t'], next: null }));
    expect(await loadTrading({ api: apiOf({ tradingPage: open, tradesRecent: traded }), signedIn: signed(true) }, q(''), chunk))
      .toEqual({ tab: 'open', rows: null, next: null, mine: { rows: ['m'], next: null, open: 1, openMost: 5 }, traded: ['t'], tradedNext: null });
    const fine = (tab: string) => Promise.resolve(page(tab === 'mine' ? ['m'] : ['o'], null, 1));
    expect(await loadTrading({ api: apiOf({ tradingPage: fine, tradesRecent: down }), signedIn: signed(true) }, q(''), chunk))
      .toMatchObject({ rows: ['o'], mine: { rows: ['m'] }, traded: null, tradedNext: null });
    expect(await loadTrading({ api: apiOf({ tradingPage: (tab: string) => (tab === 'mine' ? down() : fine(tab)), tradesRecent: traded }), signedIn: signed(true) }, q(''), chunk))
      .toMatchObject({ rows: ['o'], mine: null, traded: ['t'] });
  });
});
