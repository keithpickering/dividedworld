/**
 * A link's own wait, past the plan's acceptance (link-wait.acceptance.test.tsx): the flag dark, a silent re-read, the caller's ref, a
 * screen held as it leaves, when the form is read, and each part of the engine that turns the marks on.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useContext, useState, type ReactNode, type Ref } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { Toasts } from './alerts/Toasts.tsx';
import { PlayProvider } from './cards/play.tsx';
import { KayfaProvider, type Kayfa } from './context.tsx';
import { Hud } from './frame/Hud.tsx';
import { Overlay } from './glass/Overlay.tsx';
import { Page } from './glass/Page.tsx';
import { Link, RouterHold, RouterProvider, usePendingFrom, useRouterInternals } from './router.tsx';
import { Routes, type Route } from './routes.tsx';
import { buildWorld, renderIn, testGlass } from './test-world.tsx';
import { GlassWaits } from './wait.ts';

const where = vi.hoisted(() => ({ value: 'dev' as 'dev' | 'deployed' }));
vi.mock('./where.ts', () => ({ get WHERE() { return where.value; } }));
/* Each draw of a `Link` asks `useShown` once, so its calls count the draws. */
const draws = vi.hoisted(() => ({ links: 0 }));
vi.mock('./wait.ts', async (original) => {
  const real = await original<typeof import('./wait.ts')>();
  return { ...real, useShown: (...args: Parameters<typeof real.useShown>) => { draws.links += 1; return real.useShown(...args); } };
});
/* A toast's own links leave with it when pressed, so what the list turns on is read by a stand-in drawn inside each toast. */
vi.mock('./alerts/AlertIcon.tsx', () => ({ AlertIcon: () => <span data-testid="in-toast">{String(useContext(GlassWaits))}</span> }));

const kayfa = { ui: { copy: { siteName: 'Test Board' } } } as unknown as Kayfa;

beforeEach(() => { localStorage.clear(); where.value = 'dev'; vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'] }); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const link = (name: string | RegExp) => screen.getByRole('link', { name });
const press = (name: string | RegExp) => act(async () => { fireEvent.click(link(name)); });

/** Routes whose other addresses load until `land` is called. */
function routesOf(home: () => ReactNode) {
  const loads: ((doc: unknown) => void)[] = [];
  const load = () => new Promise<unknown>((resolve) => { loads.push(resolve); });
  const routes: Route[] = [
    { path: '/', render: home },
    ...['/t/:id', '/sign-in', '/alerts'].map((path): Route => ({ path, load, key: () => path, render: () => <p>there</p> })),
  ];
  return { routes, loads, land: () => act(async () => { loads.at(-1)!('doc'); }) };
}

function mount(children: ReactNode) {
  const at = routesOf(() => null);
  window.history.replaceState(null, '', '/');
  render(<KayfaProvider value={kayfa}><RouterProvider><GlassWaits value={true}>{children}</GlassWaits><Routes routes={at.routes} /></RouterProvider></KayfaProvider>);
  return at;
}

test('dark, a pressed link under GlassWaits is never marked', async () => {
  where.value = 'deployed';
  mount(<Link to="/t/a" style={{ display: 'block' }}>First</Link>);
  await press('First');
  await tick(150);
  expect(link('First')).not.toHaveAttribute('data-kb-pending');
  expect(link('First')).not.toHaveAttribute('data-kb-waiting');
  expect(link('First').querySelector('.kb-wait-line')).toBeNull();
});

test('a silent re-read of the shown page marks no link', async () => {
  function Again() {
    const { retry } = useRouterInternals();
    return <button type="button" onClick={retry}>again</button>;
  }
  const at = routesOf(() => null);
  window.history.replaceState(null, '', '/t/a');
  render(<KayfaProvider value={kayfa}><RouterProvider><GlassWaits value={true}><Link to="/t/a">First</Link><Again /></GlassWaits><Routes routes={at.routes} /></RouterProvider></KayfaProvider>);
  await at.land();
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'again' })); });
  expect(at.loads).toHaveLength(2);
  await tick(150);
  expect(link('First')).not.toHaveAttribute('data-kb-pending');
  expect(link('First')).not.toHaveAttribute('data-kb-waiting');
});

