/**
 * Going back to the board (the web plan's glass amendment to Task 3): entering the glass keeps the
 * board's route and the post in view, and Back and Esc go to both. The place is this tab's own
 * (sessionStorage): it is never sent anywhere, a reload of a glass page still knows it, and a glass
 * page opened afresh by its address does not go back to a board from before.
 */
import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider, useLocation, useNavigate, type Location } from '../router.tsx';
import { backHref, boardPlace, forgetBoard, keepBoardPlace, postInView, rememberBoard, restoreScroll, restoringOn, returnOf, returnState, useBackToBoard } from './back.ts';

/** Posts at these viewport rects, read down to `scrollY`. */
function posts(rects: readonly [number, number][], scrollY = 500) {
  document.body.innerHTML = rects.map((_, i) => `<article id="post-${i + 1}"></article>`).join('');
  rects.forEach(([top, bottom], i) => {
    vi.spyOn(document.getElementById(`post-${i + 1}`)!, 'getBoundingClientRect').mockReturnValue({ top, bottom, height: bottom - top } as DOMRect);
  });
  Object.defineProperty(window, 'scrollY', { value: scrollY, configurable: true, writable: true });
}

/** How this document was reached, as the Navigation Timing entry says. */
function arrivedBy(type: 'navigate' | 'reload' | 'back_forward') {
  vi.spyOn(performance, 'getEntriesByType').mockReturnValue([{ type } as unknown as PerformanceEntry]);
}

beforeEach(() => { sessionStorage.clear(); forgetBoard(); });
afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  Object.defineProperty(window, 'scrollY', { value: 0, configurable: true, writable: true });
});

describe('the post in view', () => {
  it('is the first post whose bottom is still on screen', () => {
    posts([[-400, -10], [-5, 300], [310, 700]]);
    expect(postInView()).toBe('post-2');
  });
  it('passes over a sliver of the post above, the one just read, at the top of the view', () => {
    posts([[-149, 7], [7, 162], [162, 318]]);
    expect(postInView()).toBe('post-2');
  });
  it('measures the sliver from the foot of the window\'s fixed chrome: the post whose last 8px stand under the bars is the one just read', () => {
    document.documentElement.style.setProperty('--kb-toolbar-height', '48px');
    try {
      posts([[-149, 56], [64, 318]]);
      expect(postInView()).toBe('post-2');
    } finally { document.documentElement.style.removeProperty('--kb-toolbar-height'); }
  });
  it('is the next post when the view sits between two posts', () => {
    posts([[-400, -10], [60, 300]]);
    expect(postInView()).toBe('post-2');
  });
  it('is none at the top of the page: Back opens the route at its top', () => {
    posts([[120, 300], [310, 700]], 0);
    expect(postInView()).toBeNull();
  });
  it('is none when the next post is below the view (the reader is on what comes after the posts)', () => {
    posts([[-400, -10], [window.innerHeight + 20, window.innerHeight + 300]]);
    expect(postInView()).toBeNull();
  });
  it('is none on a page with no posts', () => {
    document.body.innerHTML = '<p>The index.</p>';
    expect(postInView()).toBeNull();
  });
});

