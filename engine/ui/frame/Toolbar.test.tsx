import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { KayfaProvider, type Kayfa } from '../context.tsx';
import type { Location, Navigation } from '../router.tsx';
import { takeSplashLanding } from './splash/handoff.ts';
import { SPLASH_BOARD_KEY } from './splash/stored.ts';
import { Toolbar } from './Toolbar.tsx';

/* The router's signals and verbs the toolbar uses, held here so a test moves them and sees what was called. */
const nav: { value: Navigation } = { value: { pending: null, tracking: 0, outcome: null, track: (p) => p } };
const place: { value: Location } = { value: { path: '/', query: new URLSearchParams(), hash: '', popped: false, state: null } };
const stop = vi.fn();
const retry = vi.fn();
const navigate = vi.fn();
const who: { account: string | null } = { account: null };
vi.mock('../player.tsx', async (orig) => ({
  ...(await orig<typeof import('../player.tsx')>()),
  usePlayerIfAny: () => (who.account === null ? null : { session: { account: who.account } }),
}));
vi.mock('../router.tsx', async (orig) => ({
  ...(await orig<typeof import('../router.tsx')>()),
  useNavigation: () => nav.value,
  useLocation: () => place.value,
  useStop: () => stop,
  useNavigate: () => navigate,
  useRouterInternals: () => ({ retry }),
}));

const THREAD = '3f2a9c1e-5b7d-4e8f-9a0b-1c2d3e4f5a6b';
const pending = (to: string, silent = false): Navigation => ({ pending: { to, startedAt: 0, source: null, silent }, tracking: 0, outcome: null, track: (p) => p });
const tracked: Navigation = { pending: null, tracking: 1, outcome: null, track: (p) => p };
const idle: Navigation = { pending: null, tracking: 0, outcome: { seq: 1, kind: 'landed' }, track: (p) => p };
const where = (path: string): Location => ({ path, query: new URLSearchParams(), hash: '', popped: false, state: null });

