/**
 * The page shell every glass page sits in: the menu bar, the smoke of its surface, and the content
 * column, which is the page's `main`. A move between glass pages reads as one, as the frame's does.
 */
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { AnimatePresence } from 'motion/react';
import { StrictMode, useState, type ReactElement } from 'react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Fake } from '../data/fake.ts';
import { BootProvider } from '../boot.tsx';
import { stageSound } from '../audio/sound.ts';
import { KayfaProvider, useKayfa, type Kayfa } from '../context.tsx';
import { PlayerProvider } from '../player.tsx';
import { buildWorld, renderIn, renderInWorld } from '../test-world.tsx';
import { Link, RouterProvider, useLocation, useRouterInternals } from '../router.tsx';
import { createPortal } from 'react-dom';
import { Leaving } from './Held.tsx';
import { Routes, type Route } from '../routes.tsx';
import * as enter from './enter.ts';
import { GlassButton } from './Button.tsx';
import { GlassLink } from './Link.tsx';
import { Tabs } from './Tabs.tsx';
import { Page } from './Page.tsx';
import { ScreenBody } from './ScreenBody.tsx';
import { forgetBoard, rememberBoard } from './back.ts';
import { CUE_WORLD, heard, heardAt, recorded, warmed } from './cue-recorder.ts';

