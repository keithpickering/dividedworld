/**
 * The page shell every glass page sits in: the menu bar, the smoke of its surface, and the content
 * column, which is the page's `main`. A move between glass pages reads as one, as the frame's does.
 */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import { AnimatePresence } from 'motion/react';
import { StrictMode, useState } from 'react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Fake } from '../data/fake.ts';
import { renderInWorld } from '../test-world.tsx';
import { Link, useLocation } from '../router.tsx';
import { Leaving } from './Held.tsx';
import { Routes, type Route } from '../routes.tsx';
import * as enter from './enter.ts';
import { GlassLink } from './Link.tsx';
import { Page } from './Page.tsx';
import { ScreenBody } from './ScreenBody.tsx';
import { forgetBoard, rememberBoard } from './back.ts';
import { CUE_WORLD, heard } from './cue-recorder.ts';

vi.mock('../audio/mixer.ts', async (orig) => (await import('./cue-recorder.ts')).wrapMixer(await orig<typeof import('../audio/mixer.ts')>()));

vi.mock('./enter.ts', async (orig) => {
  const real = await orig<typeof import('./enter.ts')>();
  return { ...real, enterScreen: vi.fn(real.enterScreen) };
});

const signedIn = (fake: Fake) => fake.signInAs(fake.seed.account('me'));

/* jsdom has no scrolling: the page's move to its top is watched instead. */
const scrolled = vi.fn();
beforeEach(() => { scrolled.mockReset(); vi.stubGlobal('scrollTo', scrolled); });
afterEach(() => { document.body.innerHTML = ''; vi.unstubAllGlobals(); });

