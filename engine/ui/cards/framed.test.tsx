import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { framedNow, watchFramed } from './framed.ts';

/* The builder's own tests: what framed.acceptance.test.tsx does not cover. */

class FakeIO {
  static instances: FakeIO[] = [];
  readonly observed = new Set<Element>();
  disconnected = false;
  constructor(readonly callback: (entries: unknown[]) => void) {
    FakeIO.instances.push(this);
  }
  observe(el: Element): void { this.observed.add(el); }
  unobserve(el: Element): void { this.observed.delete(el); }
  disconnect(): void { this.observed.clear(); this.disconnected = true; }
  takeRecords(): unknown[] { return []; }
}

class FakeRO {
  static instances: FakeRO[] = [];
  readonly observed = new Set<Element>();
  disconnected = false;
  constructor(readonly callback: () => void) {
    FakeRO.instances.push(this);
  }
  observe(el: Element): void { this.observed.add(el); }
  unobserve(el: Element): void { this.observed.delete(el); }
  disconnect(): void { this.observed.clear(); this.disconnected = true; }
}

let frames: Map<number, FrameRequestCallback>;
let nextFrame: number;
let stops: Array<() => void>;
type Spy = { mock: { calls: unknown[][] }; mockRestore(): void };
let addSpy: Spy;
let removeSpy: Spy;

function report(...pairs: Array<[Element, boolean]>): void {
  const io = FakeIO.instances.filter((i) => !i.disconnected).at(-1);
  io?.callback(pairs.map(([target, isIntersecting]) => ({ target, isIntersecting, intersectionRatio: isIntersecting ? 1 : 0 })));
}

function drain(): void {
  const pending = [...frames.values()];
  frames.clear();
  for (const cb of pending) cb(0);
}

function makeEl(box: { top: number; bottom: number }): HTMLDivElement {
  const el = document.createElement('div');
  el.getBoundingClientRect = () =>
    ({ top: box.top, bottom: box.bottom, left: 0, right: 300, width: 300, height: box.bottom - box.top, x: 0, y: box.top, toJSON: () => ({}) }) as DOMRect;
  document.body.appendChild(el);
  return el;
}

function watch(area: Element, onChange: (f: boolean) => void): () => void {
  const stop = watchFramed(area, onChange);
  stops.push(stop);
  return stop;
}

const listenerCount = (spy: Spy, type: string): number => spy.mock.calls.filter((c) => c[0] === type).length;