const kayfa = { ui: {} } as unknown as Kayfa;
const view = () => render(<KayfaProvider value={kayfa}><Toolbar /></KayfaProvider>);
const move = (r: ReturnType<typeof view>, navigation: Navigation, path = place.value.path) => {
  nav.value = navigation;
  place.value = where(path);
  r.rerender(<KayfaProvider value={kayfa}><Toolbar /></KayfaProvider>);
};
const button = (name: string) => screen.getByRole('button', { name });
/* Finds a button even where the layout hides it (the role queries leave a display: none one out). */
const raw = (name: string) => document.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`)!;

beforeEach(() => {
  takeSplashLanding();
  who.account = null;
  localStorage.clear();
  nav.value = idle;
  place.value = where('/');
  stop.mockClear(); retry.mockClear(); navigate.mockClear();
  vi.stubGlobal('location', { protocol: 'https:', host: 'dw.example', pathname: '/', search: '' });
  vi.stubGlobal('navigation', undefined);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('the toolbar', () => {
  test('a toolbar group named Browser holds the six buttons, each named', () => {
    view();
    const group = screen.getByRole('toolbar', { name: 'Browser' });
    for (const name of ['Back', 'Forward', 'Stop', 'Refresh', 'Home', 'Search']) {
      expect(group.contains(button(name))).toBe(true);
    }
  });

  test('Stop is enabled only while a click is opening a page', () => {
    const r = view();
    expect((button('Stop') as HTMLButtonElement).disabled).toBe(true);
    move(r, pending('/b/general'));
    expect((button('Stop') as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(button('Stop'));
    expect(stop).toHaveBeenCalledTimes(1);
    move(r, tracked);
    expect((button('Stop') as HTMLButtonElement).disabled).toBe(true);
    move(r, pending('/b/general', true));
    expect((button('Stop') as HTMLButtonElement).disabled).toBe(true);
    move(r, idle);
    expect((button('Stop') as HTMLButtonElement).disabled).toBe(true);
  });

  test('Refresh retries, Home and Search navigate', () => {
    view();
    fireEvent.click(button('Refresh'));
    expect(retry).toHaveBeenCalledTimes(1);
    fireEvent.click(button('Home'));
    expect(navigate).toHaveBeenLastCalledWith('/');
    fireEvent.click(button('Search'));
    expect(navigate).toHaveBeenLastCalledWith('/search');
  });

  test('Back and Forward follow the navigation entries where they are known, and stay enabled where not', () => {
    const entries = { canGoBack: false, canGoForward: true };
    vi.stubGlobal('navigation', entries);
    const back = vi.spyOn(history, 'back').mockImplementation(() => undefined);
    const forward = vi.spyOn(history, 'forward').mockImplementation(() => undefined);
    const r = view();
    expect((button('Back') as HTMLButtonElement).disabled).toBe(true);
    expect((button('Forward') as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(button('Forward'));
    expect(forward).toHaveBeenCalledTimes(1);
    /* Read again on the router's location change. */
    entries.canGoBack = true; entries.canGoForward = false;
    move(r, idle, '/b/general');
    expect((button('Back') as HTMLButtonElement).disabled).toBe(false);
    expect((button('Forward') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(button('Back'));
    expect(back).toHaveBeenCalledTimes(1);
    vi.stubGlobal('navigation', undefined);
    move(r, idle, '/b/other');
    expect((button('Back') as HTMLButtonElement).disabled).toBe(false);
    expect((button('Forward') as HTMLButtonElement).disabled).toBe(false);
    back.mockRestore(); forward.mockRestore();
  });

  test('one tab stop; arrows and Home and End move focus, skipping a disabled button', () => {
    const r = view();
    const buttons = ['Back', 'Forward', 'Stop', 'Refresh', 'Home', 'Search'].map(button) as HTMLButtonElement[];
    expect(buttons.filter((b) => b.tabIndex === 0)).toHaveLength(1);
    buttons[0]!.focus();
    fireEvent.keyDown(buttons[0]!, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(buttons[1]);
    /* Stop is disabled at rest: Right from Forward lands on Refresh. */
    fireEvent.keyDown(buttons[1]!, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(buttons[3]);
    fireEvent.keyDown(buttons[3]!, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(buttons[1]);
    fireEvent.keyDown(buttons[1]!, { key: 'End' });
    expect(document.activeElement).toBe(buttons[5]);
    fireEvent.keyDown(buttons[5]!, { key: 'Home' });
    expect(document.activeElement).toBe(buttons[0]);
    expect(buttons.filter((b) => b.tabIndex === 0)).toHaveLength(1);
    expect(buttons[0]!.tabIndex).toBe(0);
    move(r, pending('/b/general'));
    buttons[1]!.focus();
    fireEvent.keyDown(buttons[1]!, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(buttons[2]);
  });

  test('the status words: Opening, Waiting and Done, with the host and a UUID path shortened', () => {
    const r = view();
    const words = () => document.querySelector('.kb-tb-status-text')!;
    expect(words().textContent).toBe('Done');
    expect(words().getAttribute('aria-hidden')).toBe('true');
    move(r, pending(`/t/${THREAD}?page=2#p5`));
    expect(words().textContent).toBe('Opening page https://dw.example/t/3f2a9c1e…');
    move(r, pending('/b/general'));
    expect(words().textContent).toBe('Opening page https://dw.example/b/general…');
    move(r, tracked, `/t/${THREAD}`);
    expect(words().textContent).toBe('Waiting for https://dw.example/t/3f2a9c1e…');
    move(r, tracked, '/b/general');
    expect(words().textContent).toBe('Waiting for https://dw.example/b/general…');
  });

  test('the meter and its polite Page loaded status are the old ones', () => {
    view();
    const bar = screen.getByRole('progressbar', { name: 'Loading the page' });
    expect(bar.className).toBe('kb-meter');
    expect(bar.querySelector('.kb-meter-fill')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('');
  });

  test('the zone says Internet, and Working Offline after an offline event', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    view();
    const zone = () => document.querySelector('.kb-tb-zone')!.textContent;
    expect(zone()).toBe('Internet');
    act(() => { window.dispatchEvent(new Event('offline')); });
    expect(zone()).toBe('Working Offline');
    act(() => { window.dispatchEvent(new Event('online')); });
    expect(zone()).toBe('Internet');
  });

  test('a button the width hides is skipped by the arrows and never the tab stop', () => {
    const r = view();
    const forward = raw('Forward');
    forward.style.display = 'none';
    r.rerender(<KayfaProvider value={kayfa}><Toolbar /></KayfaProvider>);
    const back = button('Back') as HTMLButtonElement;
    back.focus();
    fireEvent.keyDown(back, { key: 'ArrowRight' });
    /* Forward is hidden and Stop is disabled at rest, so Refresh is next. */
    expect(document.activeElement).toBe(raw('Refresh'));
    /* Back disabled and Forward hidden: the one tab stop is a shown, enabled button. */
    vi.stubGlobal('navigation', { canGoBack: false, canGoForward: true });
    r.rerender(<KayfaProvider value={kayfa}><Toolbar /></KayfaProvider>);
    const stops = ['Back', 'Forward', 'Stop', 'Refresh', 'Home', 'Search'].map(raw).filter((b) => b.tabIndex === 0);
    expect(stops).toHaveLength(1);
    expect(stops[0]).toBe(raw('Refresh'));
  });

  test('the Address field is named', () => {
    view();
    expect(screen.getByRole('textbox', { name: 'Address' })).toBeTruthy();
  });

  describe('the status pane shows the address of a link under the pointer or focus', () => {
    const status = () => document.querySelector('.kb-tb-status-text')!.textContent;
    const page = (html: string) => {
      const el = document.createElement('div');
      el.className = 'kb-page';
      el.innerHTML = html;
      document.body.append(el);
      return el;
    };
    afterEach(() => { document.querySelectorAll('.kb-page').forEach((n) => n.remove()); vi.useRealTimers(); });
    const links = `<a id="in" href="https://dw.example/t/${THREAD}?page=2"><b id="inner">in</b></a><a id="out" href="https://other.example/x?y=1">out</a>`;

    test('hover shows a link on this host with its path shortened, and leaving restores Done', () => {
      view(); page(links);
      fireEvent.pointerOver(document.getElementById('in')!);
      expect(status()).toBe('https://dw.example/t/3f2a9c1e…');
      fireEvent.pointerOut(document.getElementById('in')!, { relatedTarget: document.body });
      expect(status()).toContain('Done');
    });
    test('focus shows the address too, and leaving the link restores Done', () => {
      view(); page(links);
      fireEvent.focusIn(document.getElementById('in')!);
      expect(status()).toBe('https://dw.example/t/3f2a9c1e…');
      fireEvent.focusOut(document.getElementById('in')!, { relatedTarget: null });
      expect(status()).toContain('Done');
    });
    test('a link off this host shows its full address', () => {
      view(); page(links);
      fireEvent.pointerOver(document.getElementById('out')!);
      expect(status()).toBe('https://other.example/x?y=1');
    });
    test('moving between elements inside one link keeps the address', () => {
      view(); page(links);
      fireEvent.pointerOver(document.getElementById('inner')!);
      expect(status()).toBe('https://dw.example/t/3f2a9c1e…');
      fireEvent.pointerOut(document.getElementById('inner')!, { relatedTarget: document.getElementById('in') });
      expect(status()).toBe('https://dw.example/t/3f2a9c1e…');
    });
    test('an SVG link inside the page is not an address to show', () => {
      view(); page('<svg><a id="svg-a" href="https://dw.example/z"><text>t</text></a></svg>');
      /* jsdom's SVG anchor has no href; a browser's is an SVGAnimatedString, which would print as "[object SVGAnimatedString]". */
      Object.defineProperty(document.getElementById('svg-a')!, 'href', { value: { baseVal: 'https://dw.example/z' } });
      expect(() => fireEvent.pointerOver(document.getElementById('svg-a')!)).not.toThrow();
      expect(status()).toBe('Done');
      fireEvent.focusIn(document.getElementById('svg-a')!);
      expect(status()).toBe('Done');
    });
    test('a pointerout with no relatedTarget (the pointer left the window) clears the hover', () => {
      view(); page(links);
      fireEvent.pointerOver(document.getElementById('in')!);
      expect(status()).toBe('https://dw.example/t/3f2a9c1e…');
      fireEvent.pointerOut(document.getElementById('in')!, { relatedTarget: null });
      expect(status()).toContain('Done');
    });
    test('unmounting removes every document listener it added, and a later hover is harmless', () => {
      const added = vi.spyOn(document, 'addEventListener');
      const removed = vi.spyOn(document, 'removeEventListener');
      const r = view(); page(links);
      const mine = added.mock.calls.filter(([type]) => ['pointerover', 'pointerout', 'focusin', 'focusout'].includes(type));
      expect(mine.length).toBe(4);
      r.unmount();
      for (const [type, fn] of mine) expect(removed).toHaveBeenCalledWith(type, fn);
      expect(() => fireEvent.pointerOver(document.getElementById('in')!)).not.toThrow();
      expect(document.querySelector('.kb-tb-status-text')).toBeNull();
      added.mockRestore(); removed.mockRestore();
    });
    test('a link outside the page is not shown', () => {
      view(); page('');
      const a = document.createElement('a');
      a.href = 'https://dw.example/b/general';
      document.body.append(a);
      fireEvent.pointerOver(a);
      expect(status()).toContain('Done');
      a.remove();
    });
    test('a pending load is not replaced by a hover, and the hover is back when the load ends', () => {
      const r = view(); page(links);
      move(r, pending('/b/general'));
      fireEvent.pointerOver(document.getElementById('in')!);
      expect(status()).toBe('Opening page https://dw.example/b/general…');
      move(r, idle);
      expect(status()).toBe('https://dw.example/t/3f2a9c1e…');
    });
    test('the address is dropped when the route changes, since the link is gone and no leave event comes', () => {
      const r = view(); page(links);
      fireEvent.pointerOver(document.getElementById('in')!);
      expect(status()).toBe('https://dw.example/t/3f2a9c1e…');
      move(r, idle, '/b/general');
      expect(status()).toContain('Done');
    });
    test('the pointer leaving a link leaves the focused one showing, and the pointer wins while it is over one', () => {
      view(); page(links);
      fireEvent.focusIn(document.getElementById('in')!);
      fireEvent.pointerOver(document.getElementById('out')!);
      expect(status()).toBe('https://other.example/x?y=1');
      fireEvent.pointerOut(document.getElementById('out')!, { relatedTarget: document.body });
      expect(status()).toBe('https://dw.example/t/3f2a9c1e…');
      fireEvent.focusOut(document.getElementById('in')!, { relatedTarget: null });
      expect(status()).toContain('Done');
    });
    test('the refusal notice outranks a hover', () => {
      vi.useFakeTimers();
      view(); page(links);
      const input = screen.getByRole('textbox', { name: 'Address' });
      fireEvent.change(input, { target: { value: 'https://other.example/' } });
      fireEvent.submit(input.closest('form')!);
      fireEvent.pointerOver(document.getElementById('in')!);
      expect(status()).toBe('Only dw.example can be opened here');
    });
  });

  describe('the Address in the toolbar', () => {
    const status = () => document.querySelector('.kb-tb-status-text')!.textContent;
    const refuseOne = () => {
      const input = screen.getByRole('textbox', { name: 'Address' });
      fireEvent.change(input, { target: { value: 'https://other.example/' } });
      fireEvent.submit(input.closest('form')!);
    };
    afterEach(() => { vi.useRealTimers(); });

    test('a refused address says why in the status pane for four seconds, then Done returns', () => {
      vi.useFakeTimers();
      view(); refuseOne();
      expect(status()).toBe('Only dw.example can be opened here');
      act(() => { vi.advanceTimersByTime(3999); });
      expect(status()).toBe('Only dw.example can be opened here');
      act(() => { vi.advanceTimersByTime(2); });
      expect(status()).toContain('Done');
    });
    test('the polite status says the refusal too, then empties', () => {
      vi.useFakeTimers();
      view(); refuseOne();
      const live = () => screen.getByRole('status').textContent;
      expect(live()).toBe('Only dw.example can be opened here');
      act(() => { vi.advanceTimersByTime(4001); });
      expect(live()).toBe('');
    });
    test('a load in progress outranks the message', () => {
      const r = view(); refuseOne();
      move(r, pending(`/t/${THREAD}`));
      expect(status()).toMatch(/^Opening page/);
    });
    test('Go submits the Address form', () => {
      view();
      const input = screen.getByRole('textbox', { name: 'Address' });
      fireEvent.change(input, { target: { value: '/search' } });
      fireEvent.click(button('Go'));
      expect(navigate).toHaveBeenCalledWith('/search');
    });
    test('a landed page is pushed to the recent pages, once per outcome', () => {
      const m = new Map<string, string>();
      vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) });
      const r = view();
      move(r, { ...idle, outcome: { seq: 2, kind: 'landed' } }, '/b/general');
      move(r, { ...idle, outcome: { seq: 2, kind: 'landed' } }, '/b/general');
      move(r, { ...idle, outcome: { seq: 3, kind: 'failed' } }, '/b/other');
      expect(JSON.parse(m.get('kb-recent')!)).toEqual(['/b/general', '/']);
    });
  });
});

