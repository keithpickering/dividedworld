/**
 * Acceptance (the board click plan, Task 1): the router tells a listener of each move the board itself starts. Every row
 * of the spec's table of when a listener is told (once, synchronously where it says "inside the call", with its
 * `from`, `to`, `by`, `replace` and `afterAccountChange`), the guard rows, the mark a `back()` or `forward()` leaves for
 * the popstate that answers it (and its OWN_POP_MS), `reload()` beside `retry()`, and what is never told.
 *
 * A case about something that is never told ends with a sentinel move that must be the only one told, so it cannot pass
 * by a listener that hears nothing at all.
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, useState, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  Link, OWN_POP_MS, RouterProvider, useBoardMoves, useLocation, useMoveStart, useNavigate, useNavigationGuard, usePrefetch, useRouterAccount, useRouterInternals, useStop,
  type MoveStart, type NavigationGuard, type OnStart, type RouteLike,
} from './router.tsx';

/* ---------- the world: routes with a loader the test answers by hand ---------- */

interface Call { readonly args: Parameters<NonNullable<RouteLike['load']>>[0]; readonly resolve: (doc: unknown) => void; readonly reject: (e: unknown) => void }
let calls: Call[] = [];
const load: NonNullable<RouteLike['load']> = (args) => new Promise((resolve, reject) => { calls.push({ args, resolve, reject }); });
const ROUTES: readonly RouteLike[] = [
  { path: '/' },
  { path: '/plain/:x' },
  { path: '/t/:id', load },
  { path: '/b/:board', load },
];
const settle = async () => { await act(async () => { for (const c of calls.splice(0)) c.resolve({ doc: 1 }); }); };

let told: MoveStart[] = [];
/* Where a told move started. `tools/check-web-reads.mjs` allows an uncalled `.from` only off a plain name, so the cases read it through this. */
const fromOf = (s: MoveStart) => s.from;
const spy: OnStart = (s) => { told.push(s); };
const addressesTold = () => told.map((t) => t.to);

/* What the tree under test lets a case reach. */
let nav: ReturnType<typeof useNavigate>;
let internals: ReturnType<typeof useRouterInternals>;
let moves: ReturnType<typeof useBoardMoves>;
let prefetch: ReturnType<typeof usePrefetch>;
let stop: ReturnType<typeof useStop>;
let shown: ReturnType<typeof useLocation>;
let movesSeen: ReturnType<typeof useBoardMoves>[] = [];

function Capture() {
  nav = useNavigate();
  internals = useRouterInternals();
  moves = useBoardMoves();
  prefetch = usePrefetch();
  stop = useStop();
  shown = useLocation();
  movesSeen.push(moves);
  const { attach } = internals;
  useEffect(() => { attach(ROUTES); }, [attach]);
  return null;
}
function Probe({ listener }: { readonly listener: OnStart }) { useMoveStart(listener); return null; }
function Acct({ id }: { readonly id: string | null }) { useRouterAccount(id); return null; }

let guardImpl: NavigationGuard = () => false;
const guardFn: NavigationGuard = (proceed) => guardImpl(proceed);
function Guard() { useNavigationGuard(guardFn); return null; }

interface TreeProps { readonly listeners: readonly OnStart[]; readonly guard?: boolean; readonly account?: string | null; readonly children?: ReactNode }
function Tree({ listeners, guard, account, children }: TreeProps) {
  return (
    <RouterProvider>
      {listeners.map((l, i) => <Probe key={i} listener={l} />)}
      <Capture />
      {guard ? <Guard /> : null}
      {account !== undefined ? <Acct id={account} /> : null}
      {children}
    </RouterProvider>
  );
}
/** Mounts the router at an address; a route that loads has its first load answered. */
async function mount(path: string, props: Partial<TreeProps> = {}) {
  window.history.replaceState(null, '', path);
  const base: TreeProps = { listeners: [spy], ...props };
  const view = render(<Tree {...base} />);
  await settle();
  return { ...view, set: (next: Partial<TreeProps>) => view.rerender(<Tree {...base} {...next} />) };
}
/** The one move that every "never told" case ends with: it must be the only thing told. */
const sentinel = async () => { act(() => nav('/plain/sentinel')); await settle(); };
const onlySentinel = () => expect(addressesTold()).toEqual(['/plain/sentinel']);
const popTo = (address: string) => act(() => { window.history.replaceState(null, '', address); window.dispatchEvent(new PopStateEvent('popstate')); });
const address = () => window.location.pathname + window.location.search + window.location.hash;