test('the caller keeps its ref, given the anchor once and told when it goes', async () => {
  const seen: (HTMLAnchorElement | null)[] = [];
  const fn = (node: HTMLAnchorElement | null) => { seen.push(node); };
  const object: { current: HTMLAnchorElement | null } = { current: null };
  const at = mount(<><Link to="/t/a" ref={fn} style={{ display: 'block' }}>First</Link><Link to="/t/b" ref={object as Ref<HTMLAnchorElement>}>Second</Link></>);
  await press('First');
  await tick(150);
  expect(link('First')).toHaveAttribute('data-kb-waiting', 'box');
  await at.land();
  expect(seen).toEqual([link('First')]);
  expect(object.current).toBe(link('Second'));
  cleanup();
  expect(seen.at(-1)).toBeNull();
  expect(object.current).toBeNull();
});

test('a cleanup the caller\'s ref returns is run when the link goes', () => {
  const clean = vi.fn();
  mount(<Link to="/t/a" ref={() => clean}>First</Link>);
  expect(clean).not.toHaveBeenCalled();
  cleanup();
  expect(clean).toHaveBeenCalledTimes(1);
});

test('the form is read as the wait shows, not at the press', async () => {
  function Restyled() {
    const [wide, setWide] = useState(false);
    return <><Link to="/t/a" style={wide ? { display: 'block' } : undefined}>First</Link><button type="button" onClick={() => setWide(true)}>widen</button></>;
  }
  mount(<Restyled />);
  await press('First');
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'widen' })); });
  await tick(150);
  expect(link('First')).toHaveAttribute('data-kb-waiting', 'box');
});

test('the form is read again as each later wait shows', async () => {
  function Restyled() {
    const [wide, setWide] = useState(false);
    return <><Link to="/t/a" style={wide ? { display: 'block' } : undefined}>First</Link><button type="button" onClick={() => setWide(true)}>widen</button></>;
  }
  const at = mount(<Restyled />);
  await press('First');
  await tick(150);
  expect(link('First')).toHaveAttribute('data-kb-waiting', 'text');
  await at.land();
  await act(async () => { window.history.replaceState(null, '', '/'); window.dispatchEvent(new PopStateEvent('popstate')); });
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'widen' })); });
  await press('First');
  await tick(150);
  expect(link('First')).toHaveAttribute('data-kb-waiting', 'box');
  expect(link('First').querySelector('.kb-wait-line')).not.toBeNull();
});

