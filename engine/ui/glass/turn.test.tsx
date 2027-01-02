/**
 * Keeping the reader's place through a turn (engine/ui/glass/turn.ts): what is kept and when, how it is put back and held, and who wins
 * over the hold. The window, its scroll, the frames and the clock are the test's own.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Where } from '../../flags.ts';
import { restoreScroll } from './back.ts';
import { turned, watchPlace } from './turn.ts';

const build = vi.hoisted(() => ({ where: 'dev' }));
vi.mock('../where.ts', () => ({ get WHERE() { return build.where as Where; } }));

const root = document.documentElement;
/* The page as the test lays it out: each post's top in the document and its height. */
let y = 0;
let height = 2000;
let posts: Record<string, { top: number; height: number }> = {};
let scrolls: number[] = [];
let queued = new Map<number, FrameRequestCallback>();
let next = 1;
let clock = 0;
const stops: (() => void)[] = [];

const rect = (top: number, h: number, left = 0): DOMRect => ({ top, bottom: top + h, height: h, left, right: left + 100, width: 100, x: left, y: top, toJSON: () => null });
function draw(id: string, top: number, h: number): HTMLElement {
  posts[id] = { top, height: h };
  const el = document.createElement('article');
  el.id = id;
  el.getBoundingClientRect = () => rect(posts[id]!.top - y, posts[id]!.height);
  document.body.appendChild(el);
  return el;
}
function size(width: number, h: number): void {
  vi.stubGlobal('innerWidth', width);
  vi.stubGlobal('innerHeight', h);
}
const resize = (width: number, h: number): void => { size(width, h); window.dispatchEvent(new Event('resize')); };
function frame(ms = 16): void {
  clock += ms;
  const now = [...queued.values()];
  queued.clear();
  for (const cb of now) cb(clock);
}
const frames = (n: number, ms?: number): void => { for (let i = 0; i < n; i += 1) frame(ms); };
/* The reader, or anything else, scrolls to `to`, and the frame after keeps the place. */
function scrollTo(to: number): void {
  y = to;
  window.dispatchEvent(new Event('scroll'));
  frame();
}
const settle = (): void => { vi.advanceTimersByTime(250); };
const watch = (): (() => void) => { const stop = watchPlace(); stops.push(stop); return stop; };
/* A turn as useBoard sees it: the window takes its new size, says so, and the mark changes. */
function turn(width = 390, h = 844): void {
  resize(width, h);
  turned();
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  y = 0; height = 2000; posts = {}; scrolls = []; queued = new Map(); clock = 0;
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { queued.set(next, cb); return next++; });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => { queued.delete(id); });
  Object.defineProperty(window, 'scrollY', { configurable: true, get: () => y });
  Object.defineProperty(root, 'scrollHeight', { configurable: true, get: () => height });
  vi.stubGlobal('scrollBy', (o: ScrollToOptions) => {
    expect(o.behavior).toBe('instant');
    scrolls.push(o.top!);
    y = Math.max(0, Math.min(y + o.top!, height - window.innerHeight));
  });
  size(844, 390);
  window.history.replaceState(null, '', '/t/1');
});

afterEach(() => {
  for (const stop of stops.splice(0)) stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete (window as { scrollY?: number }).scrollY;
  delete (root as { scrollHeight?: number }).scrollHeight;
  document.body.innerHTML = '';
  root.removeAttribute('data-kb-float');
  root.removeAttribute('data-kb-hud');
  root.style.removeProperty('--kb-toolbar-height');
  build.where = 'dev';
});

/* A post whose top stands 60 below the window's, under a 40px bar. */
function reading(): void {
  root.style.setProperty('--kb-toolbar-height', '40px');
  draw('post-42', 560, 300);
  watch();
  scrollTo(500);
}
const top = (): number => posts['post-42']!.top - y;