describe('watchFramed internals', () => {
  beforeEach(() => {
    FakeIO.instances = [];
    FakeRO.instances = [];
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
    vi.stubGlobal('cancelAnimationFrame', (id: number) => { frames.delete(id); });
    Object.defineProperty(window, 'innerHeight', { value: 1000, configurable: true, writable: true });
    addSpy = vi.spyOn(window, 'addEventListener');
    removeSpy = vi.spyOn(window, 'removeEventListener');
  });
  afterEach(() => {
    for (const stop of stops) stop();
    stops = [];
    addSpy.mockRestore();
    removeSpy.mockRestore();
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
  });

  test('a size change of an intersecting area measures at once, with no frame', () => {
    const box = { top: 100, bottom: 500 };
    const area = makeEl(box);
    const onChange = vi.fn();
    watch(area, onChange);
    report([area, true]);
    expect(FakeRO.instances.some((r) => r.observed.has(area))).toBe(true);
    box.bottom = 3000;
    box.top = 2000;
    FakeRO.instances.find((r) => r.observed.has(area))!.callback();
    expect(onChange.mock.calls).toEqual([[true], [false]]);
    expect(frames.size).toBe(0);
  });

  test('a row a fold is swinging open is judged as it lies at rest: the sliver it is drawn as is not the post in view (issue #3023)', () => {
    const row = document.createElement('div');
    row.setAttribute('data-kb-post-row', '');
    row.style.transform = 'rotateX(-88deg)';
    document.body.appendChild(row);
    /* The post begins 200 px above the window's foot (1000) and is 600 px tall; turned nearly edge on it is drawn 20 px high. */
    const area = makeEl({ top: 800, bottom: 1400 });
    const flat = area.getBoundingClientRect;
    area.getBoundingClientRect = () => { const r = flat(); return row.style.transform === 'none' ? r : { ...r, bottom: 820, height: 20 }; };
    row.appendChild(area);
    const onChange = vi.fn();
    watch(area, onChange);
    report([area, true]);
    expect(onChange.mock.calls).toEqual([[false]]);
    expect(row.style.transform, 'the turn is given back').toBe('rotateX(-88deg)');
  });

  test('an area reported out is no longer resize-observed', () => {
    const area = makeEl({ top: 100, bottom: 500 });
    watch(area, vi.fn());
    report([area, true]);
    report([area, false]);
    expect(FakeRO.instances.some((r) => r.observed.has(area))).toBe(false);
  });

  test('stopping one of two watches leaves the other working', () => {
    const boxA = { top: 100, bottom: 500 };
    const boxB = { top: 100, bottom: 500 };
    const a = makeEl(boxA);
    const b = makeEl(boxB);
    const onA = vi.fn();
    const onB = vi.fn();
    const stopA = watch(a, onA);
    watch(b, onB);
    report([a, true], [b, true]);
    stopA();
    boxA.top = 900; boxA.bottom = 1300;
    boxB.top = 900; boxB.bottom = 1300;
    window.dispatchEvent(new Event('scroll'));
    drain();
    expect(onA.mock.calls).toEqual([[true]]);
    expect(onB.mock.calls).toEqual([[true], [false]]);
    expect(FakeIO.instances.filter((i) => !i.disconnected)).toHaveLength(1);
  });

  test('a watch stopped inside its own onChange during a multi-watch measure is not called again and the others still are', () => {
    const boxes = [1, 2, 3].map(() => ({ top: 100, bottom: 500 }));
    const els = boxes.map(makeEl);
    const calls: string[] = [];
    let stopSecond: () => void = () => {};
    const first = vi.fn((f: boolean) => calls.push(`1:${f}`));
    const second = vi.fn((f: boolean) => {
      calls.push(`2:${f}`);
      if (!f) stopSecond();
    });
    const third = vi.fn((f: boolean) => calls.push(`3:${f}`));
    watch(els[0]!, first);
    stopSecond = watch(els[1]!, second);
    watch(els[2]!, third);
    report([els[0]!, true], [els[1]!, true], [els[2]!, true]);
    for (const b of boxes) { b.top = 900; b.bottom = 1300; }
    window.dispatchEvent(new Event('scroll'));
    drain();
    expect(calls).toEqual(['1:true', '2:true', '3:true', '1:false', '2:false', '3:false']);
    for (const b of boxes) { b.top = 100; b.bottom = 500; }
    window.dispatchEvent(new Event('scroll'));
    drain();
    expect(second).toHaveBeenCalledTimes(2);
    expect(first).toHaveBeenCalledTimes(3);
    expect(third).toHaveBeenCalledTimes(3);
  });

  test('a watch that stops another watch during a measure keeps the stopped one from being called', () => {
    const boxes = [1, 2].map(() => ({ top: 100, bottom: 500 }));
    const a = makeEl(boxes[0]!);
    const b = makeEl(boxes[1]!);
    let stopB: () => void = () => {};
    const onB = vi.fn();
    watch(a, (f) => { if (!f) stopB(); });
    stopB = watch(b, onB);
    report([a, true], [b, true]);
    for (const box of boxes) { box.top = 900; box.bottom = 1300; }
    window.dispatchEvent(new Event('scroll'));
    drain();
    expect(onB.mock.calls).toEqual([[true]]);
  });

  test('a pending frame is cancelled when the last watch stops', () => {
    const area = makeEl({ top: 100, bottom: 500 });
    const stop = watch(area, vi.fn());
    report([area, true]);
    window.dispatchEvent(new Event('scroll'));
    expect(frames.size).toBe(1);
    stop();
    expect(frames.size).toBe(0);
  });

  test('a pending frame is cancelled when no watched area intersects any more', () => {
    const area = makeEl({ top: 100, bottom: 500 });
    watch(area, vi.fn());
    report([area, true]);
    window.dispatchEvent(new Event('scroll'));
    expect(frames.size).toBe(1);
    report([area, false]);
    expect(frames.size).toBe(0);
  });

  test('scrolls coalesce to one frame, and the frame reads the window once', () => {
    const area = makeEl({ top: 100, bottom: 500 });
    watch(area, vi.fn());
    report([area, true]);
    window.dispatchEvent(new Event('scroll'));
    window.dispatchEvent(new Event('scroll'));
    window.dispatchEvent(new Event('resize'));
    expect(frames.size).toBe(1);
  });

  test('the shared observer is disconnected with the last watch and remade by the next', () => {
    const a = makeEl({ top: 100, bottom: 500 });
    const b = makeEl({ top: 100, bottom: 500 });
    const stopA = watch(a, vi.fn());
    const stopB = watch(b, vi.fn());
    expect(FakeIO.instances).toHaveLength(1);
    stopA();
    expect(FakeIO.instances[0]!.disconnected).toBe(false);
    stopB();
    expect(FakeIO.instances[0]!.disconnected).toBe(true);
    watch(a, vi.fn());
    expect(FakeIO.instances).toHaveLength(2);
    expect(FakeIO.instances[1]!.disconnected).toBe(false);
    expect(FakeIO.instances[1]!.observed.has(a)).toBe(true);
  });

  test('the scroll and resize listeners are on the window only while some watched area intersects', () => {
    const a = makeEl({ top: 100, bottom: 500 });
    const b = makeEl({ top: 100, bottom: 500 });
    watch(a, vi.fn());
    watch(b, vi.fn());
    expect(listenerCount(addSpy, 'scroll')).toBe(0);
    report([a, true]);
    expect(listenerCount(addSpy, 'scroll')).toBe(1);
    expect(listenerCount(addSpy, 'resize')).toBe(1);
    const scrollCall = addSpy.mock.calls.find((c) => c[0] === 'scroll')!;
    expect(scrollCall[2]).toEqual({ capture: true, passive: true });
    report([b, true]);
    expect(listenerCount(addSpy, 'scroll')).toBe(1);
    report([a, false]);
    expect(listenerCount(removeSpy, 'scroll')).toBe(0);
    report([b, false]);
    expect(listenerCount(removeSpy, 'scroll')).toBe(1);
    expect(listenerCount(removeSpy, 'resize')).toBe(1);
    expect(removeSpy.mock.calls.find((c) => c[0] === 'scroll')![2]).toEqual({ capture: true });
  });

  test('stopping the last intersecting watch removes the listeners', () => {
    const a = makeEl({ top: 100, bottom: 500 });
    const stop = watch(a, vi.fn());
    report([a, true]);
    stop();
    expect(listenerCount(removeSpy, 'scroll')).toBe(1);
    expect(listenerCount(removeSpy, 'resize')).toBe(1);
  });

  test('a report of several targets records all of them before measuring any', () => {
    const a = makeEl({ top: 100, bottom: 500 });
    const b = makeEl({ top: 100, bottom: 500 });
    const bObservedWhenAChanged: boolean[] = [];
    watch(a, () => { bObservedWhenAChanged.push(FakeRO.instances.some((r) => r.observed.has(b))); });
    watch(b, vi.fn());
    report([a, true], [b, true]);
    // Read inside a's onChange: b's intersection must already be recorded then (it has a resize observer).
    expect(bObservedWhenAChanged).toEqual([true]);
  });

  test('a second watch on an already-reported area gets one immediate answer', () => {
    const area = makeEl({ top: 100, bottom: 500 });
    const first = vi.fn();
    const second = vi.fn();
    watch(area, first);
    report([area, true]);
    watch(area, second);
    expect(second.mock.calls).toEqual([[true]]);
    expect(first.mock.calls).toEqual([[true]]);
    expect(FakeIO.instances).toHaveLength(1);
  });

  test('stopping the first of two watches on one area leaves the second updating and the area observed', () => {
    const box = { top: 100, bottom: 500 };
    const area = makeEl(box);
    const first = vi.fn();
    const second = vi.fn();
    const stopFirst = watch(area, first);
    watch(area, second);
    report([area, true]);
    stopFirst();
    expect(FakeIO.instances[0]!.observed.has(area)).toBe(true);
    box.top = 900; box.bottom = 1300;
    window.dispatchEvent(new Event('scroll'));
    drain();
    expect(first.mock.calls).toEqual([[true]]);
    expect(second.mock.calls).toEqual([[true], [false]]);
  });

  test('stopping both watches on one area unobserves it', () => {
    const area = makeEl({ top: 100, bottom: 500 });
    const other = makeEl({ top: 100, bottom: 500 });
    const stop1 = watch(area, vi.fn());
    const stop2 = watch(area, vi.fn());
    watch(other, vi.fn());
    report([area, true]);
    const io = FakeIO.instances[0]!;
    stop1();
    expect(io.observed.has(area)).toBe(true);
    stop2();
    expect(io.observed.has(area)).toBe(false);
    expect(io.observed.has(other)).toBe(true);
  });

  test('stopping a watch whose area intersects disconnects its resize observer', () => {
    const area = makeEl({ top: 100, bottom: 500 });
    const stop = watch(area, vi.fn());
    report([area, true]);
    const ro = FakeRO.instances.find((r) => r.observed.has(area))!;
    expect(ro.disconnected).toBe(false);
    stop();
    expect(ro.disconnected).toBe(true);
    expect(ro.observed.has(area)).toBe(false);
  });

  test('after the last watch stops, a change of the HUD height calls nothing and measures nothing', async () => {
    const area = makeEl({ top: 100, bottom: 500 });
    const rect = vi.spyOn(area, 'getBoundingClientRect');
    const mutationDisconnect = vi.spyOn(MutationObserver.prototype, 'disconnect');
    const onChange = vi.fn();
    const stop = watch(area, onChange);
    report([area, true]);
    expect(onChange.mock.calls).toEqual([[true]]);
    expect(mutationDisconnect).not.toHaveBeenCalled();
    stop();
    // The HUD listener was the root watch's only listener, so releasing it drops that watch.
    expect(mutationDisconnect).toHaveBeenCalledTimes(1);
    mutationDisconnect.mockRestore();
    rect.mockClear();
    try {
      document.documentElement.style.setProperty('--kb-hud-measured', '300px');
      await Promise.resolve();
      await Promise.resolve();
      expect(onChange.mock.calls).toEqual([[true]]);
      expect(rect).not.toHaveBeenCalled();
    } finally {
      document.documentElement.style.removeProperty('--kb-hud-measured');
    }
  });
  test('a post taller than the clear view that fills it is framed, whatever the view\'s offset from the page top', () => {
    expect(framedNow({ top: -500, bottom: 2000 }, { top: 100, bottom: 900 })).toBe(true);
    expect(framedNow({ top: -500, bottom: 2000 }, { top: 100, bottom: 900 }, { top: 899, bottom: 900 })).toBe(true);
  });

  test('a burst point only touching the clear view\'s edge is not in it', () => {
    expect(framedNow({ top: 100, bottom: 500 }, { top: 100, bottom: 900 }, { top: 50, bottom: 100 })).toBe(false);
    expect(framedNow({ top: 100, bottom: 500 }, { top: 100, bottom: 900 }, { top: 899, bottom: 950 })).toBe(true);
  });

  test('the resize listener is added passive', () => {
    const a = makeEl({ top: 100, bottom: 500 });
    watch(a, vi.fn());
    report([a, true]);
    expect(addSpy.mock.calls.find((c) => c[0] === 'resize')![2]).toEqual({ passive: true });
  });

  test('a watch stopped by another\'s answer in the same report is not measured at all', () => {
    const a = makeEl({ top: 100, bottom: 500 });
    const b = makeEl({ top: 100, bottom: 500 });
    const rectB = vi.spyOn(b, 'getBoundingClientRect');
    const onB = vi.fn();
    let stopB: () => void = () => {};
    watch(a, () => stopB());
    stopB = watch(b, onB);
    report([a, true], [b, true]);
    expect(onB).not.toHaveBeenCalled();
    expect(rectB).not.toHaveBeenCalled();
  });

  test('a change of the HUD height says nothing for a watch whose area was never reported in the window', async () => {
    const area = makeEl({ top: 100, bottom: 500 });
    const onChange = vi.fn();
    watch(area, onChange);
    try {
      document.documentElement.style.setProperty('--kb-hud-measured', '300px');
      await Promise.resolve();
      await Promise.resolve();
      expect(onChange).not.toHaveBeenCalled();
    } finally {
      document.documentElement.style.removeProperty('--kb-hud-measured');
    }
  });

  test('an area reported out on its first report makes no resize observer', () => {
    const area = makeEl({ top: 100, bottom: 500 });
    watch(area, vi.fn());
    report([area, false]);
    expect(FakeRO.instances).toHaveLength(0);
  });

  test('a browser without ResizeObserver still watches: the report is answered and nothing throws', () => {
    vi.stubGlobal('ResizeObserver', undefined);
    const area = makeEl({ top: 100, bottom: 500 });
    const onChange = vi.fn();
    watch(area, onChange);
    expect(() => report([area, true])).not.toThrow();
    expect(onChange.mock.calls).toEqual([[true]]);
  });

  test('a second watch on an area nothing has reported yet waits for the report with the first', () => {
    const area = makeEl({ top: 100, bottom: 500 });
    const first = vi.fn();
    const second = vi.fn();
    watch(area, first);
    watch(area, second);
    expect(second).not.toHaveBeenCalled();
    expect(first).not.toHaveBeenCalled();
    report([area, true]);
    expect(second.mock.calls).toEqual([[true]]);
  });

  test('a report of an area no watch is left on is ignored', () => {
    const a = makeEl({ top: 100, bottom: 500 });
    const b = makeEl({ top: 100, bottom: 500 });
    const stopA = watch(a, vi.fn());
    const onB = vi.fn();
    watch(b, onB);
    stopA();
    expect(() => report([a, true], [b, true])).not.toThrow();
    expect(onB.mock.calls).toEqual([[true]]);
  });

  test('stopping a watch twice unobserves its area once', () => {
    const a = makeEl({ top: 100, bottom: 500 });
    const b = makeEl({ top: 100, bottom: 500 });
    const unobserve = vi.spyOn(FakeIO.prototype, 'unobserve');
    const stopA = watch(a, vi.fn());
    watch(b, vi.fn());
    stopA();
    stopA();
    expect(unobserve).toHaveBeenCalledTimes(1);
    unobserve.mockRestore();
  });

  test('a frame is cancelled only when one is pending, and a pending one is kept while an area still intersects', () => {
    const cancel = vi.fn((id: number) => { frames.delete(id); });
    vi.stubGlobal('cancelAnimationFrame', cancel);
    const a = makeEl({ top: 100, bottom: 500 });
    const b = makeEl({ top: 100, bottom: 500 });
    watch(a, vi.fn());
    watch(b, vi.fn());
    report([a, true]);
    report([a, false]);
    expect(cancel).not.toHaveBeenCalled();
    report([a, true]);
    window.dispatchEvent(new Event('scroll'));
    expect(frames.size).toBe(1);
    report([b, true]);
    expect(frames.size).toBe(1);
    expect(cancel).not.toHaveBeenCalled();
  });

  test('a fresh module listens as soon as an area is reported in the window', async () => {
    vi.resetModules();
    const fresh = await import('./framed.ts');
    const area = makeEl({ top: 100, bottom: 500 });
    stops.push(fresh.watchFramed(area, vi.fn()));
    report([area, true]);
    expect(listenerCount(addSpy, 'scroll')).toBe(1);
    expect(listenerCount(addSpy, 'resize')).toBe(1);
  });
});