describe('the board place', () => {
  it('keeps the route without its fragment, and the post in view', () => {
    posts([[-400, -10], [-5, 300]]);
    rememberBoard('/t/abc?page=2#post-1');
    expect(boardPlace()).toMatchObject({ href: '/t/abc?page=2', post: 'post-2' });
  });
  it('is kept in this tab, so a reloaded glass page still knows it', () => {
    posts([[0, 300]]);
    rememberBoard('/t/abc');
    expect(JSON.parse(sessionStorage.getItem('kb-glass-back')!)).toMatchObject({ href: '/t/abc', post: 'post-1' });
  });
  it('is read back from the tab after a reload, or a back or forward into the glass', () => {
    sessionStorage.setItem('kb-glass-back', JSON.stringify({ href: '/t/abc', post: 'post-3', scrollY: 900 }));
    arrivedBy('reload');
    expect(boardPlace()).toMatchObject({ href: '/t/abc', post: 'post-3' });
    arrivedBy('back_forward');
    expect(boardPlace()).toMatchObject({ href: '/t/abc', post: 'post-3' });
  });
  it('is none when the glass page was opened afresh by its address, even with a place left in the tab', () => {
    sessionStorage.setItem('kb-glass-back', JSON.stringify({ href: '/t/abc', post: 'post-3', scrollY: 900 }));
    arrivedBy('navigate');
    expect(boardPlace()).toBeNull();
  });
  it('is none when nothing was kept', () => {
    expect(boardPlace()).toBeNull();
  });
  it('ignores a stored place that is not this app\'s', () => {
    arrivedBy('reload');
    sessionStorage.setItem('kb-glass-back', JSON.stringify({ href: 'https://elsewhere.example/', post: null, scrollY: 0 }));
    expect(boardPlace()).toBeNull();
  });
  it.each(['//elsewhere.example/', '/\\elsewhere.example/', '/\t/elsewhere.example/', '/.//elsewhere.example/'])('ignores a stored place a browser would read as another site: %j', (href) => {
    arrivedBy('reload');
    sessionStorage.setItem('kb-glass-back', JSON.stringify({ href, post: null, scrollY: 0 }));
    expect(boardPlace()).toBeNull();
  });
  it('goes to the index from an address of this site whose path names another one', () => {
    posts([[0, 300]]);
    rememberBoard('//elsewhere.example/?page=2');
    expect(backHref(boardPlace())).toBe('/');
  });
  it('keeps the address of a document with no window, at its top', () => {
    rememberBoard('/t/abc', document.implementation.createHTMLDocument());
    expect(boardPlace()).toEqual({ href: '/t/abc', post: null, scrollY: 0, thread: null });
  });
  it('keeps a long address of this site', () => {
    const href = `/search?q=${'a'.repeat(900)}`;
    rememberBoard(href);
    expect(backHref(boardPlace())).toBe(href);
    forgetBoard();
    arrivedBy('reload');
    sessionStorage.setItem('kb-glass-back', JSON.stringify({ href, post: null, scrollY: 0 }));
    expect(backHref(boardPlace())).toBe(href);
  });
  it('ignores a stored place whose post is not a post id, so Back never carries it into an address', () => {
    arrivedBy('reload');
    sessionStorage.setItem('kb-glass-back', JSON.stringify({ href: '/t/abc', post: 'post-1"><img src=x>', scrollY: 0 }));
    expect(boardPlace()).toBeNull();
    expect(backHref(boardPlace())).toBe('/');
  });
  it('is forgotten once Back has used it', () => {
    posts([[0, 300]]);
    rememberBoard('/t/abc');
    forgetBoard();
    expect(boardPlace()).toBeNull();
    expect(sessionStorage.getItem('kb-glass-back')).toBeNull();
  });
});

describe('a thread\'s place', () => {
  it('keeps what the thread showed and knew of, so a return can hold what came while the reader was away', () => {
    document.body.innerHTML = '<div data-kb-thread="abc" data-kb-known="14"><article id="post-11" data-kb-seq="11"></article><article id="post-12" data-kb-seq="12"></article></div>';
    rememberBoard('/t/abc?page=1');
    expect(boardPlace()).toMatchObject({ href: '/t/abc?page=1', thread: { shown: 12, known: 14 } });
  });
  it('is none on a page that is not a thread', () => {
    document.body.innerHTML = '<article id="post-1" data-kb-seq="1"></article>';
    rememberBoard('/c/abc');
    expect(boardPlace()).toMatchObject({ thread: null });
  });
  it('is read back from the tab, and a stored one that is not two seqs is no thread', () => {
    arrivedBy('reload');
    sessionStorage.setItem('kb-glass-back', JSON.stringify({ href: '/t/abc', post: 'post-3', scrollY: 900, thread: { shown: 12, known: 14 } }));
    expect(boardPlace()).toMatchObject({ thread: { shown: 12, known: 14 } });
    sessionStorage.setItem('kb-glass-back', JSON.stringify({ href: '/t/abc', post: 'post-3', scrollY: 900, thread: { shown: '12', known: 14 } }));
    expect(boardPlace()).toBeNull();
    /* A place kept before threads kept theirs is a place with no thread. */
    sessionStorage.setItem('kb-glass-back', JSON.stringify({ href: '/t/abc', post: 'post-3', scrollY: 900 }));
    expect(boardPlace()).toMatchObject({ href: '/t/abc', thread: null });
  });
  it('travels in the history entry Back makes, and only a well-formed one is read from it', () => {
    expect(returnOf(returnState({ shown: 12, known: 14 }))).toEqual({ shown: 12, known: 14 });
    expect(returnOf(null)).toBeNull();
    expect(returnOf({ kbThreadReturn: { shown: -1, known: 14 } })).toBeNull();
    expect(returnOf({ kbThreadReturn: { shown: 12 } })).toBeNull();
  });
});

