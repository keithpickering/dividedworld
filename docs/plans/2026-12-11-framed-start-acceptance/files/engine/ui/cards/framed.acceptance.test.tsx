import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { FRAMED_SHARE, clearView, framedNow, watchFramed, type Span } from './framed.ts';

const root = document.documentElement;
const ORIGINAL_INNER_HEIGHT = window.innerHeight;

function setInnerHeight(h: number): void {
  Object.defineProperty(window, 'innerHeight', { value: h, configurable: true, writable: true });
}

function clearRoot(): void {
  root.style.removeProperty('scroll-padding-top');
  root.style.removeProperty('scroll-padding-bottom');
  root.style.removeProperty('--kb-hud-measured');
}

const s = (top: number, bottom: number): Span => ({ top, bottom });

describe('FRAMED_SHARE', () => {
  test('is 0.85 [holds]', () => {
    expect(FRAMED_SHARE).toBe(0.85);
  });
});

describe('clearView', () => {
  beforeEach(() => {
    clearRoot();
    setInnerHeight(1000);
  });
  afterEach(() => {
    clearRoot();
    setInnerHeight(ORIGINAL_INNER_HEIGHT);
  });

  const rows: ReadonlyArray<[string, Record<string, string>, Span]> = [
    ['nothing set', {}, s(0, 1000)],
    ['scroll-padding-top 56px', { 'scroll-padding-top': '56px' }, s(56, 1000)],
    ['HUD height 80px', { '--kb-hud-measured': '80px' }, s(0, 920)],
    ['scroll-padding-top 56px and HUD 80px', { 'scroll-padding-top': '56px', '--kb-hud-measured': '80px' }, s(56, 920)],
    ['scroll-padding-bottom 120px beats a HUD of 80px', { 'scroll-padding-bottom': '120px', '--kb-hud-measured': '80px' }, s(0, 880)],
    ['a HUD of 80px beats scroll-padding-bottom 40px', { 'scroll-padding-bottom': '40px', '--kb-hud-measured': '80px' }, s(0, 920)],
    ['a top of 300px and HUD of 800px: the bottom never goes above the top', { 'scroll-padding-top': '300px', '--kb-hud-measured': '800px' }, s(300, 300)],
  ];
  for (const [name, style, expected] of rows) {
    test(`${name}, in a window 1000 high`, () => {
      for (const [k, v] of Object.entries(style)) root.style.setProperty(k, v);
      expect(clearView()).toEqual(expected);
    });
  }

  test('a scroll-padding-top that is not a number counts as 0', () => {
    root.style.setProperty('scroll-padding-top', 'auto');
    expect(clearView()).toEqual(s(0, 1000));
  });
});

describe('framedNow', () => {
  const V = s(0, 1000);
  const rows: ReadonlyArray<[string, Span, Span, Span | null | undefined, boolean]> = [
    ['wholly in', s(100, 500), V, undefined, true],
    ['100 of 400 shown', s(900, 1300), V, undefined, false],
    ['350 of 400 shown, cut at the top', s(-50, 350), V, undefined, true],
    ['330 of 400 shown', s(-70, 330), V, undefined, false],
    ['340 of 400 shown: exactly 85%', s(-60, 340), V, undefined, true],
    ['340 of 400 shown, cut at the foot', s(660, 1060), V, undefined, true],
    ['an area that fills the view', s(-500, 2500), V, undefined, true],
    ['800 of a view of 1000 and 800 of 3000', s(200, 3200), V, undefined, false],
    ['850 of a view of 1000', s(150, 3150), V, undefined, true],
    ['an area with no height', s(500, 500), V, undefined, false],
    ['an area out of the view', s(1200, 1600), V, undefined, false],
    ['a view with no height', s(100, 500), s(300, 300), undefined, false],
    ['200 of 400 shown: the HUD covers the rest', s(700, 1100), s(56, 900), undefined, false],
    ['344 of 360 shown under the toolbar', s(40, 400), s(56, 900), undefined, true],
    ['344 of 410 shown: the toolbar covers the rest', s(-10, 400), s(56, 900), undefined, false],
    ['a spot inside the view', s(100, 500), V, s(300, 301), true],
    ['a null spot is ignored', s(100, 500), V, null, true],
    ['the spot is below the view', s(-500, 2500), V, s(1800, 1801), false],
    ['the spot is above the view', s(-500, 2500), V, s(-200, -199), false],
    ['the spot top is the view bottom', s(-500, 2500), V, s(1000, 1001), false],
    ['the spot bottom is at the view bottom', s(-500, 2500), V, s(999, 1000), true],
    ['the spot shows but the area is not framed', s(900, 1300), V, s(950, 951), false],
  ];
  for (const [name, area, view, spot, expected] of rows) {
    test(`${name}: ${expected}`, () => {
      expect(framedNow(area, view, spot)).toBe(expected);
    });
  }

  test('the spot argument may be left out', () => {
    expect(framedNow(s(100, 500), V)).toBe(true);
  });
});

