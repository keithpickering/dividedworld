/**
 * The light (engine/ui/glass/light.ts; the glass look plan, Task 4; the glass language design, section 6): one pointer listener and one
 * animation frame loop for the page, running only while a pane is mounted, the device hovers and motion is not reduced. These read the
 * module against a stand-in window and clock, so every listener and every frame is counted: what the light looks like on a pane is
 * e2e/light.spec.ts's, in a real browser.
 */
import { cleanup, render } from '@testing-library/react';
import { useCallback, useLayoutEffect, useState } from 'react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createLight, LIT_SELECTOR, useLight, type LightWindow } from './light.ts';

/** A stand-in window: listeners and frames counted, a clock the test turns, and media the test sets. */
function standIn(media: { hover: boolean; reduce: boolean; io?: boolean; mo?: boolean } = { hover: true, reduce: false }) {
  const listeners = new Map<string, Set<EventListener>>();
  let next = 1;
  const frames = new Map<number, FrameRequestCallback>();
  const root = document.createElement('div');
  const queries = new Map<string, Set<() => void>>();
  /** A stand-in IntersectionObserver the test drives: it says which elements it watches and reports on request. */
  const watched = new Set<Element>();
  const ioCallbacks = new Set<IntersectionObserverCallback>();
  class FakeIntersectionObserver {
    constructor(private readonly cb: IntersectionObserverCallback) { ioCallbacks.add(cb); }
    observe(el: Element) { watched.add(el); }
    unobserve(el: Element) { watched.delete(el); }
    disconnect() { watched.clear(); ioCallbacks.delete(this.cb); }
  }
  const win = {
    innerWidth: 1000,
    innerHeight: 800,
    document: { documentElement: root },
    addEventListener: (type: string, fn: EventListener) => { (listeners.get(type) ?? listeners.set(type, new Set()).get(type)!).add(fn); },
    removeEventListener: (type: string, fn: EventListener) => { listeners.get(type)?.delete(fn); },
    requestAnimationFrame: (fn: FrameRequestCallback) => { frames.set(next, fn); return next++; },
    cancelAnimationFrame: (id: number) => { frames.delete(id); },
    ...(media.mo === false ? {} : { MutationObserver: globalThis.MutationObserver }),
    ...(media.io ? { IntersectionObserver: FakeIntersectionObserver } : {}),
    matchMedia: (q: string) => ({
      get matches() { return q.includes('hover') ? media.hover : media.reduce; },
      addEventListener: (_: string, fn: () => void) => { (queries.get(q) ?? queries.set(q, new Set()).get(q)!).add(fn); },
      removeEventListener: (type: string, fn: () => void) => { if (type === 'change') queries.get(q)?.delete(fn); },
    }),
  } as unknown as LightWindow;
  const count = (type: string) => listeners.get(type)?.size ?? 0;
  const total = () => [...listeners.values()].reduce((n, s) => n + s.size, 0) + [...queries.values()].reduce((n, s) => n + s.size, 0);
  /** Runs the frames pending now (a frame requested while it runs waits for the next call). */
  const tick = () => { const due = [...frames.entries()]; frames.clear(); for (const [, fn] of due) fn(0); };
  const move = (clientX: number, clientY: number, over: EventTarget | null = null, pointerType = 'mouse') => {
    for (const fn of listeners.get('pointermove') ?? []) fn({ clientX, clientY, pointerType, target: over } as unknown as Event);
  };
  const out = (relatedTarget: EventTarget | null, pointerType = 'mouse') => { for (const fn of listeners.get('pointerout') ?? []) fn({ relatedTarget, pointerType } as unknown as Event); };
  /** Tells the observer which watched elements are on screen. */
  const intersect = (states: [Element, boolean][]) => { for (const cb of ioCallbacks) cb(states.map(([target, isIntersecting]) => ({ target, isIntersecting }) as IntersectionObserverEntry), {} as IntersectionObserver); };
  return { win, watched, intersect, count, total, pending: () => frames.size, tick, move, out, media, root, queries };
}