beforeEach(() => {
  calls = []; told = []; movesSeen = []; guardImpl = () => false;
  window.history.replaceState(null, '', '/');
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); });

/* ---------- navigate ---------- */

describe('a navigate is told', () => {
  test('to a route with a loader: once, inside the call and before the load answers, with from, to, by, replace and afterAccountChange', async () => {
    await mount('/plain/a?x=1#h');
    let inside = -1;
    act(() => { nav('/t/4?page=2#post-31'); inside = told.length; });
    expect(inside).toBe(1);
    expect(calls).toHaveLength(1);
    expect(told).toHaveLength(1);
    const s = told[0]!;
    expect(s.by).toBe('navigate');
    expect(s.to).toBe('/t/4?page=2#post-31');
    expect(s.replace).toBe(false);
    expect(s.afterAccountChange).toBe(false);
    expect(s.from.path).toBe('/plain/a');
    expect(s.from.query.get('x')).toBe('1');
    expect(s.from.hash).toBe('h');
    await settle();
    expect(told).toHaveLength(1);
  });
  test('to a route with no loader: once, inside the call', async () => {
    await mount('/t/4');
    let inside = -1;
    act(() => { nav('/plain/b'); inside = told.length; });
    expect(inside).toBe(1);
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({ by: 'navigate', to: '/plain/b', replace: false, afterAccountChange: false });
    expect(fromOf(told[0]!).path).toBe('/t/4');
  });
  test('within the shown document\'s key (another fragment of the page shown): once, inside the call', async () => {
    await mount('/t/4');
    let inside = -1;
    act(() => { nav('/t/4#post-3'); inside = told.length; });
    expect(inside).toBe(1);
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({ by: 'navigate', to: '/t/4#post-3', replace: false, afterAccountChange: false });
    expect(fromOf(told[0]!).path).toBe('/t/4');
    expect(fromOf(told[0]!).hash).toBe('');
  });
  test('to the very address shown: told, though the address does not change', async () => {
    await mount('/plain/a?x=1');
    const before = window.history.length;
    let inside = -1;
    act(() => { nav('/plain/a?x=1'); inside = told.length; });
    expect(inside).toBe(1);
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({ by: 'navigate', to: '/plain/a?x=1', replace: false, afterAccountChange: false });
    expect(window.history.length).toBe(before);
  });
  test('with replace: the same with replace true', async () => {
    await mount('/plain/a');
    let inside = -1;
    act(() => { nav('/plain/b', { replace: true }); inside = told.length; });
    expect(inside).toBe(1);
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({ by: 'navigate', to: '/plain/b', replace: true, afterAccountChange: false });
  });
  test('with afterAccountChange: the same with afterAccountChange true', async () => {
    await mount('/plain/a');
    let inside = -1;
    act(() => { nav('/plain/b', { afterAccountChange: true }); inside = told.length; });
    expect(inside).toBe(1);
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({ by: 'navigate', to: '/plain/b', replace: false, afterAccountChange: true });
  });
  test('to another origin, where the router goes to the index: once, with to "/"', async () => {
    await mount('/plain/a');
    act(() => nav('https://evil.example/x?y=1#z'));
    expect(address()).toBe('/');
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({ by: 'navigate', to: '/', replace: false, afterAccountChange: false });
    expect(fromOf(told[0]!).path).toBe('/plain/a');
  });
  test('with an address resolved against the window\'s address: its path, query and fragment as the address bar will hold them', async () => {
    await mount('/plain/a?x=1');
    act(() => nav('?y=2'));
    act(() => nav('#frag'));
    act(() => nav('../b/general?z=3#top'));
    expect(addressesTold()).toEqual(['/plain/a?y=2', '/plain/a?y=2#frag', '/b/general?z=3#top']);
    expect(told.map((t) => t.from.path)).toEqual(['/plain/a', '/plain/a', '/plain/a']);
  });
  test('every listener is told once each, and a listener given later replaces the one given before', async () => {
    const one: MoveStart[] = [];
    const two: MoveStart[] = [];
    const view = await mount('/plain/a', { listeners: [(s) => one.push(s), (s) => two.push(s)] });
    act(() => nav('/plain/b'));
    expect(one).toHaveLength(1);
    expect(two).toHaveLength(1);
    const newer: MoveStart[] = [];
    view.set({ listeners: [(s) => newer.push(s), (s) => two.push(s)] });
    act(() => nav('/plain/c'));
    expect(one).toHaveLength(1);
    expect(newer).toHaveLength(1);
    expect(two).toHaveLength(2);
  });
});