describe('the place', () => {
  test('a post below the bars stands as far below them after the turn, by a jump made at once', () => {
    reading();
    posts['post-42']!.top = 900;
    root.style.setProperty('--kb-toolbar-height', '50px');
    turn();
    expect(scrolls).toEqual([330]);
    expect(top()).toBe(70);
  });

  test('a post whose top is above the bars keeps the share of itself above them', () => {
    reading();
    scrollTo(600);
    /* 40 - (-40) = 80 of 300 is above the bars; at 600 tall that is 160. */
    posts['post-42'] = { top: 900, height: 600 };
    turn();
    expect(top()).toBe(40 - 160);
  });

  test('a top just at the bars is below them, and the share is not taken', () => {
    reading();
    scrollTo(520);
    posts['post-42'] = { top: 900, height: 600 };
    turn();
    expect(top()).toBe(40);
  });

  test('a page with no post keeps its scroll as a share of its height', () => {
    watch();
    scrollTo(500);
    height = 3000;
    turn();
    expect(y).toBe(750);
  });

  test('at the top of a page with no post nothing is done', () => {
    watch();
    height = 3000;
    turn();
    expect(scrolls).toEqual([]);
    expect(queued.size).toBe(0);
  });

  test('a place is kept at the start, before any scroll', () => {
    draw('post-42', 560, 300);
    y = 500;
    watch();
    posts['post-42']!.top = 900;
    turn();
    expect(top()).toBe(60);
  });

  test('nothing is kept until the window has held one size for 250ms', () => {
    reading();
    resize(700, 390);
    scrollTo(540);
    vi.advanceTimersByTime(249);
    resize(844, 390);
    vi.advanceTimersByTime(249);
    scrollTo(550);
    posts['post-42']!.top = 900;
    turn();
    expect(top()).toBe(60);
  });

  test('once it has held, the new place is kept', () => {
    reading();
    resize(700, 390);
    scrollTo(540);
    settle();
    posts['post-42']!.top = 900;
    turn();
    /* Kept at 540, the post stood 20 below the window's top, above the bars by 20 of its 300. */
    expect(top()).toBe(20);
  });

  test('a size found changed with no resize heard is waited on too', () => {
    reading();
    size(700, 390);
    scrollTo(540);
    size(844, 390);
    posts['post-42']!.top = 900;
    turn();
    expect(top()).toBe(60);
  });

  test('turning there and back returns to the same spot, though the page ended short in between', () => {
    reading();
    height = 1000;
    posts['post-42']!.top = 700;
    turn();
    /* The page's end: 1000 - 844. */
    expect(y).toBe(156);
    frames(20);
    settle();
    window.dispatchEvent(new Event('scroll'));
    frame();
    height = 2000;
    posts['post-42']!.top = 560;
    turn(844, 390);
    expect(top()).toBe(60);
  });

  test('where the reader has moved since the turn, the new place is the one kept', () => {
    reading();
    turn();
    frames(20);
    settle();
    scrollTo(450);
    posts['post-42']!.top = 900;
    turn(844, 390);
    expect(top()).toBe(110);
  });

  test('a page whose height changed under the reader with no scroll is measured again, and no more once nothing watches', () => {
    const watched: Element[] = [];
    const end = vi.fn();
    let grown = (): void => {};
    vi.stubGlobal('ResizeObserver', class {
      constructor(on: () => void) { grown = on; }
      observe(el: Element): void { watched.push(el); }
      disconnect = end;
    });
    reading();
    /* Something above the post closes, and the browser moves nothing by itself. */
    posts['post-42']!.top = 545;
    grown();
    frame();
    posts['post-42']!.top = 900;
    turn();
    expect(top()).toBe(45);
    expect(watched).toEqual([document.body]);
    expect(end).not.toHaveBeenCalled();
    stops.splice(0, 1)[0]!();
    expect(end).toHaveBeenCalledTimes(1);
  });

  test('a place kept on another page is not put back', () => {
    reading();
    window.history.pushState(null, '', '/t/2');
    posts['post-42']!.top = 900;
    turn();
    expect(scrolls).toEqual([]);
  });

  test('a change of the mark with the window as it was is not a turn', () => {
    reading();
    posts['post-42']!.top = 900;
    turned();
    expect(scrolls).toEqual([]);
  });

  test('a change of height alone is a turn', () => {
    reading();
    posts['post-42']!.top = 900;
    turn(844, 500);
    expect(top()).toBe(60);
  });

  test('a scroll being brought back on this page is left to it', () => {
    reading();
    const off = restoreScroll(window, 900);
    posts['post-42']!.top = 900;
    turn();
    expect(scrolls).toEqual([]);
    off();
  });

  test('before any caller, nothing is done', () => {
    turn();
    expect(scrolls).toEqual([]);
  });

  test('many scrolls in a frame measure once', () => {
    draw('post-42', 560, 300);
    watch();
    const measured = vi.spyOn(document, 'querySelectorAll');
    for (let i = 0; i < 5; i += 1) { y += 10; window.dispatchEvent(new Event('scroll')); }
    expect(queued.size).toBe(1);
    frame();
    expect(measured).toHaveBeenCalledTimes(1);
  });
});

