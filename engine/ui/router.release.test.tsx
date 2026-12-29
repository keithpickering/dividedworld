/**
 * A screen whose code file a release has taken away (issue #2760): the reader's own move there loads the address as a whole page, once, and
 * nothing else does. The page's own reload is the one thing doubled here, since jsdom has none.
 */
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { resetReadAhead } from './ahead.ts';
import { writeDraft } from './composer/draft.ts';
import { KayfaProvider, type Kayfa } from './context.tsx';
import { ReadFailure } from './data/api.ts';
import { LOAD_LIMIT_MS, RouterProvider, useNavigate, useNavigation, useNavigationGuard, usePrefetch, useRouterAccount, useRouterInternals, useStop, useArrivalRouter, type NavigationGuard, type OnMove } from './router.tsx';
import { Routes, type Route } from './routes.tsx';

const site = vi.hoisted(() => ({ released: true as boolean | Promise<boolean>, asked: 0, reloads: [] as { at: string; state: unknown }[], opened: [] as { to: string; replace: boolean; from: string }[] }));
vi.mock('./release.ts', async (original) => ({
  ...(await original<typeof import('./release.ts')>()),
  releasedSince: async () => { site.asked += 1; return site.released; },
  openPage: (w: Window, to: string, replace: boolean) => { site.opened.push({ to, replace, from: w.location.pathname }); },
  reloadPage: (w: Window) => { site.reloads.push({ at: w.location.pathname + w.location.search + w.location.hash, state: w.history.state }); },
}));

const MISSING = new TypeError('Failed to fetch dynamically imported module: https://x.test/assets/Jobs-old.js');
const kayfa = { ui: { copy: { siteName: 'Test Board' } } } as unknown as Kayfa;
let nav: ReturnType<typeof useNavigate>;
let prefetch: ReturnType<typeof usePrefetch>;
let internals: ReturnType<typeof useRouterInternals>;
let navigation: ReturnType<typeof useNavigation>;
let stop: ReturnType<typeof useStop>;
let account: string | null = null;
let arrivals: ReturnType<typeof useArrivalRouter>;
function Probe() {
  arrivals = useArrivalRouter();
  nav = useNavigate(); prefetch = usePrefetch(); internals = useRouterInternals(); navigation = useNavigation(); stop = useStop();
  useRouterAccount(account);
  return null;
}
let load: ReturnType<typeof vi.fn<() => Promise<unknown>>>;
let guard: NavigationGuard | null = null;
function Guard() { useNavigationGuard(askGuard); return null; }
const askGuard: NavigationGuard = (p) => guard?.(p) ?? false;
const moved = vi.fn<OnMove>();
const tree = (onMove?: OnMove) => {
  const routes: Route[] = [{ path: '/', render: () => <p>index</p> }, { path: '/jobs', load, render: () => <p>jobs</p> }, { path: '/plain', render: () => <p>plain</p> }];
  return <KayfaProvider value={kayfa}><RouterProvider onMove={onMove}><Probe /><Guard /><Routes routes={routes} /></RouterProvider></KayfaProvider>;
};
const mount = (path = '/') => { window.history.replaceState(null, '', path); return render(tree(moved)); };
const at = () => window.location.pathname + window.location.search + window.location.hash;
const go = (to: string, options?: Parameters<typeof nav>[1]) => act(async () => { nav(to, options); });
/* The error screen, as a reader sees it. */
const failed = () => screen.queryByRole('button', { name: /try again|refresh/i }) !== null || screen.queryByText(/cannot be displayed/i) !== null;