/* ---------- Link ---------- */

describe('a Link is told', () => {
  test('on a press the router takes: as navigate(to), with the link\'s replace', async () => {
    await mount('/plain/a', { children: <><Link to="/plain/x?q=1#f">go</Link><Link to="/plain/y" replace>swap</Link></> });
    await userEvent.click(screen.getByRole('link', { name: 'go' }));
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({ by: 'navigate', to: '/plain/x?q=1#f', replace: false, afterAccountChange: false });
    await userEvent.click(screen.getByRole('link', { name: 'swap' }));
    expect(told).toHaveLength(2);
    expect(told[1]).toMatchObject({ by: 'navigate', to: '/plain/y', replace: true, afterAccountChange: false });
  });
  test('never on a press the router leaves to the browser (a modifier key, a target, another origin)', async () => {
    await mount('/plain/a', { children: <><Link to="/plain/x">mod</Link><Link to="/plain/y" target="_blank">tab</Link><Link to="https://evil.example/z">away</Link></> });
    fireEvent.click(screen.getByRole('link', { name: 'mod' }), { ctrlKey: true });
    fireEvent.click(screen.getByRole('link', { name: 'mod' }), { metaKey: true });
    fireEvent.click(screen.getByRole('link', { name: 'mod' }), { shiftKey: true });
    fireEvent.click(screen.getByRole('link', { name: 'mod' }), { altKey: true });
    fireEvent.click(screen.getByRole('link', { name: 'tab' }));
    fireEvent.click(screen.getByRole('link', { name: 'away' }));
    expect(told).toEqual([]);
    await sentinel();
    onlySentinel();
  });
});

/* ---------- a guard ---------- */

describe('a navigate under a guard', () => {
  test('that returns false: told once, inside the call, and the move goes ahead', async () => {
    await mount('/plain/a', { guard: true });
    guardImpl = () => false;
    let inside = -1;
    act(() => { nav('/plain/b'); inside = told.length; });
    expect(inside).toBe(1);
    expect(address()).toBe('/plain/b');
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({ by: 'navigate', to: '/plain/b', replace: false, afterAccountChange: false });
  });
  test('that takes the move over: not told inside the call, told once when proceed is called', async () => {
    await mount('/plain/a', { guard: true });
    let proceed: () => void = () => undefined;
    guardImpl = (p) => { proceed = p; return true; };
    let inside = -1;
    act(() => { nav('/plain/b?x=1', { replace: true }); inside = told.length; });
    expect(inside).toBe(0);
    expect(told).toEqual([]);
    expect(address()).toBe('/plain/a');
    act(() => proceed());
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({ by: 'navigate', to: '/plain/b?x=1', replace: true, afterAccountChange: false });
    expect(fromOf(told[0]!).path).toBe('/plain/a');
    expect(address()).toBe('/plain/b?x=1');
  });
  test('that takes the move over and never has proceed called: never told', async () => {
    await mount('/plain/a', { guard: true });
    guardImpl = () => true;
    act(() => nav('/plain/b'));
    act(() => nav('/t/9'));
    expect(told).toEqual([]);
    expect(address()).toBe('/plain/a');
    guardImpl = () => false;
    await sentinel();
    onlySentinel();
  });
});

/* ---------- back and forward ---------- */