/** An element whose box is where the test says. */
function boxed(left: number, top: number, width = 200, height = 100): HTMLElement {
  const el = document.createElement('div');
  el.getBoundingClientRect = () => ({ left, top, right: left + width, bottom: top + height, width, height, x: left, y: top, toJSON: () => ({}) });
  return el;
}

/** Lets the task that is running end, as a React commit's does: what waits on it (a queued microtask) runs. */
const settle = () => new Promise<void>((done) => { setTimeout(done, 0); });

/** Runs frames until the light has arrived (there is no frame pending). */
function arrive(s: ReturnType<typeof standIn>) { for (let i = 0; i < 200 && s.pending() > 0; i++) s.tick(); }

afterEach(cleanup);

describe('the light', () => {
  test('keeps no listener and no frame while nothing is registered', () => {
    const s = standIn();
    createLight(s.win);
    expect(s.total()).toBe(0);
    s.move(10, 10);
    expect(s.pending()).toBe(0);
  });

  test('a move writes each receiver its own box coordinates after a frame', () => {
    const s = standIn();
    const light = createLight(s.win);
    const a = boxed(100, 50);
    const b = boxed(400, 300);
    const wa = vi.fn();
    const wb = vi.fn();
    light.register(a, wa);
    light.register(b, wb);
    expect(s.count('pointermove')).toBe(1);
    s.move(500, 350);
    expect(wa).not.toHaveBeenCalled();
    arrive(s);
    expect(wa).toHaveBeenLastCalledWith(400, 300);
    expect(wb).toHaveBeenLastCalledWith(100, 50);
    expect(s.pending()).toBe(0);
  });

  test('eases toward the pointer over several frames, and stops when it has arrived', () => {
    const s = standIn();
    const light = createLight(s.win);
    const w = vi.fn();
    light.register(boxed(0, 0), w);
    s.move(0, 0);
    arrive(s);
    w.mockClear();
    s.move(400, 0);
    s.tick();
    const first = w.mock.calls.at(-1)![0] as number;
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThan(400);
    arrive(s);
    expect(w).toHaveBeenLastCalledWith(400, 0);
    expect(s.pending()).toBe(0);
    s.move(400, 0);
    expect(s.pending()).toBe(1);
  });

  test('does not call a receiver whose element is off the screen', () => {
    const s = standIn();
    const light = createLight(s.win);
    const w = vi.fn();
    light.register(boxed(100, 5000), w);
    s.move(10, 10);
    arrive(s);
    expect(w).not.toHaveBeenCalled();
  });

  test('writes nothing under reduced motion, the root\'s mark or the device\'s, and nothing where the device does not hover', () => {
    const device = standIn({ hover: true, reduce: true });
    createLight(device.win).register(boxed(0, 0), vi.fn());
    expect(device.count('pointermove')).toBe(0);

    const marked = standIn();
    marked.root.setAttribute('data-kb-motion', 'reduce');
    const wm = vi.fn();
    createLight(marked.win).register(boxed(0, 0), wm);
    expect(marked.count('pointermove')).toBe(0);
    marked.move(5, 5);
    arrive(marked);
    expect(wm).not.toHaveBeenCalled();

    const overridden = standIn({ hover: true, reduce: true });
    overridden.root.setAttribute('data-kb-motion', 'full');
    createLight(overridden.win).register(boxed(0, 0), vi.fn());
    expect(overridden.count('pointermove')).toBe(1);

    const touch = standIn({ hover: false, reduce: false });
    createLight(touch.win).register(boxed(0, 0), vi.fn());
    expect(touch.count('pointermove')).toBe(0);
  });

  test('the last receiver leaving removes every listener and cancels the frame', async () => {
    const s = standIn();
    const light = createLight(s.win);
    const off1 = light.register(boxed(0, 0), vi.fn());
    const off2 = light.register(boxed(0, 0), vi.fn());
    s.move(30, 30);
    expect(s.pending()).toBe(1);
    off1();
    expect(s.count('pointermove')).toBe(1);
    off2();
    /* It parks once the commit that removed it is over (#1866): a receiver registered in the same commit keeps it running. */
    await settle();
    expect(s.total()).toBe(0);
    expect(s.pending()).toBe(0);
  });

  test('the last receiver leaving in the same task as a condition stopping hold parks the light and leaves no watcher behind', async () => {
    const s = standIn();
    const light = createLight(s.win);
    const off = light.register(boxed(0, 0), vi.fn());
    s.move(30, 30);
    arrive(s);
    /* Reduced motion is set and the pane unmounts before the media's change event has run. */
    s.media.reduce = true;
    off();
    await settle();
    expect(s.total()).toBe(0);
  });

  test('the light parks again each time its last receiver leaves, not only the first', async () => {
    const s = standIn();
    const light = createLight(s.win);
    for (let round = 0; round < 2; round++) {
      const off = light.register(boxed(0, 0), vi.fn());
      expect(s.count('pointermove')).toBe(1);
      off();
      await settle();
      expect(s.total()).toBe(0);
    }
  });

  test('where the window has no MutationObserver the light still runs, and parks', async () => {
    const s = standIn({ hover: true, reduce: false, mo: false });
    const light = createLight(s.win);
    const w = vi.fn();
    const off = light.register(boxed(0, 0), w);
    s.move(30, 20);
    arrive(s);
    expect(w).toHaveBeenLastCalledWith(30, 20);
    off();
    await settle();
    expect(s.total()).toBe(0);
  });

  test('a receiver registered while the light is lit is written at once, in its own box, with no move and no frame (#1866)', () => {
    const s = standIn();
    const light = createLight(s.win);
    light.register(boxed(0, 0), vi.fn());
    s.move(300, 200);
    arrive(s);
    const w = vi.fn();
    light.register(boxed(100, 50), w);
    expect(w).toHaveBeenLastCalledWith(200, 150);
    expect(s.pending()).toBe(0);
  });

  test('a receiver registered before the light has a place, or off the screen, is written nothing at once', () => {
    const s = standIn();
    const light = createLight(s.win);
    const first = vi.fn();
    light.register(boxed(0, 0), first);
    expect(first).not.toHaveBeenCalled();
    s.move(300, 200);
    arrive(s);
    const off = vi.fn();
    light.register(boxed(2000, 50), off);
    expect(off).not.toHaveBeenCalled();
  });

  test('a screen change that removes every receiver and registers the next in one go never parks the light (#1866)', async () => {
    const s = standIn();
    const light = createLight(s.win);
    const leaving = light.register(boxed(0, 0), vi.fn());
    s.move(300, 200);
    arrive(s);
    /* One commit: the leaving screen's panes go, then the arriving screen's register. */
    leaving();
    const w = vi.fn();
    light.register(boxed(100, 50), w);
    expect(w).toHaveBeenLastCalledWith(200, 150);
    await settle();
    expect(s.count('pointermove')).toBe(1);
    expect(s.count('pointerout')).toBe(1);
    expect(w).not.toHaveBeenCalledWith(null);
  });

  test('the last receiver leaving and a new one registering after the commit is over parks, and the new one waits for a move', async () => {
    const s = standIn();
    const light = createLight(s.win);
    const leaving = light.register(boxed(0, 0), vi.fn());
    s.move(300, 200);
    arrive(s);
    leaving();
    await settle();
    expect(s.total()).toBe(0);
    const w = vi.fn();
    light.register(boxed(100, 50), w);
    expect(w).not.toHaveBeenCalled();
    s.move(150, 100);
    arrive(s);
    expect(w).toHaveBeenLastCalledWith(50, 50);
  });

  test('a pointer leaving the window clears each receiver, and the next move writes again', () => {
    const s = standIn();
    const light = createLight(s.win);
    const w = vi.fn();
    light.register(boxed(0, 0), w);
    s.move(40, 40);
    arrive(s);
    s.out(document.body);
    expect(w).not.toHaveBeenLastCalledWith(null);
    s.out(null);
    expect(w).toHaveBeenLastCalledWith(null);
    expect(s.pending()).toBe(0);
    s.move(60, 60);
    arrive(s);
    expect(w).toHaveBeenLastCalledWith(60, 60);
  });

  test('a touch pointer is not the light', () => {
    const s = standIn();
    const w = vi.fn();
    createLight(s.win).register(boxed(0, 0), w);
    s.move(10, 10, null, 'touch');
    expect(s.pending()).toBe(0);
  });

  test('conditions stopping hold clear the receivers and drop the pointer listener; they returning bring it back', () => {
    const s = standIn();
    const light = createLight(s.win);
    const w = vi.fn();
    light.register(boxed(0, 0), w);
    s.move(10, 10);
    arrive(s);
    s.media.reduce = true;
    for (const fn of s.queries.get('(prefers-reduced-motion: reduce)') ?? []) fn();
    expect(w).toHaveBeenLastCalledWith(null);
    expect(s.count('pointermove')).toBe(0);
    s.media.reduce = false;
    for (const fn of s.queries.get('(prefers-reduced-motion: reduce)') ?? []) fn();
    expect(s.count('pointermove')).toBe(1);
  });

  test('writes the light into the one lit control under the pointer, and clears it when the pointer leaves it', () => {
    const s = standIn();
    const light = createLight(s.win);
    light.register(boxed(0, 0), vi.fn());
    const button = boxed(300, 200, 80, 30);
    button.className = 'kb-glass-button';
    const inner = document.createElement('span');
    button.append(inner);
    document.body.append(button);
    s.move(310, 210, inner);
    arrive(s);
    expect(button.style.getPropertyValue('--kb-light-x')).toBe('10px');
    expect(button.style.getPropertyValue('--kb-light-y')).toBe('10px');
    s.move(900, 700, document.body);
    arrive(s);
    expect(button.style.getPropertyValue('--kb-light-x')).toBe('');
    expect(LIT_SELECTOR).toBe('.kb-glass-button, .kb-glass-tab, .kb-glass-lit');
    button.remove();
  });

  test('a lit control that says its host (`data-kb-lit-host`) has the light written into the host, in the host\'s own box', () => {
    const s = standIn();
    const light = createLight(s.win);
    light.register(boxed(0, 0), vi.fn());
    /* A row whose link is the lit control and whose fill is the row's: the light is the row's, not the link's. */
    const row = boxed(100, 300, 800, 60);
    row.setAttribute('data-kb-lit-host', '');
    const link = boxed(120, 310, 90, 20);
    link.className = 'kb-glass-lit';
    const hit = document.createElement('span');
    link.append(hit);
    row.append(link);
    document.body.append(row);
    s.move(400, 320, hit);
    arrive(s);
    expect(row.style.getPropertyValue('--kb-light-x')).toBe('300px');
    expect(row.style.getPropertyValue('--kb-light-y')).toBe('20px');
    expect(link.style.getPropertyValue('--kb-light-x')).toBe('');
    s.move(900, 700, document.body);
    arrive(s);
    expect(row.style.getPropertyValue('--kb-light-x')).toBe('');
    row.remove();
  });

  test('a host has the light written into it wherever the pointer is on it, not only over its lit control (#1496: the name is the link)', () => {
    const s = standIn();
    const light = createLight(s.win);
    light.register(boxed(0, 0), vi.fn());
    const row = boxed(100, 300, 800, 60);
    row.setAttribute('data-kb-lit-host', '');
    const link = boxed(120, 310, 90, 20);
    link.className = 'kb-glass-lit';
    const cell = boxed(500, 300, 100, 60);
    row.append(link, cell);
    document.body.append(row);
    s.move(550, 320, cell);
    arrive(s);
    expect(row.style.getPropertyValue('--kb-light-x')).toBe('450px');
    expect(row.style.getPropertyValue('--kb-light-y')).toBe('20px');
    expect(link.style.getPropertyValue('--kb-light-x')).toBe('');
    s.move(900, 700, document.body);
    arrive(s);
    expect(row.style.getPropertyValue('--kb-light-x')).toBe('');
    row.remove();
  });

  test('a lit control inside a parked region (`data-kb-parked`) is never written, and one beside it still is', () => {
    const s = standIn();
    const light = createLight(s.win);
    light.register(boxed(0, 0), vi.fn());
    const bar = boxed(0, 500, 800, 100);
    bar.setAttribute('data-kb-parked', '');
    const inside = boxed(300, 520, 80, 30);
    inside.className = 'kb-glass-lit';
    const hit = document.createElement('span');
    inside.append(hit);
    bar.append(inside);
    const beside = boxed(300, 200, 80, 30);
    beside.className = 'kb-glass-lit';
    document.body.append(bar, beside);
    s.move(310, 530, hit);
    arrive(s);
    expect(inside.style.getPropertyValue('--kb-light-x')).toBe('');
    expect(inside.style.getPropertyValue('--kb-light-y')).toBe('');
    s.move(310, 210, beside);
    arrive(s);
    expect(beside.style.getPropertyValue('--kb-light-x')).toBe('10px');
    bar.remove();
    beside.remove();
  });

  test('a lit host (`data-kb-lit-host`) inside a parked region is parked too, as is a parked region inside a host: nothing in a parked region is written (intended)', () => {
    const s = standIn();
    const light = createLight(s.win);
    light.register(boxed(0, 0), vi.fn());
    const bar = boxed(0, 500, 800, 100);
    bar.setAttribute('data-kb-parked', '');
    const host = boxed(300, 520, 80, 30);
    host.setAttribute('data-kb-lit-host', '');
    const plate = boxed(300, 520, 40, 30);
    plate.className = 'kb-glass-lit';
    host.append(plate);
    bar.append(host);
    const outer = boxed(100, 100, 400, 100);
    outer.setAttribute('data-kb-lit-host', '');
    const quiet = boxed(120, 120, 80, 30);
    quiet.setAttribute('data-kb-parked', '');
    outer.append(quiet);
    document.body.append(bar, outer);
    s.move(310, 530, plate);
    arrive(s);
    expect(host.style.getPropertyValue('--kb-light-x')).toBe('');
    expect(plate.style.getPropertyValue('--kb-light-x')).toBe('');
    s.move(130, 130, quiet);
    arrive(s);
    expect(outer.style.getPropertyValue('--kb-light-x')).toBe('');
    s.move(450, 150, outer);
    arrive(s);
    expect(outer.style.getPropertyValue('--kb-light-x')).toBe('350px');
    bar.remove();
    outer.remove();
  });

  test('a lit control that has left the document is dropped, not written', () => {
    const s = standIn();
    createLight(s.win).register(boxed(0, 0), vi.fn());
    const button = boxed(300, 200, 80, 30);
    button.className = 'kb-glass-button';
    document.body.append(button);
    s.move(310, 210, button);
    arrive(s);
    expect(button.style.getPropertyValue('--kb-light-x')).toBe('10px');
    button.style.removeProperty('--kb-light-x');
    const read = vi.spyOn(button, 'getBoundingClientRect');
    button.remove();
    s.move(320, 220, button);
    arrive(s);
    expect(read).not.toHaveBeenCalled();
    expect(button.style.getPropertyValue('--kb-light-x')).toBe('');
  });

  test('a touch pointerout does not clear the light', () => {
    const s = standIn();
    const w = vi.fn();
    createLight(s.win).register(boxed(0, 0), w);
    s.move(40, 40);
    arrive(s);
    w.mockClear();
    s.out(null, 'touch');
    expect(w).not.toHaveBeenCalled();
  });

  test('the root\'s motion mark changing clears and stops the light, and back to full brings it back', async () => {
    const s = standIn();
    const w = vi.fn();
    createLight(s.win).register(boxed(0, 0), w);
    expect(s.count('pointermove')).toBe(1);
    s.move(10, 10);
    arrive(s);
    s.root.setAttribute('data-kb-motion', 'reduce');
    await Promise.resolve();
    expect(w).toHaveBeenLastCalledWith(null);
    expect(s.count('pointermove')).toBe(0);
    s.root.setAttribute('data-kb-motion', 'full');
    await Promise.resolve();
    expect(s.count('pointermove')).toBe(1);
    s.move(20, 20);
    arrive(s);
    expect(w).toHaveBeenLastCalledWith(20, 20);
  });
});

