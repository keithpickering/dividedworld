/**
 * The floating bands' driver and hook (docs/plans/2026-12-18-floating-bands-plan.md, Task 2), under a stubbed animation frame, a settable `scrollY` and an observer
 * the test answers: a scroll then frames write a translate and the mark and then clear both; a jump writes nothing; a far piece is not written; a stop clears and leaves
 * no listener; and the band and the strip register with a feel and register nothing under Off.
 */
import { act, cleanup, render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { KayfaProvider, type Kayfa } from '../context.tsx';
import { RouterProvider } from '../router.tsx';
import { testGlass } from '../test-world.tsx';
import { EventBand, resetEventBands } from '../thread/EventBand.tsx';
import { eventCard } from '../thread/event.ts';
import { MoveStrip } from '../thread/MoveStrip.tsx';
import { floatOnScroll } from './float-driver.ts';
import { feelTokens } from './motion-tokens.ts';

const TUNING = { stiffness: 200, damping: 0.6, reach: 12 };

class FakeIO {
  static all: FakeIO[] = [];
  readonly els = new Set<Element>();
  constructor(readonly cb: IntersectionObserverCallback, readonly options?: IntersectionObserverInit) { FakeIO.all.push(this); }
  observe(el: Element) { this.els.add(el); }
  unobserve(el: Element) { this.els.delete(el); }
  disconnect() { this.els.clear(); }
  takeRecords() { return []; }
}
const near = (el: Element, isIntersecting: boolean) => act(() => {
  for (const o of FakeIO.all) if (o.els.has(el)) o.cb([{ target: el, isIntersecting } as IntersectionObserverEntry], o as unknown as IntersectionObserver);
});

let y = 0;
let now = 0;
let queue = new Map<number, FrameRequestCallback>();
let next = 1;
/** One animation frame, 16ms on. */
const tick = () => { const cbs = [...queue.values()]; queue = new Map(); now += 16; for (const cb of cbs) cb(now); };
const ticks = (n: number) => { for (let i = 0; i < n; i++) tick(); };
const scrollBy = (dy: number) => { y += dy; window.dispatchEvent(new Event('scroll')); };

let added: string[] = [];
let removed: string[] = [];
let stops: Array<() => void> = [];
const piece = () => { const el = document.createElement('div'); document.body.append(el); return el; };
const reg = (el: HTMLElement) => { const stop = floatOnScroll(el, TUNING); stops.push(stop); return stop; };

beforeEach(() => {
  y = 0; now = 0; queue = new Map(); next = 1; added = []; removed = []; stops = []; FakeIO.all = [];
  vi.stubGlobal('IntersectionObserver', FakeIO);
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { queue.set(next, cb); return next++; });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => { queue.delete(id); });
  Object.defineProperty(window, 'scrollY', { configurable: true, get: () => y });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });
  const add = window.addEventListener.bind(window);
  const rem = window.removeEventListener.bind(window);
  vi.spyOn(window, 'addEventListener').mockImplementation((t: string, l: EventListenerOrEventListenerObject, o?: boolean | AddEventListenerOptions) => { if (t === 'scroll') added.push(t); add(t, l, o); });
  vi.spyOn(window, 'removeEventListener').mockImplementation((t: string, l: EventListenerOrEventListenerObject, o?: boolean | EventListenerOptions) => { if (t === 'scroll') removed.push(t); rem(t, l, o); });
  document.documentElement.removeAttribute('data-kb-motion');
});
afterEach(() => {
  cleanup();
  for (const s of stops) s();
  vi.restoreAllMocks(); vi.unstubAllGlobals();
  delete (window as { scrollY?: number }).scrollY;
  document.body.innerHTML = '';
});