describe('the watch', () => {
  test('is dark in a deployed build: no listener and no scroll', () => {
    build.where = 'deployed';
    const add = vi.spyOn(window, 'addEventListener');
    reading();
    posts['post-42']!.top = 900;
    turn();
    expect(add.mock.calls.filter(([type]) => type === 'scroll' || type === 'resize')).toEqual([]);
    expect(scrolls).toEqual([]);
    for (const stop of stops) stop();
  });

  test('listens to the scroll passively', () => {
    const add = vi.spyOn(window, 'addEventListener');
    watch();
    expect(add.mock.calls.find(([type]) => type === 'scroll')?.[2]).toEqual({ passive: true });
  });

  test('is counted: the first caller puts the listeners up and the last takes them down and forgets', () => {
    const add = vi.spyOn(window, 'addEventListener');
    const remove = vi.spyOn(window, 'removeEventListener');
    const count = (spy: typeof add | typeof remove) => spy.mock.calls.filter(([type]) => type === 'scroll' || type === 'resize').length;
    reading();
    const second = watch();
    expect(count(add)).toBe(2);
    second();
    expect(count(remove)).toBe(0);
    posts['post-42']!.top = 900;
    y = 500;
    turn();
    expect(top()).toBe(60);
    window.dispatchEvent(new Event('scroll'));
    stops.splice(0, 1)[0]!();
    expect(count(remove)).toBe(2);
    expect(queued.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
    scrolls = [];
    turn(844, 390);
    expect(scrolls).toEqual([]);
  });
});

describe('the hold', () => {
  function held(): void {
    reading();
    posts['post-42']!.top = 900;
    turn();
    scrolls = [];
  }

  test('corrects what lands after the jump, each frame, by more than half a pixel', () => {
    held();
    posts['post-42']!.top += 0.5;
    frame();
    expect(scrolls).toEqual([]);
    posts['post-42']!.top += 30;
    frame();
    expect(top()).toBe(60);
  });

  test('lasts 150ms and three frames, and no longer', () => {
    held();
    frames(3, 16);
    expect(queued.size).toBe(1);
    frame(117);
    expect(queued.size).toBe(1);
    frame(1);
    expect(queued.size).toBe(0);
  });

  test('is at least three frames, however slow', () => {
    held();
    frames(2, 200);
    expect(queued.size).toBe(1);
    frame(200);
    expect(queued.size).toBe(0);
  });

  for (const input of ['wheel', 'touchstart', 'pointerdown', 'keydown']) {
    test(`lets go at the reader's ${input}, even one a control keeps to itself`, () => {
      held();
      const control = document.body.appendChild(document.createElement('button'));
      control.addEventListener(input, (e) => e.stopPropagation());
      control.dispatchEvent(new Event(input, { bubbles: true }));
      expect(queued.size).toBe(0);
      posts['post-42']!.top += 30;
      frame();
      expect(scrolls).toEqual([]);
    });
  }

  test('takes its ear for the reader off again when it ends', () => {
    const add = vi.spyOn(window, 'addEventListener');
    const remove = vi.spyOn(window, 'removeEventListener');
    held();
    frames(20);
    const wheel = add.mock.calls.find(([type]) => type === 'wheel')!;
    expect(remove.mock.calls).toContainEqual(['wheel', wheel[1], true]);
  });

  test('lets go at a new address', () => {
    held();
    window.history.pushState(null, '', '/t/1#post-9');
    posts['post-42']!.top += 30;
    frame();
    expect(scrolls).toEqual([]);
  });

  test('lets go once the post has gone', () => {
    held();
    document.getElementById('post-42')!.remove();
    frame();
    expect(queued.size).toBe(0);
  });

  test('leaves a scroll that is not its own, where the post has not moved', () => {
    held();
    frame();
    y += 100;
    frames(3);
    expect(scrolls).toEqual([]);
    expect(queued.size).toBe(0);
  });

  test('still corrects where the window and the post both moved', () => {
    held();
    posts['post-42']!.top += 100;
    y += 20;
    frame();
    expect(top()).toBe(60);
  });

  for (const float of ['beside', 'sheet', 'low', 'dock']) {
    test(`places once and no more beside a Lens that is ${float}`, () => {
      reading();
      root.setAttribute('data-kb-float', float);
      posts['post-42']!.top = 900;
      turn();
      expect(top()).toBe(60);
      posts['post-42']!.top += 30;
      frames(3);
      expect(top()).toBe(90);
    });
  }

  test('holds under a Lens that covers the room', () => {
    held();
    root.setAttribute('data-kb-float', 'over');
    posts['post-42']!.top += 30;
    frame();
    expect(top()).toBe(60);
  });

  test('a second turn takes the hold over', () => {
    held();
    turn(844, 390);
    expect(queued.size).toBe(1);
  });

  test('a page with no post is held too, and left when another scrolls it', () => {
    watch();
    scrollTo(500);
    height = 3000;
    turn();
    height = 2800;
    frame();
    expect(y).toBe(700);
    y = 100;
    scrolls = [];
    frames(3);
    expect(scrolls).toEqual([]);
  });
});

describe('a focused text field', () => {
  function field(at: () => [number, number], within = document.body): HTMLTextAreaElement {
    const el = within.appendChild(document.createElement('textarea'));
    el.getBoundingClientRect = () => rect(at()[0], at()[1]);
    el.scrollIntoView = vi.fn();
    el.focus();
    return el;
  }
  /* The room runs from the 40px bar to the foot of an 844px window. */
  const cases: [string, number, number, number][] = [
    ['below the room, is brought up to its foot', 900, 50, 106],
    ['above the room, down to the bars', -100, 50, -140],
    ['taller than the room and below, up to the bars', 500, 900, 460],
    ['taller than the room and above, down to its foot', -900, 900, -844],
    ['inside the room, stays', 100, 50, 0],
    ['taller than the room and filling it, stays', 0, 900, 0],
  ];
  for (const [name, at, h, by] of cases) {
    test(name, () => {
      reading();
      posts['post-42']!.top = 2000;
      const el = field(() => [at, h]);
      turn();
      expect(el.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
      expect(scrolls).toEqual(by === 0 ? [] : [by]);
    });
  }

  test('the room ends at the visual viewport\'s foot where it is not zoomed', () => {
    reading();
    const view = { scale: 1, offsetTop: 10, height: 500 };
    vi.stubGlobal('visualViewport', view);
    field(() => [600, 50]);
    turn();
    expect(scrolls).toEqual([140]);
    view.scale = 2;
    scrolls = [];
    turn(844, 390);
    /* Zoomed, the window's own 390 is the foot: 650 - 390. */
    expect(scrolls).toEqual([260]);
  });

  test('one in something fixed does not move the window', () => {
    reading();
    const lens = document.body.appendChild(document.createElement('div'));
    lens.style.position = 'fixed';
    const el = field(() => [900, 50], lens.appendChild(document.createElement('div')));
    turn();
    expect(el.scrollIntoView).toHaveBeenCalled();
    expect(scrolls).toEqual([]);
  });

  test('is brought into view at scroll 0 on a page with no post', () => {
    watch();
    const el = field(() => [900, 50]);
    turn();
    expect(el.scrollIntoView).toHaveBeenCalled();
  });

  test('needs no kept place: one on a page reached with no scroll is brought into view too', () => {
    reading();
    window.history.pushState(null, '', '/t/2');
    field(() => [900, 50]);
    turn();
    expect(scrolls).toEqual([106]);
  });

  test('is held though another scrolls the window, and left once it has gone', () => {
    reading();
    const el = field(() => [1500 - y, 50]);
    turn();
    y -= 100;
    scrolls = [];
    frame();
    expect(scrolls).toHaveLength(1);
    el.remove();
    frame();
    expect(queued.size).toBe(0);
  });

  test('stops at a Lens beside the page, unless the field stands in it', () => {
    reading();
    root.setAttribute('data-kb-float', 'beside');
    const el = field(() => [900, 50]);
    turn();
    frame();
    expect(el.scrollIntoView).toHaveBeenCalledTimes(1);
    const lens = document.body.appendChild(document.createElement('div'));
    lens.className = 'kb-float';
    const inside = field(() => [100, 50], lens);
    turn(844, 390);
    frame();
    expect(inside.scrollIntoView).toHaveBeenCalledTimes(2);
  });
});