describe('the roving index follows the DOM', () => {
  test('with Full Screen unsupported, Search is reachable by arrows and can be the tab stop', () => {
    Object.defineProperty(document, 'fullscreenEnabled', { value: false, configurable: true });
    view();
    const search = button('Search');
    const group = screen.getByRole('toolbar', { name: 'Browser' });
    const home = button('Home');
    act(() => home.focus());
    fireEvent.keyDown(home, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(search);
    expect(search.tabIndex).toBe(0);
    expect(Array.from(group.querySelectorAll('button')).filter((b) => b.tabIndex === 0)).toEqual([search]);
  });
});

describe('the Full Screen button', () => {
  let element: Element | null = null;
  const request = vi.fn(async () => {});
  const exit = vi.fn(async () => {});
  const change = (to: Element | null) => act(() => {
    element = to;
    document.dispatchEvent(new Event('fullscreenchange'));
  });
  beforeEach(() => {
    element = null;
    Object.defineProperty(document, 'fullscreenEnabled', { value: true, configurable: true });
    Object.defineProperty(document, 'fullscreenElement', { get: () => element, configurable: true });
    Object.defineProperty(document.documentElement, 'requestFullscreen', {
      value: request, configurable: true,
    });
    Object.defineProperty(document, 'exitFullscreen', { value: exit, configurable: true });
  });
  afterEach(() => { Object.defineProperty(document, 'fullscreenEnabled', { value: false, configurable: true }); });

  test('is not drawn where full screen is unsupported', () => {
    Object.defineProperty(document, 'fullscreenEnabled', { value: false, configurable: true });
    view();
    expect(raw('Full Screen')).toBeNull();
  });

  test('sits after Home in the Browser group, and the label flips on fullscreenchange', () => {
    view();
    const group = screen.getByRole('toolbar', { name: 'Browser' });
    const names = Array.from(group.querySelectorAll('button')).map((b) => b.getAttribute('aria-label'));
    expect(names).toEqual(['Back', 'Forward', 'Stop', 'Refresh', 'Home', 'Full Screen', 'Search']);
    act(() => { element = document.documentElement; document.dispatchEvent(new Event('fullscreenchange')); });
    expect(raw('Exit Full Screen')).not.toBeNull();
    expect(raw('Full Screen')).toBeNull();
  });

  test('pressing it requests full screen, flips on the change, and pressing again exits', async () => {
    view();
    fireEvent.click(button('Full Screen'));
    await act(async () => { await Promise.resolve(); });
    expect(request).toHaveBeenCalledTimes(1);
    change(document.documentElement);
    fireEvent.click(button('Exit Full Screen'));
    await act(async () => { await Promise.resolve(); });
    expect(exit).toHaveBeenCalledTimes(1);
    change(null);
    expect(raw('Full Screen')).not.toBeNull();
  });
});

describe('the splash flag', () => {
  test('a toolbar mounted with a signed-in account writes 1, so the next first load draws the toolbar splash', () => {
    who.account = 'p1';
    view();
    expect(localStorage.getItem(SPLASH_BOARD_KEY)).toBe('1');
  });

  test('a toolbar mounted signed out writes nothing', () => {
    view();
    expect(localStorage.getItem(SPLASH_BOARD_KEY)).toBeNull();
  });

  test('blocked storage does not break the toolbar', () => {
    who.account = 'p1';
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } });
    expect(() => view()).not.toThrow();
  });
});