/* ---- watchFramed: fakes ---- */

class FakeIO {
  static instances: FakeIO[] = [];
  readonly observed = new Set<Element>();
  constructor(readonly callback: (entries: unknown[]) => void) {
    FakeIO.instances.push(this);
  }
  observe(el: Element): void { this.observed.add(el); }
  unobserve(el: Element): void { this.observed.delete(el); }
  disconnect(): void { this.observed.clear(); }
  takeRecords(): unknown[] { return []; }
}

class FakeRO {
  constructor(readonly callback: unknown) {}
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

let frames: Map<number, FrameRequestCallback>;
let nextFrame: number;
let stops: Array<() => void>;

function report(target: Element, isIntersecting: boolean): void {
  for (const io of [...FakeIO.instances]) {
    if (io.observed.has(target)) {
      io.callback([{ target, isIntersecting, intersectionRatio: isIntersecting ? 1 : 0 }]);
    }
  }
}

function drain(): void {
  const pending = [...frames.entries()];
  frames.clear();
  for (const [, cb] of pending) cb(0);
}

function scroll(): void {
  window.dispatchEvent(new Event('scroll'));
  drain();
}

function resize(): void {
  window.dispatchEvent(new Event('resize'));
  drain();
}

function observedByAny(el: Element): boolean {
  return FakeIO.instances.some((io) => io.observed.has(el));
}

interface Box { top: number; bottom: number }

function makeEl(box: Box): HTMLDivElement {
  const el = document.createElement('div');
  el.getBoundingClientRect = () =>
    ({ top: box.top, bottom: box.bottom, left: 0, right: 300, width: 300, height: box.bottom - box.top, x: 0, y: box.top, toJSON: () => ({}) }) as DOMRect;
  document.body.appendChild(el);
  return el;
}

function watch(area: Element, onChange: (f: boolean) => void, options?: { spot?: Element | null }): void {
  stops.push(watchFramed(area, onChange, options));
}

describe('watchFramed', () => {
  beforeEach(() => {
    FakeIO.instances = [];
    frames = new Map();
    nextFrame = 1;
    stops = [];
    vi.stubGlobal('IntersectionObserver', FakeIO);
    vi.stubGlobal('ResizeObserver', FakeRO);
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      const id = nextFrame++;
      frames.set(id, cb);
      return id;
    });
    vi.stubGlobal('cancelAnimationFrame', (id: number) => {
      frames.delete(id);
    });
    clearRoot();
    setInnerHeight(1000);
  });
  afterEach(() => {
    for (const stop of stops) stop();
    stops = [];
    vi.unstubAllGlobals();
    clearRoot();
    setInnerHeight(ORIGINAL_INNER_HEIGHT);
    document.body.innerHTML = '';
  });