beforeEach(() => { site.released = true; site.asked = 0; site.reloads = []; site.opened = []; guard = null; account = null; moved.mockClear(); load = vi.fn(async () => { throw MISSING; }); resetReadAhead(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

describe('the reader\'s own move to a screen whose code file is gone', () => {
  test('loads the address pressed as a whole page, once, on an entry of its own that keeps what the move carried', async () => {
    mount();
    const before = window.history.length;
    await go('/jobs?x=1#here', { state: { as: 'mask' } });
    expect(site.reloads).toHaveLength(1);
    expect(site.reloads[0]).toMatchObject({ at: '/jobs?x=1#here', state: { state: { as: 'mask' } } });
    expect(window.history.length).toBe(before + 1);
    expect(screen.getByText('index')).toBeTruthy();
    expect(failed()).toBe(false);
  });
  test('tells the move before the page goes, so the glass\'s Back knows the board it came from', async () => {
    mount();
    moved.mockClear();
    await go('/jobs');
    expect(moved.mock.calls.map(([from, to]) => [from?.path, to.path])).toEqual([['/', '/jobs']]);
  });
  test('a router that tells nobody of its moves does the same', async () => {
    window.history.replaceState(null, '', '/');
    render(tree());
    await go('/jobs');
    expect(site.reloads.map((r) => r.at)).toEqual(['/jobs']);
  });
  test('the control pressed goes on waiting until the page goes', async () => {
    mount();
    await go('/jobs', { source: 'jobs-link' });
    expect(site.reloads).toHaveLength(1);
    expect(navigation.pending).toMatchObject({ to: '/jobs', source: 'jobs-link' });
  });
  test('a move that replaces adds no entry', async () => {
    mount();
    const before = window.history.length;
    await go('/jobs', { replace: true });
    expect(site.reloads.map((r) => r.at)).toEqual(['/jobs']);
    expect(window.history.length).toBe(before);
  });
  test('Back or Forward to it reloads the entry the browser is at, and adds none', async () => {
    mount('/jobs');
    await waitFor(() => expect(failed()).toBe(true));
    await go('/plain');
    const before = window.history.length;
    act(() => window.history.back());
    await waitFor(() => expect(site.reloads).toHaveLength(1));
    expect(site.reloads[0]!.at).toBe('/jobs');
    expect(window.history.length).toBe(before);
  });
  test('a press that joined a read ahead still out does too', async () => {
    let fail!: (e: unknown) => void;
    load.mockImplementation(() => new Promise((_, reject) => { fail = reject; }));
    mount();
    act(() => { prefetch('/jobs', { now: true }); });
    await go('/jobs');
    await act(async () => { fail(MISSING); });
    expect(load).toHaveBeenCalledTimes(1);
    expect(site.reloads).toHaveLength(1);
  });
  test('Try again on the error screen does, once there is a release to load', async () => {
    site.released = false;
    mount();
    await go('/jobs');
    expect(failed()).toBe(true);
    site.released = true;
    await act(async () => { internals.retry(); });
    expect(site.reloads.map((r) => r.at)).toEqual(['/jobs']);
  });
});

describe('what never reloads the page', () => {
  const none = () => { expect(site.reloads).toEqual([]); };
  test('the address a page opens on: a fresh page that fails too shows the error screen, so it cannot loop', async () => {
    mount('/jobs');
    await waitFor(() => expect(failed()).toBe(true));
    none();
  });
  test('a read ahead', async () => {
    mount();
    await act(async () => { prefetch('/jobs', { now: true }); });
    await act(async () => { prefetch('/jobs'); });
    expect(load).toHaveBeenCalled();
    none();
    expect(site.asked).toBe(0);
    expect(screen.getByText('index')).toBeTruthy();
  });
  test('a re-read of the page shown', async () => {
    load.mockResolvedValueOnce(1);
    mount();
    await go('/jobs');
    expect(screen.getByText('jobs')).toBeTruthy();
    await act(async () => { internals.retry(); });
    expect(failed()).toBe(true);
    none();
  });
  test('a missing file with no release behind it', async () => {
    site.released = false;
    mount();
    await go('/jobs');
    expect(site.asked).toBe(1);
    expect(failed()).toBe(true);
    none();
  });
  test.each([
    ['a script that throws', new TypeError('x is not a function')],
    ['offline', new ReadFailure('offline')],
    ['a server that failed', new ReadFailure('server')],
  ])('%s keeps its screen, and the site is not asked', async (_, error) => {
    load.mockRejectedValue(error);
    mount();
    await go('/jobs');
    expect(failed()).toBe(true);
    expect(site.asked).toBe(0);
    none();
  });
  test('a move stopped while the site is asked', async () => {
    let say!: (v: boolean) => void;
    site.released = new Promise((r) => { say = r; });
    mount();
    await go('/jobs');
    act(() => stop());
    await act(async () => { say(true); });
    none();
    expect(at()).toBe('/');
    expect(navigation.pending).toBeNull();
  });
  test('a site that never says ends at the load\'s own limit, on the error screen', async () => {
    vi.useFakeTimers();
    site.released = new Promise(() => undefined);
    mount();
    await go('/jobs');
    await act(async () => { await vi.advanceTimersByTimeAsync(LOAD_LIMIT_MS); });
    expect(failed()).toBe(true);
    none();
  });
});

describe('what the reader has written', () => {
  test('work begun while the load was out is asked about first; Leave makes the move again', async () => {
    let fail!: (e: unknown) => void;
    load.mockImplementationOnce(() => new Promise((_, reject) => { fail = reject; }));
    mount();
    await go('/jobs');
    let leave!: () => void;
    const asked = vi.fn((p: () => void) => { leave = p; return true; });
    guard = asked;
    await act(async () => { fail(MISSING); });
    expect(asked).toHaveBeenCalledTimes(1);
    expect(site.reloads).toEqual([]);
    expect(at()).toBe('/');
    expect(screen.getByText('index')).toBeTruthy();
    expect(navigation.pending).toBeNull();
    guard = null;
    await act(async () => { leave(); });
    expect(site.reloads.map((r) => r.at)).toEqual(['/jobs']);
  });
  test('the same on a Back: Leave opens it on the entry Back named, so the history is as it was', async () => {
    mount('/jobs');
    await waitFor(() => expect(failed()).toBe(true));
    await go('/plain');
    await go('/plain?x=2');
    const length = window.history.length;
    let fail!: (e: unknown) => void;
    load.mockImplementationOnce(() => new Promise((_, reject) => { fail = reject; }));
    act(() => window.history.go(-2));
    await waitFor(() => expect(fail).toBeTypeOf('function'));
    let leave!: () => void;
    guard = (p) => { leave = p; return true; };
    await act(async () => { fail(MISSING); });
    expect(at()).toBe('/plain?x=2');
    guard = null;
    await act(async () => { leave(); });
    expect(site.reloads.map((r) => r.at)).toEqual(['/jobs']);
    expect(window.history.length).toBe(length);
    act(() => window.history.forward());
    await waitFor(() => expect(at()).toBe('/plain'));
  });
  describe('work only the browser\'s own question stands for (a drawing on a wall)', () => {
    const warn = (e: Event) => { e.preventDefault(); };
    beforeEach(() => { window.addEventListener('beforeunload', warn); });
    afterEach(() => { window.removeEventListener('beforeunload', warn); });
    test('the browser asks before anything has moved, so Stay is the page as it was', async () => {
      mount();
      const before = window.history.length;
      await go('/jobs?x=1');
      expect(site.opened).toEqual([{ to: '/jobs?x=1', replace: false, from: '/' }]);
      expect(site.reloads).toEqual([]);
      expect(window.history.length).toBe(before);
      expect(screen.getByText('index')).toBeTruthy();
      expect(navigation.pending).toBeNull();
    });
    test('a move that replaces asks to replace', async () => {
      mount();
      await go('/jobs', { replace: true });
      expect(site.opened).toEqual([{ to: '/jobs', replace: true, from: '/' }]);
    });
  });
  test('a move that follows a change of account is not asked about', async () => {
    let fail!: (e: unknown) => void;
    load.mockImplementationOnce(() => new Promise((_, reject) => { fail = reject; }));
    mount();
    await go('/jobs', { afterAccountChange: true });
    const asked = vi.fn(() => true);
    guard = asked;
    await act(async () => { fail(MISSING); });
    expect(asked).not.toHaveBeenCalled();
    expect(site.reloads).toHaveLength(1);
  });
  test('words the device would not keep are only on this page, so it is not reloaded over them; once they are gone it is', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
    writeDraft('kb-draft:a:t', { text: 'my reply', as: null });
    mount();
    await go('/jobs');
    expect(site.reloads).toEqual([]);
    expect(failed()).toBe(true);
    writeDraft('kb-draft:a:t', { text: '', as: null });
    await act(async () => { internals.retry(); });
    expect(site.reloads).toHaveLength(1);
  });
  test('with no storage and nothing held, the page is reloaded all the same', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('no', 'SecurityError'); });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new DOMException('no', 'SecurityError'); });
    mount();
    await go('/jobs');
    expect(site.reloads).toHaveLength(1);
  });
});

describe('a page prepared behind a screen whose code file is gone (a sign-in\'s arrival)', () => {
  test('landAs loads the whole page at the address, in the entry shown', async () => {
    mount();
    const before = window.history.length;
    const p = await act(() => arrivals.prepare('/jobs', new AbortController().signal));
    expect(p.released).toBe(true);
    expect(site.reloads).toHaveLength(0);
    act(() => { arrivals.landAs('a', p); });
    expect(site.reloads.map((r) => r.at)).toEqual(['/jobs']);
    expect(window.history.length).toBe(before);
    expect(screen.getByText('index')).toBeTruthy();
  });
});