describe('the receivers on screen', () => {
  test('an off-screen receiver\'s box is never read during a frame, and is read again once it is on screen', () => {
    const s = standIn({ hover: true, reduce: false, io: true });
    const light = createLight(s.win);
    const near = boxed(0, 0);
    const far = boxed(0, 5000);
    const read = vi.spyOn(far, 'getBoundingClientRect');
    const wf = vi.fn();
    light.register(near, vi.fn());
    light.register(far, wf);
    expect(s.watched.size).toBe(2);
    s.intersect([[near, true], [far, false]]);
    s.move(10, 10);
    arrive(s);
    expect(read).not.toHaveBeenCalled();
    expect(wf).not.toHaveBeenCalled();
    s.intersect([[far, true]]);
    s.move(20, 20);
    arrive(s);
    expect(read).toHaveBeenCalled();
  });

  test('a receiver the observer has not reported yet is read, and one that leaves is no longer watched', () => {
    const s = standIn({ hover: true, reduce: false, io: true });
    const light = createLight(s.win);
    const el = boxed(0, 0);
    const w = vi.fn();
    const off = light.register(el, w);
    s.move(10, 10);
    arrive(s);
    expect(w).toHaveBeenLastCalledWith(10, 10);
    off();
    expect(s.watched.size).toBe(0);
  });

  test('where the window has no IntersectionObserver every receiver is read, as before', () => {
    const s = standIn();
    const light = createLight(s.win);
    const far = boxed(0, 5000);
    const read = vi.spyOn(far, 'getBoundingClientRect');
    light.register(far, vi.fn());
    s.move(10, 10);
    arrive(s);
    expect(read).toHaveBeenCalled();
  });
});