describe('the glass page', () => {
  test('holds the menu bar, the smoke of its surface behind, and the content in main', async () => {
    const { container } = renderInWorld(<Page surface="settings"><h1>Settings</h1></Page>, { path: '/settings', seed: signedIn });
    expect(await screen.findByRole('navigation', { name: 'Menu' })).toBeInTheDocument();
    expect(within(screen.getByRole('main')).getByRole('heading', { name: 'Settings' })).toBeInTheDocument();
    const smoke = container.querySelector('.kb-smoke');
    expect(smoke).toHaveAttribute('data-kb-surface', 'settings');
    expect(smoke).toHaveAttribute('aria-hidden', 'true');
    /* The board's banner and HUD are not on a glass page. */
    expect(screen.queryByRole('banner')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Game HUD' })).toBeNull();
  });
  test('moving to another glass page puts focus at the top of the new page', async () => {
    renderInWorld(<Page surface="characters"><p>page</p></Page>, { path: '/characters', seed: signedIn });
    await userEvent.click(await screen.findByRole('link', { name: 'Settings' }));
    expect(screen.getByRole('main')).toHaveFocus();
    expect(scrolled).toHaveBeenCalledWith(0, 0);
  });
});

describe('from the Task 1.4 reviews', () => {
  test('as the frame does, an address with a fragment, or the browser\'s back and forward, keeps its own scroll', async () => {
    renderInWorld(<Page surface="characters"><p>page</p></Page>, { path: '/characters', seed: signedIn });
    await screen.findByRole('link', { name: 'Settings' });
    act(() => { window.history.pushState(null, '', '/settings#invites'); window.dispatchEvent(new PopStateEvent('popstate')); });
    expect(scrolled).not.toHaveBeenCalled();
    act(() => { window.history.pushState(null, '', '/characters/new'); window.dispatchEvent(new PopStateEvent('popstate')); });
    expect(scrolled).not.toHaveBeenCalled();
    expect(screen.getByRole('main')).toHaveFocus();
  });
});

/* A board page or a glass page, as the app's shell draws one or the other: a move from a board into the glass mounts the glass page afresh. */
function Crossing() {
  const { path } = useLocation();
  return path.startsWith('/settings') ? <Page surface="settings"><p>glass</p></Page> : <><Link to="/settings">in</Link><Link to="/settings#invites">to invites</Link></>;
}

describe('entering the glass from a board', () => {
  /* The board was scrolled down when the glass was entered. */
  beforeEach(() => vi.stubGlobal('scrollY', 900));

  test('the glass page starts at its top, wherever the board was scrolled', async () => {
    renderInWorld(<Crossing />, { path: '/', seed: signedIn });
    await userEvent.click(await screen.findByRole('link', { name: 'in' }));
    await screen.findByText('glass');
    expect(scrolled).toHaveBeenCalledWith(0, 0);
  });

  test('an address with a fragment, or the browser\'s back and forward, keeps its own scroll', async () => {
    renderInWorld(<Crossing />, { path: '/', seed: signedIn });
    await userEvent.click(await screen.findByRole('link', { name: 'to invites' }));
    await screen.findByText('glass');
    expect(scrolled).not.toHaveBeenCalled();
    act(() => { window.history.pushState(null, '', '/'); window.dispatchEvent(new PopStateEvent('popstate')); });
    await screen.findByRole('link', { name: 'in' });
    act(() => { window.history.pushState(null, '', '/settings'); window.dispatchEvent(new PopStateEvent('popstate')); });
    await screen.findByText('glass');
    expect(scrolled).not.toHaveBeenCalled();
  });
});

describe('the content, once Part 2 restyled every glass page', () => {
  test('is drawn on the glass itself, in main at the column\'s scale, with no board panel', async () => {
    const { container } = renderInWorld(<Page surface="settings"><p>words</p></Page>, { path: '/settings', seed: signedIn });
    await screen.findByRole('navigation', { name: 'Menu' });
    expect(container.querySelector('.kb-glass-content-panel')).toBeNull();
    /* The content is the keyed screen's (the screen change's), whose first child is the words themselves. */
    const shown = screen.getByRole('main').firstElementChild!;
    expect(shown).toHaveClass('kb-glass-screen');
    expect(shown.firstElementChild).toHaveTextContent('words');
    expect(shown.firstElementChild?.tagName).toBe('P');
  });
});

/* A change between screens (motion.ts `screen`): the old content leaves toward the old tab's side, the new enters from the new tab's. */
describe('a change between glass screens', () => {
  beforeEach(() => document.documentElement.setAttribute('data-kb-motion', 'full'));
  afterEach(() => document.documentElement.removeAttribute('data-kb-motion'));
  const x = (el: Element) => /translateX\((-?[\d.]+)px\)/u.exec((el as HTMLElement).style.transform)?.[1];
  const screens = () => ({
    entering: document.querySelector<HTMLElement>('.kb-glass-screen:not([data-kb-exiting])')!,
    leaving: document.querySelector<HTMLElement>('.kb-glass-screen[data-kb-exiting]')!,
  });

  test('to a later tab, the old leaves toward the left and the new enters from the right', async () => {
    renderInWorld(<Page surface="settings"><p>words</p></Page>, { path: '/alerts', seed: signedIn });
    await userEvent.click(await within(await screen.findByRole('navigation', { name: 'Menu' })).findByRole('link', { name: 'Settings' }));
    const { entering, leaving } = screens();
    expect(leaving).toHaveAttribute('inert');
    expect(Number(x(entering))).toBeGreaterThan(0);
    await waitFor(() => expect(Number(x(leaving))).toBeLessThan(0));
  });

  test('to an earlier tab, the old leaves toward the right and the new enters from the left', async () => {
    renderInWorld(<Page surface="settings"><p>words</p></Page>, { path: '/settings', seed: signedIn });
    await userEvent.click(await within(await screen.findByRole('navigation', { name: 'Menu' })).findByRole('link', { name: 'Alerts' }));
    const { entering, leaving } = screens();
    expect(Number(x(entering))).toBeLessThan(0);
    await waitFor(() => expect(Number(x(leaving))).toBeGreaterThan(0));
  });
});

/* The screen is keyed by the router's key, and the page shows the wait. */
describe('a page and the router\'s key', () => {
  const entered = () => vi.mocked(enter.enterScreen);
  beforeEach(() => entered().mockClear());

  test('a change of key within one path keeps the one screen mounted: no second screen, no focus move, no scroll to the top', async () => {
    const routes: Route[] = [{ path: '/settings', load: async () => 'doc', key: (_p, q) => q.get('section') ?? 'account', render: () => <p>settings</p> }];
    renderInWorld(<><Page surface="settings"><p>page</p></Page><Routes routes={routes} /><Link to="/settings?section=board">board</Link></>, { path: '/settings', seed: signedIn });
    await screen.findByText('settings');
    const before = document.querySelector('.kb-glass-screen');
    const entries = entered().mock.calls.length;
    await userEvent.click(screen.getByRole('link', { name: 'board' }));
    expect(document.querySelectorAll('.kb-glass-screen')).toHaveLength(1);
    expect(document.querySelector('.kb-glass-screen')).toBe(before);
    expect(document.querySelector('[data-kb-exiting]')).toBeNull();
    expect(screen.getByRole('main')).not.toHaveFocus();
    expect(scrolled).not.toHaveBeenCalled();
    expect(entered().mock.calls.length).toBe(entries);
  });

  test('a change of path replaces the screen and focus moves to main', async () => {
    const routes: Route[] = [
      { path: '/settings', load: async () => 'doc', key: (_p, q) => q.get('section') ?? 'account', render: () => <p>settings</p> },
      { path: '/season', load: async () => 'doc', key: () => 'season', render: () => <p>season</p> },
    ];
    renderInWorld(<><Page surface="settings"><p>page</p></Page><Routes routes={routes} /><Link to="/season">season</Link></>, { path: '/settings', seed: signedIn });
    await screen.findByText('settings');
    const before = document.querySelector('.kb-glass-screen');
    await userEvent.click(screen.getByRole('link', { name: 'season' }));
    expect(document.querySelector('.kb-glass-screen:not([data-kb-exiting])')).not.toBe(before);
    expect(screen.getByRole('main')).toHaveFocus();
    expect(scrolled).toHaveBeenCalledWith(0, 0);
  });

  test('two paths that share a key are one screen: no new entrance, no scroll, and no second screen', async () => {
    const routes: Route[] = [
      { path: '/characters', load: async () => 'doc', key: () => 'mine', render: () => <p>list</p> },
      { path: '/characters/edit', load: async () => 'doc', key: () => 'mine', render: () => <p>edit</p> },
    ];
    renderInWorld(<><Page surface="characters"><p>page</p></Page><Routes routes={routes} /><Link to="/characters/edit">edit</Link></>, { path: '/characters', seed: signedIn });
    await screen.findByText('list');
    const before = entered().mock.calls.length;
    await userEvent.click(screen.getByRole('link', { name: 'edit' }));
    expect(entered().mock.calls.length).toBe(before);
    expect(document.querySelectorAll('.kb-glass-screen')).toHaveLength(1);
  });
});

/* A screen's entrance is full on its first sight in a visit and brief on a return, a visit being from the menu's opening to its closing (enter.ts, entrance.ts). */
describe('the kind of a screen\'s entrance', () => {
  const entered = () => vi.mocked(enter.enterScreen);
  const kinds = () => entered().mock.calls.map((c) => c[2]);
  beforeEach(() => entered().mockClear());
  function Tabs() {
    const { path } = useLocation();
    return path.startsWith('/') && path !== '/out'
      ? <Page surface="settings"><Link to="/settings">settings</Link><Link to="/alerts">alerts</Link><Link to="/out">out</Link></Page>
      : <Link to="/settings">in</Link>;
  }
  const to = async (name: string) => { await userEvent.click(screen.getAllByRole('link', { name })[0]!); await waitFor(() => expect(screen.getByRole('main')).toHaveFocus()); };

  test('a first sight is full, a return to it in the same visit brief, and a screen not yet seen full', async () => {
    renderInWorld(<Tabs />, { path: '/settings', seed: signedIn });
    await screen.findByRole('link', { name: 'alerts' });
    expect(kinds()).toEqual(['full']);
    await to('alerts');
    await to('settings');
    expect(kinds()).toEqual(['full', 'full', 'brief']);
  });
  test('a reload\'s first glass page is full: a page that mounts afresh has seen nothing', async () => {
    const first = renderInWorld(<Tabs />, { path: '/settings', seed: signedIn });
    await screen.findByRole('link', { name: 'alerts' });
    first.unmount();
    renderInWorld(<Tabs />, { path: '/settings', seed: signedIn });
    await screen.findByRole('link', { name: 'alerts' });
    expect(kinds()).toEqual(['full', 'full']);
  });
  test('a body mounted with its route plays no entrance of its own over the screen\'s: the key settling from the path to the route\'s key is the same screen', async () => {
    const routes: Route[] = [{ path: '/settings', load: async () => 'doc', key: () => 'account', render: () => <ScreenBody at={0} axis="y"><p>body</p></ScreenBody> }];
    renderInWorld(<Page surface="settings"><Routes routes={routes} /></Page>, { path: '/settings', seed: signedIn });
    await screen.findByText('body');
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(entered().mock.calls.map((c) => (c[1] as HTMLElement).className)).toEqual(['kb-glass-screen']);
  });
  test('Back and Forward (a pop) between glass pages are a return: brief', async () => {
    renderInWorld(<Tabs />, { path: '/settings', seed: signedIn });
    await screen.findByRole('link', { name: 'alerts' });
    await to('alerts');
    act(() => { window.history.back(); window.dispatchEvent(new PopStateEvent('popstate')); });
    await waitFor(() => expect(kinds().length).toBe(3));
    expect(kinds()).toEqual(['full', 'full', 'brief']);
  });
  test('the glass entered from a board plays its first screen full, and a return to it later in the visit brief (the opening empties the set, then keeps the screen on show)', async () => {
    rememberBoard('/');
    function Door() {
      const { path } = useLocation();
      return path === '/' ? <Link to="/settings">in</Link> : <Page surface="settings"><Link to="/alerts">alerts</Link><Link to="/settings">settings</Link></Page>;
    }
    renderInWorld(<Door />, { path: '/', seed: signedIn });
    await userEvent.click(await screen.findByRole('link', { name: 'in' }));
    await screen.findByRole('link', { name: 'alerts' });
    await to('alerts');
    await to('settings');
    expect(kinds()).toEqual(['full', 'full', 'brief']);
  });
  test('the menu\'s opening empties the set: after a return to the glass before its exit ended, a screen seen before is full again', async () => {
    rememberBoard('/');
    function Held() {
      const [on, setOn] = useState(true);
      return (
        <>
          <button type="button" onClick={() => setOn((v) => !v)}>toggle</button>
          <AnimatePresence>{on && <Page key="glass" surface="settings"><Link to="/settings">settings</Link><Link to="/alerts">alerts</Link></Page>}</AnimatePresence>
        </>
      );
    }
    renderInWorld(<Held />, { path: '/settings', seed: signedIn });
    await screen.findByRole('link', { name: 'alerts' });
    await to('alerts');
    await to('settings');
    expect(kinds().at(-1)).toBe('brief');
    /* Leave and return before the exit ends: the same page, present again. */
    act(() => { screen.getByRole('button', { name: 'toggle' }).click(); });
    act(() => { screen.getByRole('button', { name: 'toggle' }).click(); });
    await to('alerts');
    expect(kinds().at(-1)).toBe('full');
  });
});

describe('the page while a load is out', () => {
  function mount() {
    const resolves: Array<(d: unknown) => void> = [];
    const routes: Route[] = [
      { path: '/alerts', render: () => <p>alerts</p> },
      { path: '/season', load: () => new Promise<unknown>((r) => { resolves.push(r); }), render: () => <p>arrived</p> },
    ];
    const view = renderInWorld(<><Page surface="log"><GlassLink to="/season">Open season</GlassLink><Link to="/season">plain</Link></Page><Routes routes={routes} /></>, { path: '/alerts', seed: signedIn });
    return { ...view, land: async () => { await act(async () => { resolves.splice(0).forEach((r) => r('doc')); }); } };
  }

  test('main is aria-busy and the page takes the progress cursor while pending, and neither after', async () => {
    const { container, land } = mount();
    await screen.findByRole('navigation', { name: 'Menu' });
    expect(screen.getByRole('main')).not.toHaveAttribute('aria-busy', 'true');
    await userEvent.click(screen.getByRole('link', { name: 'Open season' }));
    expect(screen.getByRole('main')).toHaveAttribute('aria-busy', 'true');
    expect(container.querySelector('.kb-glass-page')).toHaveAttribute('data-kb-pending');
    await land();
    expect(screen.getByRole('main')).not.toHaveAttribute('aria-busy', 'true');
    expect(container.querySelector('.kb-glass-page')).not.toHaveAttribute('data-kb-pending');
  });

  test('a visually hidden status says Screen loaded when a load lands, and nothing at rest', async () => {
    const { land } = mount();
    await screen.findByRole('navigation', { name: 'Menu' });
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    expect(screen.getByRole('status')).toHaveClass('kb-visually-hidden');
    await userEvent.click(screen.getByRole('link', { name: 'Open season' }));
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    await land();
    expect(screen.getByRole('status')).toHaveTextContent('Screen loaded');
  });

  test('the status empties a few seconds after it lands, so it is said once', async () => {
    const { land } = mount();
    await screen.findByRole('navigation', { name: 'Menu' });
    await userEvent.click(screen.getByRole('link', { name: 'Open season' }));
    vi.useFakeTimers();
    try {
      await land();
      expect(screen.getByRole('status')).toHaveTextContent('Screen loaded');
      act(() => { vi.advanceTimersByTime(5000); });
      expect(screen.getByRole('status')).toBeEmptyDOMElement();
    } finally { vi.useRealTimers(); }
  });

  test('a link on the page that is pending is a claimed source: the menu bar\'s corner shows no spinner beside it', async () => {
    const { container } = mount();
    await screen.findByRole('navigation', { name: 'Menu' });
    await userEvent.click(screen.getByRole('link', { name: 'Open season' }));
    expect(screen.getByRole('link', { name: 'Open season' }).querySelector('.kb-spinner')).not.toBeNull();
    expect(container.querySelector('.kb-glass-menu-corner .kb-spinner')).toBeNull();
  });

  test('a plain Link on the page claims nothing, so the menu bar\'s corner shows the wait', async () => {
    const { container } = mount();
    await screen.findByRole('navigation', { name: 'Menu' });
    await userEvent.click(screen.getByRole('link', { name: 'plain' }));
    expect(container.querySelector('.kb-glass-menu-corner .kb-spinner')).not.toBeNull();
  });
});

/* The glass's sounds of moving about (the glass sounds plan, Task 6), heard through the real cue player. */
describe('the glass page\'s sounds', () => {
  beforeEach(() => { forgetBoard(); heard(); document.documentElement.setAttribute('data-kb-motion', 'full'); });
  /* The page's leaving is sounded a tick after it unmounts, and a test's teardown unmounts it: let that one pass before the next test listens. */
  afterEach(async () => { cleanup(); forgetBoard(); document.documentElement.removeAttribute('data-kb-motion'); await new Promise((r) => setTimeout(r, 20)); heard(); });
  /* The router the world draws has no `onMove`, so the board's place is kept here, as the app's move out of a board keeps it. */
  function Shell() {
    const { path } = useLocation();
    return path.startsWith('/settings') || path.startsWith('/alerts') || path.startsWith('/vending') || path.startsWith('/trading')
      ? <Page surface="settings"><Link to="/settings">settings</Link><Link to="/alerts">alerts</Link><Link to="/trading">trading</Link><Link to="/vending">vending</Link><Link to="/">out</Link></Page>
      : <Link to="/settings">in</Link>;
  }
  const pane = () => heard().filter((k) => k.startsWith('pane.') || k.startsWith('menu.'));
  const enter = async (strict: boolean, path = '/') => {
    const shell = <Shell />;
    renderInWorld(strict ? <StrictMode>{shell}</StrictMode> : shell, { path, seed: signedIn, ...CUE_WORLD });
    rememberBoard('/');
    await userEvent.click(await screen.findByRole('link', { name: 'in' }));
    await screen.findByRole('link', { name: 'out' });
  };

  test('a move from a board into the glass sounds menu.open and no pane', async () => {
    await enter(false);
    await waitFor(() => expect(heard()).toEqual(['menu.open']));
  });
  test('the document\'s first page sounds nothing', async () => {
    renderInWorld(<Shell />, { path: '/settings', seed: signedIn, ...CUE_WORLD });
    await screen.findByRole('link', { name: 'out' });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(heard()).toEqual([]);
  });
  test('a tab to the right sounds pane.screen from the right, and one to the left from the left', async () => {
    renderInWorld(<Shell />, { path: '/alerts', seed: signedIn, ...CUE_WORLD });
    await userEvent.click(await screen.findByRole('link', { name: 'settings' }));
    await waitFor(() => expect(pane()).toEqual(['pane.screen:smooth:right']));
    await userEvent.click(screen.getAllByRole('link', { name: 'alerts' })[0]!);
    await waitFor(() => expect(pane()).toEqual(['pane.screen:smooth:left']));
  });
  test('the Vending Machine to the Trading Post sounds pane.strip', async () => {
    renderInWorld(<Shell />, { path: '/vending', seed: signedIn, ...CUE_WORLD });
    await userEvent.click(await screen.findByRole('link', { name: 'trading' }));
    await waitFor(() => expect(pane()).toEqual(['pane.strip:smooth:right']));
    await userEvent.click(screen.getByRole('link', { name: 'vending' }));
    await waitFor(() => expect(pane()).toEqual(['pane.strip:smooth:left']));
  });
  test('leaving for a board sounds menu.back', async () => {
    await enter(false);
    heard();
    await userEvent.click(screen.getByRole('link', { name: 'out' }));
    await waitFor(() => expect(heard()).toEqual(['menu.back']));
  });
  test('under StrictMode each sounds once: the way in, a move between screens, the way out', async () => {
    await enter(true);
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(heard()).toEqual(['menu.open']);
    await userEvent.click(screen.getByRole('link', { name: 'alerts' }));
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(pane()).toEqual(['pane.screen:smooth:left']);
    await userEvent.click(screen.getAllByRole('link', { name: 'out' })[0]!);
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(heard()).toEqual(['menu.back']);
  });
  test('a page mounted straight after another was torn down sounds nothing of its own: the stray menu.back is the torn-down page\'s, a tick after its unmount', async () => {
    const page = <Page surface="settings"><p>here</p></Page>;
    const first = renderInWorld(page, { path: '/settings', ...CUE_WORLD });
    await screen.findByText('here');
    first.unmount();
    renderInWorld(page, { path: '/settings', ...CUE_WORLD });
    await screen.findByText('here');
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    /* One, the first page's unmount (the page is left, with no exit to sound it earlier); the second page's mount added none. */
    expect(heard()).toEqual(['menu.back']);
  });
  test('with no feel the pane\'s variant is still', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    renderInWorld(<Shell />, { path: '/alerts', seed: signedIn, ...CUE_WORLD });
    await userEvent.click(await screen.findByRole('link', { name: 'settings' }));
    await waitFor(() => expect(pane()).toEqual(['pane.screen:still:right']));
  });

  test('a re-render with new props, as a Realtime update would cause, sounds nothing', async () => {
    function Live() {
      const [n, setN] = useState(0);
      return <Page surface="settings"><button type="button" onClick={() => setN(n + 1)}>bump {n}</button><Link to="/">out</Link></Page>;
    }
    function LiveShell() {
      const { path } = useLocation();
      return path.startsWith('/settings') ? <Live /> : <Link to="/settings">in</Link>;
    }
    renderInWorld(<LiveShell />, { path: '/', seed: signedIn, ...CUE_WORLD });
    rememberBoard('/');
    await userEvent.click(await screen.findByRole('link', { name: 'in' }));
    await screen.findByRole('button', { name: 'bump 0' });
    await waitFor(() => expect(heard()).toEqual(['menu.open']));
    await userEvent.click(screen.getByRole('button', { name: 'bump 0' }));
    await screen.findByRole('button', { name: 'bump 1' });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(heard()).toEqual([]);
  });
  test('a remount after a route change and back sounds menu.open once each time', async () => {
    await enter(false);
    await waitFor(() => expect(heard()).toEqual(['menu.open']));
    await userEvent.click(screen.getByRole('link', { name: 'out' }));
    await waitFor(() => expect(heard()).toEqual(['menu.back']));
    rememberBoard('/');
    await userEvent.click(await screen.findByRole('link', { name: 'in' }));
    await screen.findByRole('link', { name: 'out' });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(heard()).toEqual(['menu.open']);
  });
  test('a place change within one screen key is recorded: the next screen change is judged from it', async () => {
    const routes: Route[] = [
      { path: '/vending', load: async () => 'doc', key: () => 'a', render: () => <p>vending</p> },
      { path: '/characters', load: async () => 'doc', key: () => 'a', render: () => <p>characters</p> },
      { path: '/trading', load: async () => 'doc', key: () => 'b', render: () => <p>trading</p> },
    ];
    renderInWorld(<><Page surface="settings"><Link to="/characters">to characters</Link><Link to="/trading">to trading</Link></Page><Routes routes={routes} /></>, { path: '/vending', seed: signedIn, ...CUE_WORLD });
    await screen.findByText('vending');
    await userEvent.click(screen.getByRole('link', { name: 'to characters' }));
    await screen.findByText('characters');
    expect(pane()).toEqual([]);
    await userEvent.click(screen.getByRole('link', { name: 'to trading' }));
    await screen.findByText('trading');
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    /* From My characters to the Trading Post is a change of tab, not the strip's move from the Vending Machine. */
    expect(pane().map((k) => k.split(':')[0])).toEqual(['pane.screen']);
  });

  /* The app's own arrangement (web/src/App.tsx): the glass is the child of an AnimatePresence, held for its exit (Held.tsx). */
  describe('under a presence that holds the page for its exit', () => {
    const releases: (() => void)[] = [];
    const hold = (release: () => void) => { releases.push(release); return () => {}; };
    beforeEach(() => { releases.length = 0; });
    function World() {
      const { path } = useLocation();
      const glass = path.startsWith('/settings');
      return (
        <AnimatePresence initial={false}>
          {glass
            ? <Leaving key="glass" holdUntil={hold}><Page surface="settings"><Link to="/">out</Link></Page></Leaving>
            : <Leaving key="board"><Link to="/settings">in</Link></Leaving>}
        </AnimatePresence>
      );
    }
    const mount = async (strict: boolean) => {
      const world = <World />;
      renderInWorld(strict ? <StrictMode>{world}</StrictMode> : world, { path: '/', seed: signedIn, ...CUE_WORLD });
      rememberBoard('/');
      await userEvent.click(await screen.findByRole('link', { name: 'in' }));
      await screen.findByRole('link', { name: 'out' });
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
      expect(heard()).toEqual(['menu.open']);
    };

    test('menu.back sounds when the exit starts, before it ends', async () => {
      await mount(false);
      await userEvent.click(screen.getByRole('link', { name: 'out' }));
      await screen.findByRole('link', { name: 'in' });
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
      expect(releases.length).toBeGreaterThan(0);
      expect(document.querySelector('[data-kb-exiting] .kb-glass-page')).not.toBeNull();
      expect(heard()).toEqual(['menu.back']);
      act(() => { for (const r of releases) r(); });
      await waitFor(() => expect(document.querySelector('.kb-glass-page')).toBeNull());
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
      expect(heard()).toEqual([]);
    });
    test('a return to the glass during the exit sounds menu.open once', async () => {
      await mount(false);
      await userEvent.click(screen.getByRole('link', { name: 'out' }));
      await screen.findByRole('link', { name: 'in' });
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
      expect(heard()).toEqual(['menu.back']);
      rememberBoard('/');
      await userEvent.click(screen.getByRole('link', { name: 'in' }));
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
      expect(document.querySelectorAll('.kb-glass-page')).toHaveLength(1);
      expect(heard()).toEqual(['menu.open']);
    });
    test('under StrictMode the way in, the exit and the return each sound once', async () => {
      await mount(true);
      await userEvent.click(screen.getByRole('link', { name: 'out' }));
      await screen.findByRole('link', { name: 'in' });
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
      expect(heard()).toEqual(['menu.back']);
      rememberBoard('/');
      await userEvent.click(screen.getByRole('link', { name: 'in' }));
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
      expect(heard()).toEqual(['menu.open']);
    });
  });
});