describe('the phone toolbar slides away', () => {
  let phone = true;
  let change: (() => void) | null = null;
  const bar = () => document.querySelector<HTMLElement>('.kb-tb')!;
  const hidden = () => bar().hasAttribute('data-kb-tb-hidden');
  const scrollTo = (y: number) => {
    Object.defineProperty(window, 'scrollY', { value: y, configurable: true });
    act(() => { window.dispatchEvent(new Event('scroll')); });
  };
  beforeEach(() => {
    phone = true; change = null;
    document.documentElement.style.setProperty('--kb-toolbar-height', '30px');
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
    vi.stubGlobal('matchMedia', (q: string) => ({
      get matches() { return q === '(max-width: 560px)' ? phone : false; },
      addEventListener: (_: string, fn: () => void) => { change = fn; },
      removeEventListener: () => { change = null; },
    }));
  });
  afterEach(() => { document.documentElement.style.removeProperty('--kb-toolbar-height'); });

  test('hidden after a scroll down past its height', () => {
    view();
    scrollTo(10);
    expect(hidden()).toBe(false);
    scrollTo(100);
    expect(hidden()).toBe(true);
  });
  test('shown after a scroll up', () => {
    view();
    scrollTo(200);
    expect(hidden()).toBe(true);
    scrollTo(190);
    expect(hidden()).toBe(false);
  });
  test('shown when a load starts, and never hidden while one is out', () => {
    const r = view();
    scrollTo(200);
    expect(hidden()).toBe(true);
    move(r, pending('/t'));
    expect(hidden()).toBe(false);
    scrollTo(400);
    expect(hidden()).toBe(false);
  });
  test('never hidden at desk width', () => {
    phone = false;
    view();
    scrollTo(500);
    expect(hidden()).toBe(false);
  });
  test('going wide shows it again', () => {
    view();
    scrollTo(300);
    expect(hidden()).toBe(true);
    phone = false;
    act(() => { change?.(); });
    expect(hidden()).toBe(false);
  });
  test('focus inside keeps it shown, and moving focus in shows it', () => {
    view();
    scrollTo(300);
    expect(hidden()).toBe(true);
    act(() => { raw('Refresh').focus(); });
    expect(hidden()).toBe(false);
    scrollTo(400);
    expect(hidden()).toBe(false);
  });
  test('a short scroll down after a scroll up does not hide it again', () => {
    view();
    scrollTo(300);
    expect(hidden()).toBe(true);
    scrollTo(280);
    expect(hidden()).toBe(false);
    scrollTo(295);
    expect(hidden()).toBe(false);
  });
  test('after unmount a scroll throws nothing and changes nothing', () => {
    const r = view();
    const el = bar();
    r.unmount();
    expect(() => scrollTo(500)).not.toThrow();
    expect(el.hasAttribute('data-kb-tb-hidden')).toBe(false);
  });
});