describe.each([['back', 'back'], ['forward', 'forward']] as const)('useBoardMoves().%s()', (kind, method) => {
  const call = () => (kind === 'back' ? moves.back() : moves.forward());

  test(`calls history.${method}(), and is told once when the popstate that answers it arrives: from the location shown before it, to the address the history moved to`, async () => {
    const hist = vi.spyOn(window.history, method).mockImplementation(() => undefined);
    await mount('/plain/b');
    act(() => nav('/plain/c'));
    told = [];
    act(() => call());
    expect(hist).toHaveBeenCalledTimes(1);
    expect(told).toEqual([]);
    popTo('/plain/b?x=1#h');
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({ by: kind, to: '/plain/b?x=1#h', replace: false, afterAccountChange: false });
    expect(fromOf(told[0]!).path).toBe('/plain/c');
    expect(shown.path).toBe('/plain/b');
  });
  test('is told once and the popstate after it is the browser\'s own: not told', async () => {
    vi.spyOn(window.history, method).mockImplementation(() => undefined);
    await mount('/plain/b');
    act(() => call());
    popTo('/plain/a');
    popTo('/plain/c');
    expect(addressesTold()).toEqual(['/plain/a']);
    await sentinel();
    expect(addressesTold()).toEqual(['/plain/a', '/plain/sentinel']);
  });
  test('under a guard that returns false: told once when the popstate arrives', async () => {
    vi.spyOn(window.history, method).mockImplementation(() => undefined);
    await mount('/plain/b', { guard: true });
    guardImpl = () => false;
    act(() => call());
    popTo('/plain/a');
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({ by: kind, to: '/plain/a', replace: false, afterAccountChange: false });
  });
  test('while a guard takes the popstate over: not told when it arrives, told once with the same by when proceed is called', async () => {
    vi.spyOn(window.history, method).mockImplementation(() => undefined);
    await mount('/plain/b', { guard: true });
    let proceed: () => void = () => undefined;
    guardImpl = (p) => { proceed = p; return true; };
    act(() => call());
    popTo('/plain/a?x=1');
    expect(told).toEqual([]);
    act(() => proceed());
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({ by: kind, to: '/plain/a?x=1', replace: false, afterAccountChange: false });
    expect(fromOf(told[0]!).path).toBe('/plain/b');
  });
  test('while a guard takes the popstate over and proceed is never called: never told, and the next popstate the browser itself makes is not told', async () => {
    vi.spyOn(window.history, method).mockImplementation(() => undefined);
    await mount('/plain/b', { guard: true });
    guardImpl = () => true;
    act(() => call());
    popTo('/plain/a');
    expect(told).toEqual([]);
    guardImpl = () => false;
    popTo('/plain/c');
    expect(told).toEqual([]);
    await sentinel();
    onlySentinel();
  });
  test('that no popstate answers within OWN_POP_MS: never told, and a popstate after that is the browser\'s own', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const hist = vi.spyOn(window.history, method).mockImplementation(() => undefined);
    await mount('/plain/b');
    act(() => call());
    expect(hist).toHaveBeenCalledTimes(1);
    act(() => { vi.advanceTimersByTime(OWN_POP_MS + 1); });
    expect(told).toEqual([]);
    popTo('/plain/a');
    expect(told).toEqual([]);
    await sentinel();
    onlySentinel();
  });
  test('answered just inside OWN_POP_MS: still told', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    vi.spyOn(window.history, method).mockImplementation(() => undefined);
    await mount('/plain/b');
    act(() => call());
    act(() => { vi.advanceTimersByTime(OWN_POP_MS - 1); });
    popTo('/plain/a');
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({ by: kind, to: '/plain/a' });
  });
});

describe('the browser\'s own popstate', () => {
  test('a popstate nobody asked the router for is never told', async () => {
    await mount('/plain/a');
    act(() => nav('/plain/b'));
    told = [];
    popTo('/plain/a');
    popTo('/plain/c');
    expect(told).toEqual([]);
    await sentinel();
    onlySentinel();
  });
  test('history.back() called by anything else is never told', async () => {
    await mount('/plain/a');
    act(() => nav('/plain/b'));
    told = [];
    act(() => window.history.back());
    await waitFor(() => expect(shown.path).toBe('/plain/a'));
    expect(told).toEqual([]);
    await sentinel();
    onlySentinel();
  });
});