  test('with no IntersectionObserver, onChange(true) is called once at the call and the stop does not throw', () => {
    vi.unstubAllGlobals();
    delete (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver;
    const box = { top: 900, bottom: 1300 };
    const onChange = vi.fn();
    const stop = watchFramed(makeEl(box), onChange);
    expect(onChange.mock.calls).toEqual([[true]]);
    expect(() => stop()).not.toThrow();
    expect(onChange.mock.calls).toEqual([[true]]);
  });

  test('an area reported out calls onChange(false) once', () => {
    const area = makeEl({ top: 100, bottom: 500 });
    const onChange = vi.fn();
    watch(area, onChange);
    report(area, false);
    expect(onChange.mock.calls).toEqual([[false]]);
  });

  test('an area at 100 to 500 reported in calls onChange(true) once, before any frame is drained', () => {
    const area = makeEl({ top: 100, bottom: 500 });
    const onChange = vi.fn();
    watch(area, onChange);
    report(area, true);
    expect(onChange.mock.calls).toEqual([[true]]);
  });

  test('an area at 900 to 1300 reported in calls onChange(false) once', () => {
    const area = makeEl({ top: 900, bottom: 1300 });
    const onChange = vi.fn();
    watch(area, onChange);
    report(area, true);
    expect(onChange.mock.calls).toEqual([[false]]);
  });

  test('an area reported in at 900 to 1300 and then scrolled to 600 to 1000 calls false then true', () => {
    const box = { top: 900, bottom: 1300 };
    const area = makeEl(box);
    const onChange = vi.fn();
    watch(area, onChange);
    report(area, true);
    box.top = 600; box.bottom = 1000;
    scroll();
    expect(onChange.mock.calls).toEqual([[false], [true]]);
  });

  test('an area that moves but stays framed makes no further call', () => {
    const box = { top: 100, bottom: 500 };
    const area = makeEl(box);
    const onChange = vi.fn();
    watch(area, onChange);
    report(area, true);
    box.top = 150; box.bottom = 550;
    scroll();
    expect(onChange.mock.calls).toEqual([[true]]);
  });

  test('a framed area scrolled to 900 to 1300 calls true then false', () => {
    const box = { top: 100, bottom: 500 };
    const area = makeEl(box);
    const onChange = vi.fn();
    watch(area, onChange);
    report(area, true);
    box.top = 900; box.bottom = 1300;
    scroll();
    expect(onChange.mock.calls).toEqual([[true], [false]]);
  });

  test('a framed area moved to 900 to 1300 and then a resize calls true then false', () => {
    const box = { top: 100, bottom: 500 };
    const area = makeEl(box);
    const onChange = vi.fn();
    watch(area, onChange);
    report(area, true);
    box.top = 900; box.bottom = 1300;
    resize();
    expect(onChange.mock.calls).toEqual([[true], [false]]);
  });

  test('an area reported in and then reported out calls true then false', () => {
    const area = makeEl({ top: 100, bottom: 500 });
    const onChange = vi.fn();
    watch(area, onChange);
    report(area, true);
    report(area, false);
    expect(onChange.mock.calls).toEqual([[true], [false]]);
  });

  test('an area the observer has not reported in is not measured by a scroll', () => {
    const box = { top: 900, bottom: 1300 };
    const area = makeEl(box);
    const onChange = vi.fn();
    watch(area, onChange);
    report(area, false);
    box.top = 100; box.bottom = 500;
    scroll();
    expect(onChange.mock.calls).toEqual([[false]]);
  });

  test('a HUD appearing over a framed area calls true then false after one microtask', async () => {
    const area = makeEl({ top: 600, bottom: 1000 });
    const onChange = vi.fn();
    watch(area, onChange);
    report(area, true);
    expect(onChange.mock.calls).toEqual([[true]]);
    root.style.setProperty('--kb-hud-measured', '300px');
    await Promise.resolve();
    expect(onChange.mock.calls).toEqual([[true], [false]]);
  });

  test('two watches on two areas each answer for their own area', () => {
    const a = makeEl({ top: 100, bottom: 500 });
    const b = makeEl({ top: 900, bottom: 1300 });
    const onA = vi.fn();
    const onB = vi.fn();
    watch(a, onA);
    watch(b, onB);
    report(a, true);
    report(b, true);
    expect(onA.mock.calls).toEqual([[true]]);
    expect(onB.mock.calls).toEqual([[false]]);
  });

  test('after the returned function is called, a scroll and a report out call nothing and the area is no longer observed', () => {
    const box = { top: 100, bottom: 500 };
    const area = makeEl(box);
    const onChange = vi.fn();
    const stop = watchFramed(area, onChange);
    report(area, true);
    stop();
    box.top = 900; box.bottom = 1300;
    scroll();
    report(area, false);
    expect(onChange.mock.calls).toEqual([[true]]);
    expect(observedByAny(area)).toBe(false);
  });

  test('once the last watch is stopped, a later scroll asks for no frame', () => {
    const area = makeEl({ top: 100, bottom: 500 });
    const stop = watchFramed(area, vi.fn());
    report(area, true);
    stop();
    frames.clear();
    window.dispatchEvent(new Event('scroll'));
    window.dispatchEvent(new Event('resize'));
    expect(frames.size).toBe(0);
  });

  test('an area that fills the view with the spot below the view reports false', () => {
    const area = makeEl({ top: -500, bottom: 2500 });
    const spot = makeEl({ top: 1800, bottom: 1801 });
    const onChange = vi.fn();
    watch(area, onChange, { spot });
    report(area, true);
    expect(onChange.mock.calls).toEqual([[false]]);
  });

  test('the spot scrolling into view with the area still filling it calls false then true', () => {
    const areaBox = { top: -500, bottom: 2500 };
    const spotBox = { top: 1800, bottom: 1801 };
    const area = makeEl(areaBox);
    const spot = makeEl(spotBox);
    const onChange = vi.fn();
    watch(area, onChange, { spot });
    report(area, true);
    spotBox.top = 800; spotBox.bottom = 801;
    areaBox.top = -1500; areaBox.bottom = 1500;
    scroll();
    expect(onChange.mock.calls).toEqual([[false], [true]]);
  });

  test('a spot in view does not frame an area that is not framed', () => {
    const area = makeEl({ top: 900, bottom: 1300 });
    const spot = makeEl({ top: 950, bottom: 951 });
    const onChange = vi.fn();
    watch(area, onChange, { spot });
    report(area, true);
    expect(onChange.mock.calls).toEqual([[false]]);
  });

  test('a null spot option is ignored', () => {
    const area = makeEl({ top: 100, bottom: 500 });
    const onChange = vi.fn();
    watch(area, onChange, { spot: null });
    report(area, true);
    expect(onChange.mock.calls).toEqual([[true]]);
  });
});