const GLASS = new Set(['/characters', '/characters/new', '/settings']);
const isGlass = (p: string) => GLASS.has(p);
const at = (href: string): Location => {
  const u = new URL(href, 'http://localhost');
  return { path: u.pathname, query: u.searchParams, hash: u.hash.replace(/^#/, ''), popped: false, state: null };
};

describe('the place, kept by every move into the glass and forgotten by every move out', () => {
  const move = keepBoardPlace(isGlass);
  it('a move from a board into the glass keeps the board\'s route and the post in view, measured while the board is drawn', () => {
    posts([[-400, -10], [-5, 300]]);
    move(at('/t/abc?page=2#post-1'), at('/characters/new'));
    expect(boardPlace()).toMatchObject({ href: '/t/abc?page=2', post: 'post-2' });
  });
  it('a move from the glass to a board forgets it, however it was made', () => {
    posts([[0, 300]]);
    move(at('/t/abc'), at('/characters'));
    move(at('/characters'), at('/'));
    expect(boardPlace()).toBeNull();
    expect(sessionStorage.getItem('kb-glass-back')).toBeNull();
  });
  it('a move within the glass, or within the board, leaves it as it is', () => {
    posts([[0, 300]]);
    move(at('/t/abc'), at('/characters'));
    move(at('/characters'), at('/settings'));
    expect(boardPlace()).toMatchObject({ href: '/t/abc' });
    forgetBoard();
    rememberBoard('/t/abc');
    move(at('/t/abc'), at('/b/general'));
    expect(boardPlace()).toMatchObject({ href: '/t/abc' });
  });
  it('a document opened on a board forgets a place left in the tab; one opened on a glass page leaves it to boardPlace', () => {
    arrivedBy('reload');
    const stored = JSON.stringify({ href: '/t/abc', post: 'post-3', scrollY: 900, thread: null });
    sessionStorage.setItem('kb-glass-back', stored);
    move(null, at('/settings'));
    expect(sessionStorage.getItem('kb-glass-back')).toBe(stored);
    move(null, at('/b/general'));
    expect(sessionStorage.getItem('kb-glass-back')).toBeNull();
  });
});

describe('Back, with the rule in the router', () => {
  let go: ReturnType<typeof useNavigate>;
  let back: () => void;
  function Screen() {
    const { path } = useLocation();
    go = useNavigate();
    back = useBackToBoard();
    /* A thread draws its posts; scrolled down, its second post is the one in view. */
    return path.startsWith('/t/') ? <div data-kb-thread={path} data-kb-known="2"><article id="post-1" data-kb-seq="1" /><article id="post-2" data-kb-seq="2" /></div> : <p>{path}</p>;
  }
  const mount = (path: string) => {
    window.history.replaceState(null, '', path);
    return render(<RouterProvider onMove={keepBoardPlace(isGlass)}><Screen /></RouterProvider>);
  };
  const scrolled = () => {
    Object.defineProperty(window, 'scrollY', { value: 500, configurable: true, writable: true });
    vi.spyOn(document.getElementById('post-1')!, 'getBoundingClientRect').mockReturnValue({ top: -400, bottom: -10 } as DOMRect);
    vi.spyOn(document.getElementById('post-2')!, 'getBoundingClientRect').mockReturnValue({ top: -5, bottom: 300 } as DOMRect);
  };

  it('forgets the board on a crumb out, and lands on the one the glass was last entered from by a link that keeps nothing itself', () => {
    const first = mount('/t/A');
    act(() => go('/characters'));
    act(() => go('/'));
    /*
     * The crumb out forgot /t/A, which re-entering would overwrite anyway; a glass page reloaded
     * now, with no move into the glass, shows whether it was forgotten: Back is the index.
     */
    first.unmount();
    arrivedBy('reload');
    mount('/settings');
    act(() => back());
    expect(window.location.pathname + window.location.hash).toBe('/');
    act(() => go('/t/B'));
    scrolled();
    act(() => go('/characters/new'));
    act(() => back());
    expect(window.location.pathname + window.location.hash).toBe('/t/B#post-2');
  });
  it('the browser\'s back and forward move out of and into the glass as a link does', () => {
    mount('/t/A');
    act(() => go('/characters'));
    act(() => {
      window.history.replaceState(null, '', '/b/general');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    act(() => {
      window.history.replaceState(null, '', '/settings');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(boardPlace()).toMatchObject({ href: '/b/general' });
  });
  it('carries what a thread showed and knew of into the history entry it makes', () => {
    mount('/t/B');
    scrolled();
    act(() => go('/characters'));
    act(() => back());
    expect(returnOf((window.history.state as { state: unknown }).state)).toEqual({ shown: 2, known: 2 });
  });
});

describe('the address Back goes to', () => {
  it('is the route with the post as its fragment, so the thread opens at that post', () => {
    expect(backHref({ href: '/t/abc?page=2', post: 'post-7' })).toBe('/t/abc?page=2#post-7');
  });
  it('is the route alone on a page with no posts', () => {
    expect(backHref({ href: '/b/general', post: null })).toBe('/b/general');
  });
  it('is the index when nothing was kept', () => {
    expect(backHref(null)).toBe('/');
  });
});

describe('the scroll coming back on a page with no posts', () => {
  /** A window whose page grows as frames pass, and whose frames run when `frame()` is called. */
  function fakeWindow({ grows = [2000], viewport = 800, path = '/b/general', main = '', ms = 16, openFor = 0 } = {}) {
    const frames: FrameRequestCallback[] = [];
    /* What is in the page's main, for the parts that say they are still loading or on their way out. */
    const body = document.createElement('body');
    body.innerHTML = `<main>${main}</main>`;
    const listeners = new Map<string, EventListener>();
    let height = grows[0]!;
    let drawn = 0;
    const win = {
      scrollY: 0,
      innerHeight: viewport,
      location: { pathname: path },
      document: { documentElement: { get scrollHeight() { return height; } }, querySelector: (css: string) => body.querySelector(css) },
      scrollTo: vi.fn((_x: number, y: number) => { win.scrollY = Math.max(0, Math.min(y, height - viewport)); }),
      requestAnimationFrame: (cb: FrameRequestCallback) => { frames.push(cb); return frames.length; },
      cancelAnimationFrame: () => { frames.length = 0; },
      addEventListener: (type: string, fn: EventListener) => { listeners.set(type, fn); },
      removeEventListener: (type: string) => { listeners.delete(type); },
    };
    const frame = (n = 1) => {
      for (let i = 0; i < n; i++) {
        drawn += 1;
        height = grows[Math.min(drawn, grows.length - 1)]!;
        win.scrollY = Math.max(0, Math.min(win.scrollY, height - viewport));
        const run = frames.splice(0);
        run.forEach((cb) => cb(openFor + drawn * ms));
      }
    };
    const draw = (html: string, tall = height) => { body.querySelector('main')!.innerHTML = html; grows = [tall]; };
    const busy = (on: boolean) => body.querySelector('main')!.setAttribute('aria-busy', String(on));
    return { win: win as unknown as Window, frame, draw, busy, listeners, pending: () => frames.length };
  }

  it('scrolls to the kept height once the page is tall enough, then stops', () => {
    const w = fakeWindow({ grows: [600, 600, 3000] });
    restoreScroll(w.win, 1200);
    w.frame(3);
    expect(w.win.scrollY).toBe(1200);
    w.frame(1);
    expect(w.pending()).toBe(0);
    expect(w.listeners.size).toBe(0);
  });
  it('on a page too short ever to reach it, settles at the bottom and stops', () => {
    const w = fakeWindow({ grows: [1000] });
    restoreScroll(w.win, 5000);
    w.frame(200);
    expect(w.win.scrollY).toBe(200);
    expect(w.pending()).toBe(0);
  });
  it('waits past a second at one height while a part of the page is still loading, and scrolls once it is in (#2932)', () => {
    const w = fakeWindow({ grows: [800], main: '<div aria-busy="true"></div>' });
    restoreScroll(w.win, 175);
    w.frame(200);
    expect(w.pending()).toBe(1);
    w.draw('<div></div>', 975);
    w.frame(1);
    expect(w.win.scrollY).toBe(175);
    expect(w.pending()).toBe(0);
  });
  it.each([['60', 16], ['120', 8]])('gives a page that never finishes loading up after ten seconds, on a screen of %s frames a second', (_, ms) => {
    const w = fakeWindow({ grows: [800], main: '<div aria-busy="true"></div>', ms });
    restoreScroll(w.win, 175);
    w.frame(10_000 / ms);
    expect(w.pending()).toBe(1);
    w.frame(1);
    expect(w.pending()).toBe(0);
  });
  it('counts its ten seconds from its own first frame, on a page that has been open for longer', () => {
    const w = fakeWindow({ grows: [800], main: '<div aria-busy="true"></div>', openFor: 60_000 });
    restoreScroll(w.win, 175);
    w.frame(5);
    w.draw('', 975);
    w.frame(1);
    expect(w.win.scrollY).toBe(175);
  });
  it('gives up looking for the page after ten seconds, where the move never lands', () => {
    const w = fakeWindow({ grows: [800], path: '/license', ms: 8 });
    restoreScroll(w.win, 175, '/b/general');
    w.frame(1250);
    expect(w.pending()).toBe(1);
    w.frame(1);
    expect(w.pending()).toBe(0);
  });
  it('leaves a page at its bottom after a second at one height, whatever the screen\'s frames', () => {
    const w = fakeWindow({ grows: [900], ms: 8 });
    restoreScroll(w.win, 175);
    w.frame(125);
    expect(w.pending()).toBe(1);
    w.frame(1);
    expect(w.pending()).toBe(0);
    expect(w.win.scrollY).toBe(100);
  });
  it('holds the place while the screen before is still on its way out: the height it lends goes with it', () => {
    const w = fakeWindow({ grows: [9000], main: '<div data-kb-exiting=""></div><div aria-busy="true"></div>' });
    restoreScroll(w.win, 175);
    w.frame(1);
    expect(w.win.scrollY).toBe(175);
    expect(w.pending()).toBe(1);
    w.draw('<div aria-busy="true"></div>', 800);
    w.frame(1);
    expect(w.win.scrollY).toBe(0);
    w.draw('<div></div>', 975);
    w.frame(1);
    expect(w.win.scrollY).toBe(175);
    expect(w.pending()).toBe(0);
  });
  it('waits while the page itself is marked as loading', () => {
    const w = fakeWindow({ grows: [3000] });
    w.busy(true);
    restoreScroll(w.win, 1200);
    w.frame(3);
    expect(w.pending()).toBe(1);
    w.busy(false);
    w.frame(1);
    expect(w.pending()).toBe(0);
  });
  it.each([['once the place is reached', 3000], ['before the page is tall enough for the place', 1600]])('%s, a move that no change of height made is the reader\'s, though a part is still loading', (_, height) => {
    const w = fakeWindow({ grows: [height], main: '<div aria-busy="true"></div>' });
    restoreScroll(w.win, 1200);
    w.frame(1);
    /* Moved by something that is no input the page hears, as a screen reader's own scroll is. */
    (w.win as { scrollY: number }).scrollY = 500;
    w.frame(1);
    expect(w.win.scrollY).toBe(500);
    expect(w.pending()).toBe(0);
  });
  it('stops at the reader\'s first wheel, touch, press or key, leaving the scroll theirs', () => {
    for (const input of ['wheel', 'touchstart', 'pointerdown', 'keydown']) {
      const w = fakeWindow({ grows: [600] });
      restoreScroll(w.win, 1200);
      w.frame(1);
      w.listeners.get(input)!(new Event(input));
      expect(w.pending()).toBe(0);
      expect(w.listeners.size).toBe(0);
    }
  });
  it('stops when the route has changed under it', () => {
    const w = fakeWindow({ grows: [600] });
    restoreScroll(w.win, 1200);
    (w.win.location as { pathname: string }).pathname = '/t/other';
    w.frame(1);
    expect(w.win.scrollTo).not.toHaveBeenCalled();
    expect(w.pending()).toBe(0);
  });
  it('waits for the page it belongs to: while the board\'s load is out it scrolls nothing (the glass page is still shown), then scrolls the board once it is there', () => {
    const w = fakeWindow({ grows: [3000], path: '/license' });
    restoreScroll(w.win, 1200, '/b/general');
    w.frame(3);
    expect(w.win.scrollTo).not.toHaveBeenCalled();
    expect(w.pending()).toBe(1);
    (w.win.location as { pathname: string }).pathname = '/b/general';
    w.frame(2);
    expect(w.win.scrollY).toBe(1200);
    expect(w.pending()).toBe(0);
  });
  it('once the page it waited for is there, stops when the route changes away from it, rather than wait again', () => {
    const w = fakeWindow({ grows: [600], path: '/license' });
    restoreScroll(w.win, 1200, '/b/general');
    (w.win.location as { pathname: string }).pathname = '/b/general';
    w.frame(1);
    expect(w.pending()).toBe(1);
    (w.win.location as { pathname: string }).pathname = '/t/other';
    w.frame(1);
    expect(w.pending()).toBe(0);
    expect(w.listeners.size).toBe(0);
  });
  it('says which page a scroll is being brought back on, until it stops', () => {
    const w = fakeWindow({ grows: [3000], path: '/license' });
    expect(restoringOn('/b/general')).toBe(false);
    restoreScroll(w.win, 1200, '/b/general');
    expect(restoringOn('/b/general')).toBe(true);
    expect(restoringOn('/')).toBe(false);
    (w.win.location as { pathname: string }).pathname = '/b/general';
    w.frame(1);
    expect(restoringOn('/b/general')).toBe(false);
  });
  it('is not called off by the key that pressed Back: Escape\'s handler is the document\'s, and the key goes on up to the window', async () => {
    const scrolled = vi.fn();
    vi.stubGlobal('scrollTo', scrolled);
    const tall = vi.spyOn(document.documentElement, 'scrollHeight', 'get').mockReturnValue(3000);
    let stop = () => {};
    const onKey = () => { stop = restoreScroll(window, 700); };
    document.addEventListener('keydown', onKey);
    try {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await new Promise((r) => requestAnimationFrame(() => r(null)));
      expect(scrolled).toHaveBeenCalledWith(0, 700);
    } finally {
      stop();
      document.removeEventListener('keydown', onKey);
      tall.mockRestore();
      vi.unstubAllGlobals();
    }
  });
  it('can be called off', () => {
    const w = fakeWindow({ grows: [600] });
    const stop = restoreScroll(w.win, 1200);
    stop();
    expect(w.pending()).toBe(0);
    expect(w.listeners.size).toBe(0);
  });
});