describe('over the real history', () => {
  test('back() and forward() are each told once when the browser\'s own popstate answers them', async () => {
    await mount('/plain/a');
    act(() => nav('/plain/b'));
    told = [];
    act(() => moves.back());
    await waitFor(() => expect(told).toHaveLength(1));
    expect(told[0]).toMatchObject({ by: 'back', to: '/plain/a', replace: false, afterAccountChange: false });
    expect(fromOf(told[0]!).path).toBe('/plain/b');
    act(() => moves.forward());
    await waitFor(() => expect(told).toHaveLength(2));
    expect(told[1]).toMatchObject({ by: 'forward', to: '/plain/b', replace: false, afterAccountChange: false });
    expect(fromOf(told[1]!).path).toBe('/plain/a');
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(told).toHaveLength(2);
  });
  test('a back() a guard takes over, then proceed: told once, by back, when the move goes ahead', async () => {
    await mount('/plain/a', { guard: true });
    act(() => nav('/plain/b'));
    act(() => nav('/plain/c'));
    told = [];
    let proceed: () => void = () => undefined;
    let asked = 0;
    guardImpl = (p) => { asked++; proceed = p; return true; };
    act(() => moves.back());
    await waitFor(() => expect(asked).toBe(1));
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(told).toEqual([]);
    expect(address()).toBe('/plain/c');
    guardImpl = () => false;
    act(() => proceed());
    await waitFor(() => expect(told).toHaveLength(1));
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({ by: 'back', to: '/plain/b', replace: false, afterAccountChange: false });
    expect(fromOf(told[0]!).path).toBe('/plain/c');
  });
});

/* ---------- reload and retry ---------- */

describe('reload() and retry()', () => {
  test('reload() on a page that loads: told once, inside the call, then reads the page again in place as retry() does', async () => {
    await mount('/t/4?page=2#h');
    const length = window.history.length;
    let inside = -1;
    act(() => { moves.reload(); inside = told.length; });
    expect(inside).toBe(1);
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({ by: 'reload', to: '/t/4?page=2#h', replace: true, afterAccountChange: false });
    expect(fromOf(told[0]!).path).toBe('/t/4');
    expect(fromOf(told[0]!).query.get('page')).toBe('2');
    expect(fromOf(told[0]!).hash).toBe('h');
    expect(calls).toHaveLength(1);
    expect(calls[0]!.args.query.get('page')).toBe('2');
    await settle();
    expect(told).toHaveLength(1);
    expect(window.history.length).toBe(length);
    expect(address()).toBe('/t/4?page=2#h');
  });
  test('reload() on a page with no loader: told once (as a reload, not also as a navigate), and the address is replaced as retry() does', async () => {
    await mount('/plain/a?x=1#h');
    const length = window.history.length;
    let inside = -1;
    act(() => { moves.reload(); inside = told.length; });
    expect(inside).toBe(1);
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({ by: 'reload', to: '/plain/a?x=1#h', replace: true, afterAccountChange: false });
    expect(window.history.length).toBe(length);
    expect(address()).toBe('/plain/a?x=1#h');
    expect(shown.path).toBe('/plain/a');
  });
  test('retry() is never told, on a page that loads or on one that does not', async () => {
    await mount('/t/4');
    act(() => internals.retry());
    expect(calls).toHaveLength(1);
    await settle();
    act(() => nav('/plain/a'));
    act(() => internals.retry());
    expect(address()).toBe('/plain/a');
    expect(addressesTold()).toEqual(['/plain/a']);
    told = [];
    await sentinel();
    onlySentinel();
  });
  test('retry() of a page that failed to load, a move the router makes by navigate, is never told', async () => {
    await mount('/plain/a');
    act(() => nav('/t/4'));
    await act(async () => { calls.splice(0)[0]!.reject(new Error('down')); });
    told = [];
    act(() => internals.retry());
    expect(told).toEqual([]);
    expect(calls).toHaveLength(1);
    await settle();
    await sentinel();
    onlySentinel();
  });
});

/* ---------- what is never told ---------- */