describe('a screen held as it leaves', () => {
  /** A link inside a RouterHold that `hold` closes, with another screen's own GlassWaits inside it, as a held Page has. */
  function held() {
    function Leaving() {
      const [hold, setHold] = useState(false);
      return (
        <>
          <RouterHold held={hold}><GlassWaits value={true}><Link to="/t/a" style={{ display: 'block' }}>First</Link></GlassWaits></RouterHold>
          <button type="button" onClick={() => setHold(true)}>hold</button>
        </>
      );
    }
    const at = mount(<Leaving />);
    return { ...at, hold: () => act(async () => { fireEvent.click(screen.getByRole('button', { name: 'hold' })); }) };
  }
  const unmarked = () => {
    expect(link('First')).not.toHaveAttribute('data-kb-pending');
    expect(link('First')).not.toHaveAttribute('data-kb-waiting');
    expect(link('First').querySelector('.kb-wait-line')).toBeNull();
  };

  test('never shows a mark for a load that lands before it would have shown', async () => {
    const at = held();
    await press('First');
    await tick(50);
    await at.hold();
    await at.land();
    await tick(500);
    unmarked();
  });

  test('loses a mark it was showing, and is not remounted', async () => {
    const at = held();
    await press('First');
    await tick(150);
    const anchor = link('First');
    expect(anchor).toHaveAttribute('data-kb-waiting', 'box');
    await at.hold();
    await at.land();
    unmarked();
    expect(link('First')).toBe(anchor);
  });

  test('loses it where the hold that closes is further out, and one inside it is open', async () => {
    function Nested() {
      const [hold, setHold] = useState(false);
      return (
        <>
          <RouterHold held={hold}><RouterHold held={false}><Link to="/t/a" style={{ display: 'block' }}>First</Link></RouterHold></RouterHold>
          <button type="button" onClick={() => setHold(true)}>hold</button>
        </>
      );
    }
    mount(<Nested />);
    await press('First');
    await tick(150);
    expect(link('First')).toHaveAttribute('data-kb-waiting', 'box');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'hold' })); });
    unmarked();
  });

  test('a control that draws its own wait is told it is over, and dark is told of it until the screen is gone', async () => {
    function Own() { return <output>{String(usePendingFrom('own'))}</output>; }
    for (const at of ['dev', 'deployed'] as const) {
      where.value = at;
      function Leaving() {
        const [hold, setHold] = useState(false);
        return <><RouterHold held={hold}><Link to="/t/a" source="own">First</Link><Own /></RouterHold><button type="button" onClick={() => setHold(true)}>hold</button></>;
      }
      mount(<Leaving />);
      expect(screen.getByRole('status')).toHaveTextContent('false');
      await press('First');
      expect(screen.getByRole('status')).toHaveTextContent('true');
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'hold' })); });
      expect(screen.getByRole('status')).toHaveTextContent(at === 'dev' ? 'false' : 'true');
      cleanup();
    }
  });

  test('draws none of its links at rest again', async () => {
    /* Made once, as a leaving tree's children are: a draw is then the link's own. */
    const links = <><Link to="/t/a">First</Link><Link to="/t/b">Second</Link></>;
    function Leaving() {
      const [hold, setHold] = useState(false);
      return <><RouterHold held={hold}>{links}</RouterHold><button type="button" onClick={() => setHold(true)}>hold</button></>;
    }
    mount(<Leaving />);
    expect(draws.links).toBeGreaterThanOrEqual(2);
    draws.links = 0;
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'hold' })); });
    expect(draws.links).toBe(0);
  });
});

describe('the parts that turn the marks on', () => {
  async function marked(name: string | RegExp, form: string) {
    await press(name);
    await tick(150);
    expect(link(name)).toHaveAttribute('data-kb-waiting', form);
  }
  function world(home: () => ReactNode, signedIn = false) {
    const fake = buildWorld();
    if (signedIn) fake.signInAs(fake.seed.account('me'));
    const at = routesOf(home);
    renderIn(fake, <Routes routes={at.routes} />, { glass: testGlass });
  }

  test('a glass page', async () => {
    world(() => <Page surface="settings" menu={false}><Link to="/t/a">Go</Link></Page>);
    await marked('Go', 'text');
  });

  test('an overlay', async () => {
    world(() => <Overlay surface="react" title="Title" onClose={() => undefined}><Link to="/t/a">Go</Link></Overlay>);
    await marked('Go', 'text');
  });

  test('the HUD, and a GlassButton link draws its own', async () => {
    world(() => <PlayProvider><Hud /></PlayProvider>);
    await tick(0);
    await marked('Sign in', 'own');
  });

  test('the HUD\'s Alerts link draws its own', async () => {
    world(() => <PlayProvider><Hud /></PlayProvider>, true);
    await tick(0);
    await marked(/^Alerts/u, 'own');
  });

  test('the toasts\' list', () => {
    const value = { api: {}, instance: { cards: [] }, ui: { glass: testGlass, copy: {} }, chance: { next: () => 0 }, settings: {} } as unknown as Kayfa;
    render(<KayfaProvider value={value}><RouterProvider><Toasts arrivals={[]} hold={false} notices={[{ id: 'n', outcome: 'didNot', line: 'No.', detail: '' }]} /></RouterProvider></KayfaProvider>);
    expect(screen.getByTestId('in-toast')).toHaveTextContent('true');
  });
});