describe('the driver', () => {
  test('a scroll then frames write a translate and the mark, then clear both at rest', () => {
    const el = piece(); reg(el); near(el, true);
    expect(el.style.translate).toBe('');
    scrollBy(60); ticks(1);
    expect(el.style.translate).toMatch(/^0 (?:\d|1[0-2])\.?\d*px$/u);
    expect(parseFloat(el.style.translate.split(' ')[1]!)).toBeGreaterThan(0);
    expect(el.hasAttribute('data-kb-floating')).toBe(true);
    expect(el.style.transform).toBe('');
    ticks(400);
    expect(el.style.translate).toBe('');
    expect(el.hasAttribute('data-kb-floating')).toBe(false);
    expect(queue.size).toBe(0);
  });

  test('a scroll up writes a negative offset, and the first frame is no jump from where the page already was', () => {
    y = 5000;
    const el = piece(); reg(el); near(el, true);
    ticks(3);
    expect(el.style.translate).toBe('');
    scrollBy(-40); ticks(1);
    expect(parseFloat(el.style.translate.split(' ')[1]!)).toBeLessThan(0);
  });

  test('a jump of more than the window writes nothing', () => {
    const el = piece(); reg(el); near(el, true);
    scrollBy(900); ticks(30);
    expect(el.style.translate).toBe('');
    expect(el.hasAttribute('data-kb-floating')).toBe(false);
    expect(queue.size).toBe(0);
  });

  test('a piece the observer calls far is not written, and one that leaves is cleared', () => {
    const a = piece(); const b = piece(); reg(a); reg(b); near(a, true); near(b, false);
    scrollBy(60); ticks(1);
    expect(a.style.translate).not.toBe('');
    expect(b.style.translate).toBe('');
    expect(b.hasAttribute('data-kb-floating')).toBe(false);
    near(a, false);
    expect(a.style.translate).toBe('');
    expect(a.hasAttribute('data-kb-floating')).toBe(false);
  });

  test('every near piece takes the same offset, and the observer is given a viewport of margin', () => {
    const a = piece(); const b = piece(); reg(a); reg(b); near(a, true); near(b, true);
    scrollBy(60); ticks(3);
    expect(a.style.translate).toBe(b.style.translate);
    expect(FakeIO.all.every((o) => o.options?.rootMargin === '100% 0px')).toBe(true);
  });

  test('with no observer every piece is near', () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    const el = piece(); reg(el);
    scrollBy(60); ticks(1);
    expect(el.hasAttribute('data-kb-floating')).toBe(true);
  });

  test('a stop clears its piece; the last stop removes the listener and cancels the loop; a later registration starts clean', () => {
    const a = piece(); const b = piece(); const stopA = reg(a); const stopB = reg(b); near(a, true); near(b, true);
    expect(added).toHaveLength(1);
    scrollBy(60); ticks(1);
    stopA();
    expect(a.style.translate).toBe('');
    expect(a.hasAttribute('data-kb-floating')).toBe(false);
    expect(b.style.translate).not.toBe('');
    expect(removed).toHaveLength(0);
    stopB();
    expect(b.style.translate).toBe('');
    expect(removed).toHaveLength(1);
    expect(queue.size).toBe(0);
    const c = piece(); reg(c); near(c, true);
    expect(added).toHaveLength(2);
    ticks(1);
    expect(c.style.translate).toBe('');
    scrollBy(10); ticks(1);
    expect(parseFloat(c.style.translate.split(' ')[1]!)).toBeLessThan(11);
  });
});

/* ------------------------------------------------------------------------ the pieces ---- */
const world = { ui: { glass: testGlass, sounds: { slots: [] }, eventBand: { cues: {}, hits: {} } } } as unknown as Kayfa;
const wrap = (el: ReactElement) => <RouterProvider><KayfaProvider value={world}>{el}</KayfaProvider></RouterProvider>;
const band = () => (
  <EventBand id="a" card={eventCard({ id: 'a', kind: 'unmask', payload: { class: 'heel', message: 'It was me.' } }, 'Mara', (k: string) => k, [])!} name="Mara" star={<i />} meta={<a href="#x">#3</a>} className={(k: string) => k} date={(iso: string) => iso} />
);
const strip = () => <MoveStrip strip={{ kind: 'kept', tag: 'Move kept', plate: 'Kept', said: 'Kept.' }} line={<i />} toMove={<i />} meta={<i />} />;

describe('the pieces', () => {
  test('with a feel, an event band and a strip register; under Off they register nothing', () => {
    expect(feelTokens('smooth')).toBeTruthy();
    const on = render(wrap(<>{band()}{strip()}</>));
    expect(added).toHaveLength(1);
    expect(FakeIO.all.some((o) => [...o.els].some((e) => e.classList.contains('kb-event-window')) && o.options?.rootMargin === '100% 0px')).toBe(true);
    expect(FakeIO.all.some((o) => [...o.els].some((e) => e.classList.contains('kb-move-strip')) && o.options?.rootMargin === '100% 0px')).toBe(true);
    on.unmount();
    expect(removed).toHaveLength(1);

    added = []; FakeIO.all = []; resetEventBands();
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    render(wrap(<>{band()}{strip()}</>));
    expect(added).toHaveLength(0);
    expect(FakeIO.all.some((o) => o.options?.rootMargin === '100% 0px')).toBe(false);
  });
});