describe('never told', () => {
  test('the document\'s first load, and a load landing', async () => {
    window.history.replaceState(null, '', '/t/4');
    render(<Tree listeners={[spy]} />);
    expect(calls).toHaveLength(1);
    await settle();
    expect(told).toEqual([]);
    act(() => nav('/b/general'));
    expect(told).toHaveLength(1);
    await settle();
    expect(told).toHaveLength(1);
    told = [];
    await sentinel();
    onlySentinel();
  });
  test('a load failing (the move itself is told once, at its start, and not again)', async () => {
    await mount('/plain/a');
    act(() => nav('/t/4'));
    await act(async () => { calls.splice(0)[0]!.reject(new Error('down')); });
    expect(addressesTold()).toEqual(['/t/4']);
    told = [];
    await sentinel();
    onlySentinel();
  });
  test('stop() (the move it stops is told once, at its start)', async () => {
    await mount('/plain/a');
    act(() => nav('/t/4'));
    expect(told).toHaveLength(1);
    act(() => stop());
    expect(told).toHaveLength(1);
    told = [];
    await sentinel();
    onlySentinel();
  });
  test('a prefetch, and attach', async () => {
    await mount('/plain/a');
    act(() => { prefetch('/t/9', { now: true }); });
    act(() => internals.attach(ROUTES));
    expect(told).toEqual([]);
    await sentinel();
    onlySentinel();
  });
  test('an account change, the first heard of or a different one', async () => {
    const view = await mount('/t/4', { account: 'a' });
    view.set({ account: 'b' });
    await settle();
    view.set({ account: null });
    await settle();
    expect(told).toEqual([]);
    await sentinel();
    onlySentinel();
  });
});

/* ---------- the listeners ---------- */

describe('the listeners', () => {
  test('a listener that mounts after a move started is not told of it', async () => {
    const late: MoveStart[] = [];
    const view = await mount('/plain/a');
    act(() => nav('/t/4'));
    expect(told).toHaveLength(1);
    view.set({ listeners: [spy, (s) => late.push(s)] });
    await settle();
    expect(told).toHaveLength(1);
    expect(late).toEqual([]);
    act(() => nav('/plain/b'));
    expect(late).toHaveLength(1);
  });
  test('a listener that has unmounted is not told', async () => {
    const gone: MoveStart[] = [];
    const view = await mount('/plain/a', { listeners: [spy, (s) => gone.push(s)] });
    act(() => nav('/plain/b'));
    expect(gone).toHaveLength(1);
    view.set({ listeners: [spy] });
    act(() => nav('/plain/c'));
    expect(told).toHaveLength(2);
    expect(gone).toHaveLength(1);
  });
  test('a listener that unmounts before a guarded move proceeds is not told when it does', async () => {
    const gone: MoveStart[] = [];
    const view = await mount('/plain/a', { guard: true, listeners: [spy, (s) => gone.push(s)] });
    let proceed: () => void = () => undefined;
    guardImpl = (p) => { proceed = p; return true; };
    act(() => nav('/plain/b'));
    view.set({ listeners: [spy] });
    act(() => proceed());
    expect(told).toHaveLength(1);
    expect(gone).toEqual([]);
  });
  test('useBoardMoves() gives the same three functions on every render', async () => {
    await mount('/plain/a');
    act(() => nav('/plain/b'));
    act(() => nav('/t/4'));
    await settle();
    expect(movesSeen.length).toBeGreaterThan(2);
    for (const m of movesSeen) {
      expect(m.back).toBe(movesSeen[0]!.back);
      expect(m.forward).toBe(movesSeen[0]!.forward);
      expect(m.reload).toBe(movesSeen[0]!.reload);
    }
    expect(new Set([movesSeen[0]!.back, movesSeen[0]!.forward, movesSeen[0]!.reload]).size).toBe(3);
  });
});

/* ---------- what main already does ---------- */

describe('with no listener', () => {
  test('[holds] a navigate, a Link press and retry behave as on main', async () => {
    await mount('/plain/a', { listeners: [], children: <Link to="/plain/l">link</Link> });
    act(() => nav('/t/4?page=2'));
    expect(calls).toHaveLength(1);
    expect(address()).toBe('/plain/a');
    await settle();
    expect(address()).toBe('/t/4?page=2');
    expect(shown.path).toBe('/t/4');
    await userEvent.click(screen.getByRole('link', { name: 'link' }));
    expect(address()).toBe('/plain/l');
    act(() => internals.retry());
    expect(address()).toBe('/plain/l');
    expect(shown.path).toBe('/plain/l');
  });
  test('[holds] a guard that takes a navigate over is asked and the move waits for proceed, as on main', async () => {
    await mount('/plain/a', { listeners: [], guard: true });
    let proceed: () => void = () => undefined;
    guardImpl = (p) => { proceed = p; return true; };
    act(() => nav('/plain/b'));
    expect(address()).toBe('/plain/a');
    act(() => proceed());
    expect(address()).toBe('/plain/b');
  });
});
