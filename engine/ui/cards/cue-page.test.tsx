/**
 * The page's cue: the store (cues.ts) with the page's own bookkeeping the marks read (which cards are still live to register), and the one view watcher
 * (effect-cues design, sections 6 and 9). The watcher's judgment is "at least half the post's content area's height, or half the window's, whichever is less".
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createCuePage, inViewOf } from './cue-page.ts';

const entry = (over: { isIntersecting?: boolean; visible: number; height: number; window?: number }) => ({
  isIntersecting: over.isIntersecting ?? true,
  intersectionRect: { height: over.visible },
  boundingClientRect: { height: over.height },
  rootBounds: over.window === undefined ? null : { height: over.window },
});

describe('inViewOf', () => {
  test('a post that fits is in view from half of its height', () => {
    expect(inViewOf(entry({ visible: 200, height: 400, window: 900 }), 900)).toBe(true);
    expect(inViewOf(entry({ visible: 199, height: 400, window: 900 }), 900)).toBe(false);
  });
  test('a post taller than the window is in view from half the window', () => {
    expect(inViewOf(entry({ visible: 450, height: 3000, window: 900 }), 900)).toBe(true);
    expect(inViewOf(entry({ visible: 449, height: 3000, window: 900 }), 900)).toBe(false);
  });
  test('the window is the entry\'s root where it has one, else the window\'s', () => {
    expect(inViewOf(entry({ visible: 300, height: 3000, window: 600 }), 2000)).toBe(true);
    expect(inViewOf(entry({ visible: 300, height: 3000 }), 600)).toBe(true);
    expect(inViewOf(entry({ visible: 300, height: 3000 }), 2000)).toBe(false);
  });
  test('an entry that does not intersect is never in view', () => {
    expect(inViewOf(entry({ isIntersecting: false, visible: 0, height: 0, window: 900 }), 900)).toBe(false);
  });
});

/** An IntersectionObserver the test drives by hand. */
class FakeObserver {
  static all: FakeObserver[] = [];
  readonly watched = new Set<Element>();
  readonly everWatched = new Set<Element>();
  disconnected = false;
  constructor(readonly callback: IntersectionObserverCallback, readonly options?: IntersectionObserverInit) { FakeObserver.all.push(this); }
  observe(el: Element) { this.watched.add(el); this.everWatched.add(el); }
  unobserve(el: Element) { this.watched.delete(el); }
  disconnect() { this.disconnected = true; this.watched.clear(); }
  see(el: Element, visible: number, height: number, rootBounds: { height: number } | null = { height: 900 }) {
    this.callback([{ target: el, isIntersecting: visible > 0, intersectionRect: { height: visible }, boundingClientRect: { height }, rootBounds } as unknown as IntersectionObserverEntry], this as unknown as IntersectionObserver);
  }
}