/* The flag's one read is WHERE: a test sets it to 'deployed' to draw the page as a deployed build does. */
const where = vi.hoisted(() => ({ value: 'dev' as string }));
vi.mock('../where.ts', () => ({ get WHERE() { return where.value; } }));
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

  test('the scroll to the top is made before the entrance reads the screen, so the head is read in the window', async () => {
    vi.mocked(enter.enterScreen).mockClear();
    renderInWorld(<Crossing />, { path: '/', seed: signedIn });
    await userEvent.click(await screen.findByRole('link', { name: 'in' }));
    await screen.findByText('glass');
    const read = vi.mocked(enter.enterScreen).mock.invocationCallOrder[0];
    expect(read, 'the entrance ran').toBeDefined();
    expect(scrolled.mock.invocationCallOrder[0], 'scrolled').toBeLessThan(read!);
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

/* The router scrolls once, as the page is drawn, and a page whose reads have not answered is too short for it then (#2932). */
describe('Back to a glass page that gets its height late', () => {
  let tall = 0;
  let y = 0;
  beforeEach(() => {
    tall = 2000; y = 0;
    vi.spyOn(document.documentElement, 'scrollHeight', 'get').mockImplementation(() => tall);
    vi.stubGlobal('innerHeight', 500);
    vi.stubGlobal('scrollTo', (_x: number, to: number) => { y = Math.max(0, Math.min(to, tall - 500)); });
    Object.defineProperty(window, 'scrollY', { configurable: true, get: () => y });
  });
  afterEach(() => { vi.restoreAllMocks(); Object.defineProperty(window, 'scrollY', { configurable: true, writable: true, value: 0 }); });
  const frames = (n: number) => act(async () => { for (let i = 0; i < n; i++) await new Promise((r) => requestAnimationFrame(() => r(null))); });
  /** Read at 700, left for the alerts, and come back to while it is only as tall as the window. */
  async function back() {
    renderInWorld(<Page surface="settings"><Link to="/alerts">to alerts</Link><Link to="/settings">to settings</Link></Page>, { path: '/settings', seed: signedIn });
    const link = await screen.findByRole('link', { name: 'to alerts' });
    y = 700;
    await userEvent.click(link);
    expect(y).toBe(0);
    tall = 500;
    act(() => window.history.back());
    await waitFor(() => expect(window.location.pathname).toBe('/settings'));
    await frames(2);
    expect(y).toBe(0);
  }

  test('the scroll is held until the page is tall enough for it', async () => {
    await back();
    tall = 2000;
    await frames(2);
    expect(y).toBe(700);
  });
  test('a reader who has touched the page keeps their own place', async () => {
    await back();
    window.dispatchEvent(new Event('wheel'));
    tall = 2000;
    await frames(3);
    expect(y).toBe(0);
  });
  test('the glass held for its exit does not bring its own scroll back on the board it was left for', async () => {
    function World() {
      const glass = useLocation().path.startsWith('/settings');
      return (
        <AnimatePresence initial={false}>
          {glass
            ? <Leaving key="glass" holdUntil={() => () => {}}><Page surface="settings"><Link to="/">out</Link></Page></Leaving>
            : <Leaving key="board"><Link to="/settings">in</Link></Leaving>}
        </AnimatePresence>
      );
    }
    renderInWorld(<World />, { path: '/settings', seed: signedIn });
    await screen.findByRole('link', { name: 'out' });
    y = 700;
    await userEvent.click(screen.getByRole('link', { name: 'out' }));
    await screen.findByRole('link', { name: 'in' });
    act(() => window.history.back());
    await screen.findByRole('link', { name: 'out' });
    await frames(3);
    expect(y).toBe(700);
    const to: number[] = [];
    vi.stubGlobal('scrollTo', (_x: number, at: number) => { to.push(at); });
    await userEvent.click(screen.getByRole('link', { name: 'out' }));
    await screen.findByRole('link', { name: 'in' });
    expect(document.querySelector('[data-kb-exiting] .kb-glass-page'), 'the glass is held for its exit').not.toBeNull();
    await frames(4);
    expect(to, 'the window is the board\'s to scroll').toEqual([]);
  });
  test('a move away lets it go, to the same path too', async () => {
    await back();
    await act(async () => { screen.getByRole('link', { name: 'to settings' }).click(); });
    tall = 2000;
    await frames(3);
    expect(y).toBe(0);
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

  test('two paths that share a key are one screen: no new entrance and no second screen', async () => {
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

  /*
   * A move to another path starts at the page's top with focus on its main, whether or not the two paths share a document (#2914): My characters
   * and Edit profile, and My log and the settlement's summary, are one screen to the count above and two pages to the player.
   */
  describe.each([['/characters', '/characters/edit'], ['/log', '/log/settlement']])('%s and %s, which share a key', (one, two) => {
    const routes: Route[] = [one, two].map((path) => ({ path, load: async () => 'doc', key: () => 'mine', render: () => <p>at {path}</p> }));
    const draw = async (path: string) => {
      renderInWorld(<><Page surface="characters"><p>page</p></Page><Routes routes={routes} />
        <Link to={one}>to one</Link><Link to={two}>to two</Link><Link to={`${two}#part`}>to a part</Link>
        <Link to={`${path}?page=2`}>to page 2</Link><Link to={`${path}?page=3`} replace>replaced</Link><Link to={path} replace>itself</Link></>, { path, seed: signedIn });
      await screen.findByText(`at ${path}`);
    };
    /* Focus is moved in a passive effect, which can run a moment after the words are found. */
    const onMain = () => waitFor(() => expect(screen.getByRole('main')).toHaveFocus());
    const press = (name: string) => userEvent.click(screen.getByRole('link', { name }));

    test('a move either way goes to the top and puts focus on main', async () => {
      await draw(one);
      expect(scrolled, 'the first load settling its key').not.toHaveBeenCalled();
      expect(screen.getByRole('main')).not.toHaveFocus();
      await press('to two');
      await screen.findByText(`at ${two}`);
      expect(scrolled.mock.calls).toEqual([[0, 0]]);
      await onMain();
      await press('to one');
      await screen.findByText(`at ${one}`);
      expect(scrolled.mock.calls).toEqual([[0, 0], [0, 0]]);
      await onMain();
    });

    test('Back keeps the scroll the router restores, and an address with a fragment is left to the page', async () => {
      await draw(one);
      await press('to a part');
      await screen.findByText(`at ${two}`);
      expect(scrolled).not.toHaveBeenCalled();
      await onMain();
      act(() => screen.getByRole('link', { name: 'to a part' }).focus());
      act(() => { window.history.pushState(null, '', one); window.dispatchEvent(new PopStateEvent('popstate')); });
      await screen.findByText(`at ${one}`);
      expect(scrolled).not.toHaveBeenCalled();
      await onMain();
    });

    test('a move to the same path, by another query or a replace, moves neither scroll nor focus', async () => {
      await draw(two);
      for (const [name, search] of [['to page 2', '?page=2'], ['replaced', '?page=3'], ['itself', '']] as const) {
        await press(name);
        await waitFor(() => expect(window.location.search).toBe(search));
        expect(screen.getByRole('link', { name })).toHaveFocus();
      }
      expect(scrolled).not.toHaveBeenCalled();
    });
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
  /*
   * The world renders its element a commit after its own StrictMode would rehearse it, so this renders the same providers, with the world's own
   * Kayfa, directly under a StrictMode root: the page mounts in the commit React rehearses, and its layout effect runs, cleans up and runs again.
   */
  function strictly(element: ReactElement, path: string) {
    const fake = buildWorld();
    signedIn(fake);
    let kayfa!: Kayfa;
    const Grab = () => { kayfa = useKayfa(); return null; };
    renderIn(fake, <Grab />, { path }).unmount();
    return render(
      <StrictMode>
        <RouterProvider><KayfaProvider value={kayfa}><PlayerProvider api={fake}><BootProvider boot={null}>{element}</BootProvider></PlayerProvider></KayfaProvider></RouterProvider>
      </StrictMode>,
    );
  }
  test('under StrictMode a first sight is full however many times React runs the effect: the second run does not find the screen already seen', async () => {
    strictly(<Tabs />, '/settings');
    await screen.findByRole('link', { name: 'alerts' });
    expect(kinds().length, 'the effect ran more than once').toBeGreaterThan(1);
    expect(new Set(kinds())).toEqual(new Set(['full']));
    await to('alerts');
    expect(new Set(kinds())).toEqual(new Set(['full']));
    await to('settings');
    expect(kinds().at(-1)).toBe('brief');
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
    expect(container.querySelector('.kb-glass-page')).toHaveAttribute('data-kb-pending', '');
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

  test('a link on the page that is pending shows the corner plate too, once its wait is shown', async () => {
    const { container } = mount();
    await screen.findByRole('navigation', { name: 'Menu' });
    await userEvent.click(screen.getByRole('link', { name: 'Open season' }));
    expect(screen.getByRole('link', { name: 'Open season' })).toHaveAttribute('data-kb-pending');
    await waitFor(() => expect(container.querySelector('.kb-glass-menu-corner[data-kb-on] .kb-spinner')).not.toBeNull());
    expect(screen.getByRole('status')).toHaveTextContent('Loading');
  });

  test.each([['lit', 'dev'], ['dark', 'deployed']] as const)('a silent re-read, while the flag is %s, leaves the page with no progress cursor, main at rest and no word said', async (_, value) => {
    where.value = value;
    try {
      let retry: () => void = () => undefined;
      function Retry() { retry = useRouterInternals().retry; return null; }
      const loads: Array<(doc: unknown) => void> = [];
      const routes: Route[] = [{ path: '/alerts', load: () => new Promise<unknown>((r) => { loads.push(r); }), render: () => <p>alerts</p> }];
      const { container } = renderInWorld(<Page surface="log"><Retry /><Routes routes={routes} /></Page>, { path: '/alerts', seed: signedIn });
      await waitFor(() => expect(loads).toHaveLength(1));
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      await act(async () => { loads[0]!('doc'); });
      const rest = () => {
        expect(container.querySelector('.kb-glass-page')).not.toHaveAttribute('data-kb-pending');
        expect(screen.getByRole('main')).not.toHaveAttribute('aria-busy');
        expect(container.querySelector('.kb-glass-menu-corner')).toBeNull();
      };
      await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
      await act(async () => { retry(); });
      expect(loads).toHaveLength(2);
      rest();
      await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
      rest();
      await act(async () => { loads[1]!('doc'); });
      expect(screen.getByRole('status')).toBeEmptyDOMElement();
    } finally { vi.useRealTimers(); where.value = 'dev'; }
  });

  test('while the flag is dark a claimed link draws no corner, and the status says nothing until it lands', async () => {
    where.value = 'deployed';
    try {
      const { container, land } = mount();
      await screen.findByRole('navigation', { name: 'Menu' });
      await userEvent.click(screen.getByRole('link', { name: 'Open season' }));
      await act(async () => { await new Promise((r) => setTimeout(r, 200)); });
      expect(screen.getByRole('link', { name: 'Open season' }).querySelector('.kb-spinner')).not.toBeNull();
      expect(container.querySelector('.kb-glass-menu-corner')).toBeNull();
      expect(screen.getByRole('status')).toBeEmptyDOMElement();
      await land();
      expect(screen.getByRole('status')).toHaveTextContent('Screen loaded');
    } finally { where.value = 'dev'; }
  });

  test('while the flag is dark a plain Link claims nothing, so the old corner shows the wait', async () => {
    where.value = 'deployed';
    try {
      const { container } = mount();
      await screen.findByRole('navigation', { name: 'Menu' });
      await userEvent.click(screen.getByRole('link', { name: 'plain' }));
      expect(container.querySelector('.kb-glass-menu-corner[data-kb-old] .kb-spinner')).not.toBeNull();
    } finally { where.value = 'dev'; }
  });

  test.each([[false, true], [true, false]])('the plate is kept for its 400 ms over a move from a page with the bar %s to one with it %s, and does not slide in again', async (from, to) => {
    document.documentElement.setAttribute('data-kb-motion', 'full');
    let land: (doc: unknown) => void = () => undefined;
    const routes: Route[] = [
      { path: '/alerts', render: () => <p>alerts</p> },
      { path: '/season', load: () => new Promise<unknown>((r) => { land = r; }), render: () => <p>arrived</p> },
    ];
    function At() { return <Page surface="log" menu={useLocation().path === '/alerts' ? from : to}><Link to="/season">plain</Link><Routes routes={routes} /></Page>; }
    const { container } = renderInWorld(<At />, { path: '/alerts', seed: signedIn });
    const link = await screen.findByRole('link', { name: 'plain' });
    const on = () => container.querySelectorAll('.kb-glass-menu-corner[data-kb-on]');
    const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      await act(async () => { link.click(); });
      await tick(150);
      expect(on()).toHaveLength(1);
      expect(on()[0]).not.toHaveAttribute('data-kb-kept');
      await tick(50);
      await act(async () => { land('doc'); });
      expect(screen.getByText('arrived')).toBeInTheDocument();
      expect(on()).toHaveLength(1);
      expect(on()[0]!.hasAttribute('data-kb-fixed')).toBe(!to);
      expect(on()[0]).toHaveAttribute('data-kb-kept');
      await tick(349);
      expect(on()).toHaveLength(1);
      await tick(1);
      expect(on()).toHaveLength(0);
      expect(container.querySelectorAll('.kb-glass-menu-corner')).toHaveLength(1);
      await tick(180);
      expect(container.querySelector('.kb-glass-menu-corner')).toBeNull();
    } finally { vi.useRealTimers(); document.documentElement.removeAttribute('data-kb-motion'); }
  });

  test('a plate that changes place twice, or as it goes, is marked as kept until it is gone', async () => {
    document.documentElement.setAttribute('data-kb-motion', 'full');
    const lands: Array<(doc: unknown) => void> = [];
    const load = () => new Promise<unknown>((r) => { lands.push(r); });
    const routes: Route[] = [
      { path: '/', render: () => <p>start</p> },
      { path: '/alerts', load, render: () => <p>alerts</p> },
      { path: '/season', load, render: () => <p>arrived</p> },
    ];
    function At() { return <Page surface="log" menu={useLocation().path !== '/season'}><Link to="/season">to season</Link><Link to="/alerts">to alerts</Link><Routes routes={routes} /></Page>; }
    const { container } = renderInWorld(<At />, { path: '/', seed: signedIn });
    await screen.findByText('start');
    const plate = () => container.querySelector('.kb-glass-menu-corner');
    const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
    const go = (name: string) => act(async () => { screen.getAllByRole('link', { name }).at(-1)!.click(); });
    const land = () => act(async () => { lands.at(-1)!('doc'); });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      await go('to season');
      await tick(150);
      await tick(50);
      await land();
      await go('to alerts');
      await land();
      expect(plate()).toHaveAttribute('data-kb-on');
      expect(plate()).not.toHaveAttribute('data-kb-fixed');
      expect(plate()).toHaveAttribute('data-kb-kept');
      /* The 400 ms, then the slide out. */
      await tick(400);
      await tick(180);
      expect(plate()).toBeNull();
      /* Out for longer than its 400 ms: it changes place in the commit that ends it, and slides out from where it stood. */
      await go('to season');
      await tick(150);
      expect(plate()).not.toHaveAttribute('data-kb-kept');
      await tick(1000);
      await land();
      expect(plate()).toHaveAttribute('data-kb-fixed');
      expect(plate()).not.toHaveAttribute('data-kb-on');
      expect(plate()).toHaveAttribute('data-kb-kept');
    } finally { vi.useRealTimers(); document.documentElement.removeAttribute('data-kb-motion'); }
  });

  test.each([['lit', 'dev', 1], ['dark', 'deployed', 0]] as const)('while the flag is %s a page with no menu bar draws the plate only if lit', async (_, value, plates) => {
    where.value = value;
    try {
      const routes: Route[] = [
        { path: '/alerts', render: () => <p>alerts</p> },
        { path: '/season', load: () => new Promise<unknown>(() => undefined), render: () => <p>arrived</p> },
      ];
      const { container } = renderInWorld(<><Page surface="log" menu={false}><Link to="/season">plain</Link></Page><Routes routes={routes} /></>, { path: '/alerts', seed: signedIn });
      await userEvent.click(await screen.findByRole('link', { name: 'plain' }));
      await act(async () => { await new Promise((r) => setTimeout(r, 200)); });
      expect(container.querySelectorAll('.kb-glass-menu-corner[data-kb-fixed][data-kb-on]')).toHaveLength(plates);
    } finally { where.value = 'dev'; }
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
  test('leaving for a board by a link sounds its tap, then menu.back', async () => {
    await enter(false);
    heard();
    await userEvent.click(screen.getByRole('link', { name: 'out' }));
    await waitFor(() => expect(heard()).toEqual(['link', 'menu.back']));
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
    expect(heard()).toEqual(['link', 'menu.back']);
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
    await waitFor(() => expect(heard()).toEqual(['link', 'menu.back']));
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
      expect(heard()).toEqual(['link', 'menu.back']);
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
      expect(heard()).toEqual(['link', 'menu.back']);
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
      expect(heard()).toEqual(['link', 'menu.back']);
      rememberBoard('/');
      await userEvent.click(screen.getByRole('link', { name: 'in' }));
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
      expect(heard()).toEqual(['menu.open']);
    });
  });
});

/* The fills an entrance returns are asked for by one chain of timers, against the clock from the entrance's start (fills.ts). */
describe('the entrance\'s fills', () => {
  type Fill = { entrant: number; at: number; kind: 'text' | 'set' | 'count'; level: number; step: number };
  const at = (ms: number, kind: Fill['kind'], step: number, level = 1): Fill => ({ entrant: 0, at: ms, kind, step, level });
  const entered = () => vi.mocked(enter.enterScreen);
  let end: () => void;
  let stopped: ReturnType<typeof vi.fn>;
  /* The next entrance the page starts is this one: it returns `fills`, and `end()` is however it ended (a press, a key, its last beat). */
  const entering = (fills: readonly Fill[]) => {
    let settle: () => void = () => {};
    const ended = new Promise<void>((resolve) => { settle = resolve; });
    end = settle;
    stopped = vi.fn(() => settle());
    entered().mockImplementationOnce(() => ({ fills, stop: stopped as unknown as () => void, ended }));
  };
  /* `heardAt` forgets what it hands over: the fills heard so far are kept here. */
  let soFar: { key: string; at: number }[] = [];
  const fillsHeard = () => { soFar.push(...heardAt().filter((h) => h.key.startsWith('fill.'))); return soFar; };
  const world = () => renderInWorld(<Page surface="settings"><p>page</p></Page>, { path: '/settings', seed: signedIn, ...CUE_WORLD });
  /* Time moves by the fake clock; `skew` is how far the page's own clock has run ahead of it, as a blocked main thread leaves it. */
  let skew = 0;
  const run = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };
  beforeEach(() => {
    forgetBoard(); heardAt(); soFar = []; skew = 0;
    document.documentElement.setAttribute('data-kb-motion', 'full');
    vi.useFakeTimers();
    const real = performance.now.bind(performance);
    vi.spyOn(performance, 'now').mockImplementation(() => real() + skew);
  });
  afterEach(async () => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); forgetBoard(); document.documentElement.removeAttribute('data-kb-motion'); heardAt(); });

  test('each tick is asked for at its time from the entrance\'s start, in order, with its own step and level', async () => {
    entering([at(0, 'text', 0, 0.2), at(100, 'set', 1, 0.5), at(100, 'count', 3), at(250, 'text', 2, 0.9)]);
    const t0 = Date.now();
    world();
    await run(400);
    expect(fillsHeard().map((h) => [h.key, h.at - t0])).toEqual([['fill.text:0', 0], ['fill.set:1', 100], ['fill.count:3', 100], ['fill.text:2', 250]]);
  });
  test('and in the fill\'s voice and at its level, never captioned', async () => {
    entering([at(10, 'set', 0, 0.4)]);
    world();
    await run(50);
    expect(recorded.at(-1)?.opts).toMatchObject({ group: 'glass.fill', voices: 3, fadeMs: 0, lateMs: 60, gain: 0.4, caption: null });
  });
  test('none after the entrance has ended, however it ended: a press or a key', async () => {
    entering([at(0, 'text', 0), at(100, 'text', 1), at(300, 'text', 2)]);
    world();
    await run(150);
    expect(fillsHeard().map((h) => h.key)).toEqual(['fill.text:0', 'fill.text:1']);
    end();
    await run(600);
    expect(fillsHeard().map((h) => h.key)).toEqual(['fill.text:0', 'fill.text:1']);
  });
  test('none after the page is left or the screen changes, and the entrance is stopped', async () => {
    entering([at(0, 'text', 0), at(300, 'text', 1)]);
    const { unmount } = world();
    await run(100);
    unmount();
    expect(stopped).toHaveBeenCalled();
    await run(600);
    expect(fillsHeard().map((h) => h.key)).toEqual(['fill.text:0']);
  });
  test('a tick the page could not ask for within 60ms of its time is dropped, never played late; the ones after it still play', async () => {
    entering([at(0, 'text', 0), at(100, 'text', 1), at(200, 'text', 2), at(300, 'text', 3)]);
    world();
    await run(50);
    /* The main thread is blocked for 130ms: the tick due at 100 is 80ms late, the one at 200 is 10ms late. */
    skew = 130;
    await run(60);
    skew = 130;
    await run(300);
    expect(fillsHeard().map((h) => h.key)).toEqual(['fill.text:0', 'fill.text:2', 'fill.text:3']);
  });
  test('a tick exactly 60ms late is still asked for', async () => {
    entering([at(0, 'text', 0), at(100, 'text', 1)]);
    world();
    await run(50);
    skew = 60;
    await run(60);
    expect(fillsHeard().map((h) => h.key)).toEqual(['fill.text:0', 'fill.text:1']);
  });
  test('a late batch\'s fills reach the page\'s fill player, from the batch\'s landing', async () => {
    let late: ((fills: readonly Fill[]) => void) | undefined;
    let settle: () => void = () => {};
    const ended = new Promise<void>((resolve) => { settle = resolve; });
    entered().mockImplementationOnce(((_f: unknown, _s: unknown, _k: unknown, onLate: typeof late) => { late = onLate; return { fills: [], stop: () => settle(), ended }; }) as never);
    world();
    await run(500);
    expect(fillsHeard()).toEqual([]);
    expect(late, 'the page hands the entrance an onLate').toBeTypeOf('function');
    const t0 = Date.now();
    late!([at(0, 'text', 0), at(120, 'set', 1)]);
    await run(300);
    expect(fillsHeard().map((h) => [h.key, h.at - t0])).toEqual([['fill.text:0', 0], ['fill.set:1', 120]]);
  });
  describe('from the real entrance', () => {
    /* jsdom has no Web Animations: a bare one lets the real `enterScreen` run its beats and return its fills. */
    const realAnimate = Element.prototype.animate;
    beforeEach(() => {
      Element.prototype.animate = (() => {
        const a = { finished: new Promise<void>(() => {}), finish() {}, cancel() {} };
        return a;
      }) as unknown as typeof Element.prototype.animate;
    });
    afterEach(() => { Element.prototype.animate = realAnimate; });
    function Shell() {
      const { path } = useLocation();
      return path === '/out'
        ? <Link to="/settings">in</Link>
        : (
          <Page surface="settings">
            <Link to="/settings">settings</Link><Link to="/alerts">alerts</Link>
            <section className="kb-glass-pane"><h2>Head</h2>{Array.from({ length: 12 }, (_, i) => <p key={i}>line {i}</p>)}</section>
          </Page>
        );
    }
    const go = async (name: string) => { await act(async () => { screen.getAllByRole('link', { name })[0]!.click(); await vi.advanceTimersByTimeAsync(3000); }); };

    test('a full entrance asks for its ticks, and a return to the screen in the same visit, brief, asks for none', async () => {
      renderInWorld(<Shell />, { path: '/settings', seed: signedIn, ...CUE_WORLD });
      await run(3000);
      const first = fillsHeard().length;
      expect(first, 'the first sight has ticks').toBeGreaterThan(0);
      await go('alerts');
      const second = fillsHeard().length;
      expect(second, 'a screen not yet seen is full').toBeGreaterThan(first);
      await go('settings');
      expect(entered().mock.calls.map((c) => c[2]).slice(-1)).toEqual(['brief']);
      expect(fillsHeard().length, 'the return is brief: no ticks').toBe(second);
    });
    test('under Off there is no entrance and so no tick', async () => {
      document.documentElement.setAttribute('data-kb-motion', 'reduce');
      renderInWorld(<Shell />, { path: '/settings', seed: signedIn, ...CUE_WORLD });
      await run(3000);
      expect(fillsHeard()).toEqual([]);
    });
  });
});

describe('the column\'s link tap', () => {
  /* The browser's own navigation is stopped at the document, after the page's handlers have run. */
  const stay = (e: Event) => e.preventDefault();
  beforeEach(() => document.addEventListener('click', stay));
  afterEach(() => { cleanup(); document.removeEventListener('click', stay); });

  /* What a press on the words `name` sounds, on a page drawn around `column`. */
  const pressed = async (column: ReactElement, name: string, around: (page: ReactElement) => ReactElement = (page) => page) => {
    renderInWorld(around(<Page surface="characters">{column}<p>ready</p></Page>), { path: '/characters', seed: signedIn, ...CUE_WORLD });
    await screen.findByText('ready');
    heard();
    await userEvent.click(screen.getByText(name));
    return heard();
  };

  test('the tap is fetched before the press, so the first one is not late', async () => {
    const release = stageSound({ gameSound: 'off', interfaceSound: 'on' });
    try {
      warmed();
      renderInWorld(<Page surface="characters"><a href="/t/4">own</a></Page>, { path: '/characters', seed: signedIn, ...CUE_WORLD });
      await screen.findByText('own');
      await waitFor(() => expect(warmed()).toContain('link'));
      expect(heard()).not.toContain('link');
    } finally { release(); }
  });

  test('the column that hears the tap is no tab stop: Tab goes past it to its link', async () => {
    renderInWorld(<Page surface="characters" menu={false}><a href="/t/4">own</a></Page>, { path: '/characters', seed: signedIn });
    const link = await screen.findByText('own');
    await userEvent.tab();
    expect(link).toHaveFocus();
  });

  test('a link whose own handler prevents the default, as the router\'s does, still taps', async () => {
    expect(await pressed(<a href="/t/4" onClick={(e) => e.preventDefault()}>own</a>, 'own')).toEqual(['link']);
  });

  test('a link that says it is disabled itself taps nothing', async () => {
    expect(await pressed(<a href="/t/4" aria-disabled="true">own</a>, 'own')).toEqual([]);
  });

  test('aria-disabled="false" disables nothing', async () => {
    expect(await pressed(<div aria-disabled="false"><a href="/t/4">own</a></div>, 'own')).toEqual(['link']);
  });

  test('a link that carries data-kb-cue itself taps nothing', async () => {
    expect(await pressed(<a href="/t/4" data-kb-cue="">own</a>, 'own')).toEqual([]);
  });

  test('a link with no address on this site taps nothing', async () => {
    expect(await pressed(<a href="mailto:a@example.com">mail</a>, 'mail')).toEqual([]);
  });

  test('marks above the column do not count', async () => {
    expect(await pressed(<a href="/t/4">own</a>, 'own', (page) => <div aria-disabled="true" data-kb-cue="">{page}</div>)).toEqual(['link']);
  });

  test('a link around the page is not one inside the column', async () => {
    expect(await pressed(<p>words</p>, 'words', (page) => <a href="/t/4">{page}</a>)).toEqual([]);
  });

  test('a link drawn outside the column by a portal is not one inside it', async () => {
    expect(await pressed(<>{createPortal(<a href="/t/4">away</a>, document.body)}</>, 'away')).toEqual([]);
  });

  test('a GlassButton and a tab drawn as links carry data-kb-cue, disabled or not', async () => {
    renderInWorld(
      <Page surface="characters">
        <GlassButton to="/log">button</GlassButton>
        <GlassButton to="/log" disabled>dead button</GlassButton>
        <Tabs as="nav" label="Rows" current={null} items={[{ id: 'a', label: 'tab', to: '/log' }, { id: 'b', label: 'dead tab', to: '/log', disabled: true }]} />
      </Page>,
      { path: '/characters', seed: signedIn },
    );
    await screen.findByText('button');
    for (const name of ['button', 'dead button', 'tab', 'dead tab']) expect(screen.getByText(name).closest('a'), name).toHaveAttribute('data-kb-cue', '');
  });
});