describe('useLight', () => {
  function stubBox(el: HTMLElement | null, left = 20, top = 10) {
    if (el) el.getBoundingClientRect = () => ({ left, top, right: left + 200, bottom: top + 100, width: 200, height: 100, x: left, y: top, toJSON: () => ({}) });
  }

  test('registers for the component\'s life and writes the element\'s own two properties, never the root\'s', async () => {
    const s = standIn();
    const light = createLight(s.win);
    function Lit() {
      const [node, setNode] = useState<HTMLDivElement | null>(null);
      useLight(node, undefined, light);
      return <div ref={setNode} data-testid="lit" />;
    }
    const { getByTestId, unmount } = render(<Lit />);
    const el = getByTestId('lit');
    stubBox(el);
    expect(s.count('pointermove')).toBe(1);
    s.move(120, 60);
    arrive(s);
    expect(el.style.getPropertyValue('--kb-light-x')).toBe('100px');
    expect(el.style.getPropertyValue('--kb-light-y')).toBe('50px');
    expect(document.documentElement.style.getPropertyValue('--kb-light-x')).toBe('');
    s.out(null);
    expect(el.style.getPropertyValue('--kb-light-x')).toBe('');
    unmount();
    await settle();
    expect(s.total()).toBe(0);
  });

  test('an inline write does not re-register every render, and the latest write is the one called', () => {
    const s = standIn();
    const light = createLight(s.win);
    const register = vi.spyOn(light, 'register');
    const calls: string[] = [];
    function Lit({ tag }: { readonly tag: string }) {
      const [node, setNode] = useState<HTMLDivElement | null>(null);
      useLight(node, (x) => { calls.push(`${tag}:${x}`); }, light);
      return <div ref={setNode} data-testid="lit" />;
    }
    const { getByTestId, rerender } = render(<Lit tag="a" />);
    stubBox(getByTestId('lit'), 0, 0);
    s.move(5, 5);
    arrive(s);
    rerender(<Lit tag="b" />);
    rerender(<Lit tag="c" />);
    expect(register).toHaveBeenCalledTimes(1);
    expect(calls.includes('null')).toBe(false);
    s.move(9, 9);
    arrive(s);
    expect(calls.at(-1)).toBe('c:9');
  });

  test('an element mounting while the light is lit is written before the browser paints it: in the commit, ahead of any passive effect (#1866)', () => {
    const s = standIn();
    const light = createLight(s.win);
    const off = light.register(boxed(0, 0), vi.fn());
    s.move(120, 60);
    arrive(s);
    const seen: string[] = [];
    function Lit() {
      const [node, setNode] = useState<HTMLDivElement | null>(null);
      const ref = useCallback((n: HTMLDivElement | null) => { stubBox(n); setNode(n); }, []);
      useLight(node, undefined, light);
      /* A layout effect declared after the light's runs in the same commit, before paint: what it reads of the pane is what the first frame draws. */
      useLayoutEffect(() => { if (node) seen.push(node.style.getPropertyValue('--kb-light-x')); }, [node]);
      return <div ref={ref} data-testid="lit" />;
    }
    render(<Lit />);
    expect(seen).toEqual(['100px']);
    off();
  });

  test('a screen change swaps every pane in one commit and the arriving pane is lit where the pointer already is, with no move (#1866)', async () => {
    const s = standIn();
    const light = createLight(s.win);
    function Lit({ name }: { readonly name: string }) {
      const [node, setNode] = useState<HTMLDivElement | null>(null);
      const ref = useCallback((n: HTMLDivElement | null) => { stubBox(n); setNode(n); }, []);
      useLight(node, undefined, light);
      return <div ref={ref} data-testid={name} />;
    }
    const { getByTestId, rerender } = render(<Lit key="a" name="a" />);
    s.move(120, 60);
    arrive(s);
    expect(getByTestId('a').style.getPropertyValue('--kb-light-x')).toBe('100px');
    rerender(<Lit key="b" name="b" />);
    const arriving = getByTestId('b');
    expect(arriving.style.getPropertyValue('--kb-light-x')).toBe('100px');
    expect(arriving.style.getPropertyValue('--kb-light-y')).toBe('50px');
    await settle();
    expect(s.count('pointermove')).toBe(1);
    expect(arriving.style.getPropertyValue('--kb-light-x')).toBe('100px');
  });

  test('when the element changes, the old one is unregistered and the new one is registered', () => {
    const s = standIn();
    const light = createLight(s.win);
    function Lit({ as: Tag }: { readonly as: 'div' | 'section' }) {
      const [node, setNode] = useState<HTMLElement | null>(null);
      const ref = useCallback((n: HTMLElement | null) => { setNode(n); }, []);
      useLight(node, undefined, light);
      return <Tag ref={ref} data-testid="lit" />;
    }
    const { getByTestId, rerender } = render(<Lit as="div" />);
    const first = getByTestId('lit');
    rerender(<Lit as="section" />);
    const second = getByTestId('lit');
    expect(second).not.toBe(first);
    stubBox(first, 0, 0);
    stubBox(second, 0, 0);
    s.move(7, 8);
    arrive(s);
    expect(second.style.getPropertyValue('--kb-light-x')).toBe('7px');
    expect(first.style.getPropertyValue('--kb-light-x')).toBe('');
  });
});