beforeEach(() => { FakeObserver.all = []; vi.stubGlobal('IntersectionObserver', FakeObserver); vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const page = () => createCuePage({ close: async () => {}, follow: async () => {} });
const el = () => document.body.appendChild(document.createElement('div'));

describe('the one view watcher', () => {
  test('one observer serves the page, made when the first element is watched and thresholds fine enough for a tall post', () => {
    const p = page();
    expect(FakeObserver.all).toHaveLength(0);
    p.watch(el(), () => {});
    p.watch(el(), () => {});
    expect(FakeObserver.all).toHaveLength(1);
    expect(FakeObserver.all[0]!.options?.threshold).toEqual(expect.arrayContaining([0, 0.5, 1]));
    expect((FakeObserver.all[0]!.options?.threshold as number[]).length).toBeGreaterThanOrEqual(50);
  });

  test('reports a judged change to the one element, and stops when unwatched', () => {
    const p = page();
    const a = el();
    const b = el();
    const heard: string[] = [];
    const offA = p.watch(a, (v) => heard.push(`a:${v}`));
    p.watch(b, (v) => heard.push(`b:${v}`));
    const obs = FakeObserver.all[0]!;
    obs.see(a, 300, 400);
    obs.see(a, 10, 400);
    obs.see(b, 100, 100);
    expect(heard).toEqual(['a:true', 'a:false', 'b:true']);
    offA();
    expect(obs.watched.has(a)).toBe(false);
    expect(obs.watched.has(b)).toBe(true);
  });

  test('the observer is let go with the last element, and made again for the next', () => {
    const p = page();
    const off = p.watch(el(), () => {});
    off();
    expect(FakeObserver.all[0]!.disconnected).toBe(true);
    p.watch(el(), () => {});
    expect(FakeObserver.all).toHaveLength(2);
  });

  test('with no IntersectionObserver nothing is watched, and nothing throws', () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    const p = page();
    expect(() => p.watch(el(), () => {})()).not.toThrow();
  });
});

describe('the strip a sticky bar covers at the window\'s top', () => {
  const root = document.documentElement;
  afterEach(() => { root.style.removeProperty('scroll-padding-top'); });

  test('is left out of the observer\'s viewport: a negative top root margin from the root\'s scroll-padding-top', () => {
    root.style.setProperty('scroll-padding-top', '56px');
    page().watch(el(), () => {});
    expect(FakeObserver.all[0]!.options?.rootMargin).toBe('-56px 0px 0px 0px');
  });
  test('no scroll-padding-top leaves the viewport whole', () => {
    page().watch(el(), () => {});
    expect(FakeObserver.all[0]!.options?.rootMargin).toBe('0px 0px 0px 0px');
  });
  test('the half-window part of the rule uses the window less that strip', () => {
    root.style.setProperty('scroll-padding-top', '56px');
    vi.stubGlobal('innerHeight', 900);
    const heard: boolean[] = [];
    const a = el();
    page().watch(a, (v) => heard.push(v));
    FakeObserver.all[0]!.see(a, 422, 3000, null);
    FakeObserver.all[0]!.see(a, 421, 3000, null);
    expect(heard).toEqual([true, false]);
  });
  test('a resize that changes the strip makes the observer again with the new margin, watching the same elements; one that does not leaves it', () => {
    root.style.setProperty('scroll-padding-top', '56px');
    const a = el();
    const heard: boolean[] = [];
    const mine = () => FakeObserver.all.filter((o) => o.everWatched.has(a));
    const off = page().watch(a, (v) => heard.push(v));
    window.dispatchEvent(new Event('resize'));
    expect(mine()).toHaveLength(1);
    root.style.setProperty('scroll-padding-top', '26px');
    window.dispatchEvent(new Event('resize'));
    expect(mine()).toHaveLength(2);
    expect(mine()[0]!.disconnected).toBe(true);
    expect(mine()[1]!.options?.rootMargin).toBe('-26px 0px 0px 0px');
    expect([...mine()[1]!.watched]).toEqual([a]);
    off();
    expect(mine()[1]!.disconnected).toBe(true);
    window.dispatchEvent(new Event('resize'));
    expect(mine()).toHaveLength(2);
  });
});

describe('which cards are live for a mark to register', () => {
  test('none until the page is read; then a card whose cue is still due', () => {
    const p = page();
    expect(p.live('whoops')).toBe(false);
    p.setMemory({ kind: 'page' });
    expect(p.live('whoops')).toBe(true);
  });

  test('a closed, followed or hidden card is no longer live, and the change wakes the subscribers once each', () => {
    const p = page();
    p.setMemory({ kind: 'page' });
    const woken = vi.fn();
    p.subscribeLive(woken);
    p.close('whoops');
    expect(p.live('whoops')).toBe(false);
    p.hide('autocorrect');
    expect(p.live('autocorrect')).toBe(false);
    expect(p.live('adflock')).toBe(true);
    expect(woken).toHaveBeenCalledTimes(2);
  });

  test('no card is live once an account has followed two; a page has no such lesson', () => {
    const p = page();
    p.setMemory({ kind: 'account', closed: [], followed: [] });
    p.followed('whoops');
    expect(p.live('adflock')).toBe(true);
    p.followed('autocorrect');
    expect(p.live('adflock')).toBe(false);
    const door = page();
    door.setMemory({ kind: 'page' });
    door.followed('whoops');
    door.followed('autocorrect');
    expect(door.live('adflock')).toBe(true);
  });
});

describe('two marks on one post', () => {
  test('both hear the post, and the element is let go only when both have stopped', () => {
    const p = page();
    const area = el();
    const heard: string[] = [];
    const offA = p.watch(area, (v) => heard.push(`a:${v}`));
    const offB = p.watch(area, (v) => heard.push(`b:${v}`));
    const obs = FakeObserver.all[0]!;
    obs.see(area, 300, 400);
    expect(heard).toEqual(['a:true', 'b:true']);
    offA();
    expect(obs.watched.has(area)).toBe(true);
    offB();
    expect(FakeObserver.all[0]!.disconnected).toBe(true);
  });
});

describe('a mark that joins an element already watched', () => {
  test('hears at once whether the element is in view, judged as the others heard it', () => {
    const p = page();
    const area = el();
    const heard: string[] = [];
    p.watch(area, (v) => heard.push(`a:${v}`));
    FakeObserver.all[0]!.see(area, 300, 400);
    p.watch(area, (v) => heard.push(`b:${v}`));
    expect(heard).toEqual(['a:true', 'b:true']);
    FakeObserver.all[0]!.see(area, 0, 400);
    p.watch(area, (v) => heard.push(`c:${v}`));
    expect(heard.slice(-3)).toEqual(['a:false', 'b:false', 'c:false']);
  });

  test('hears nothing at once when the element has not been judged yet', () => {
    const p = page();
    const area = el();
    const heard: string[] = [];
    p.watch(area, () => heard.push('a'));
    p.watch(area, () => heard.push('b'));
    expect(heard).toEqual([]);
  });
});

describe('the live listeners', () => {
  test('one removed while the page is waking the others is not called', () => {
    const p = page();
    const calls: string[] = [];
    let offB = () => {};
    p.subscribeLive(() => { calls.push('a'); offB(); });
    offB = p.subscribeLive(() => calls.push('b'));
    p.hide('whoops');
    expect(calls).toEqual(['a']);
  });
});
