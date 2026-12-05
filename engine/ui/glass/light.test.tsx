/**
 * The light (engine/ui/glass/light.ts; the glass look plan, Task 4; the glass language design, section 6): one pointer listener and one
 * animation frame loop for the page, running only while a pane is mounted, the device hovers and motion is not reduced. These read the
 * module against a stand-in window and clock, so every listener and every frame is counted: what the light looks like on a pane is
 * e2e/light.spec.ts's, in a real browser.
 */
import { cleanup, render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createLight, LIT_SELECTOR, useLight, type LightWindow } from './light.ts';

/** A stand-in window: listeners and frames counted, a clock the test turns, and media the test sets. */
function standIn(media: { hover: boolean; reduce: boolean } = { hover: true, reduce: false }) {
  const listeners = new Map<string, Set<EventListener>>();
  let next = 1;
  const frames = new Map<number, FrameRequestCallback>();
  const root = document.createElement('div');
  const queries = new Map<string, Set<() => void>>();
  const win = {
    innerWidth: 1000,
    innerHeight: 800,
    document: { documentElement: root },
    addEventListener: (type: string, fn: EventListener) => { (listeners.get(type) ?? listeners.set(type, new Set()).get(type)!).add(fn); },
    removeEventListener: (type: string, fn: EventListener) => { listeners.get(type)?.delete(fn); },
    requestAnimationFrame: (fn: FrameRequestCallback) => { frames.set(next, fn); return next++; },
    cancelAnimationFrame: (id: number) => { frames.delete(id); },
    matchMedia: (q: string) => ({
      get matches() { return q.includes('hover') ? media.hover : media.reduce; },
      addEventListener: (_: string, fn: () => void) => { (queries.get(q) ?? queries.set(q, new Set()).get(q)!).add(fn); },
      removeEventListener: (_: string, fn: () => void) => { queries.get(q)?.delete(fn); },
    }),
  } as unknown as LightWindow;
  const count = (type: string) => listeners.get(type)?.size ?? 0;
  const total = () => [...listeners.values()].reduce((n, s) => n + s.size, 0) + [...queries.values()].reduce((n, s) => n + s.size, 0);
  /** Runs the frames pending now (a frame requested while it runs waits for the next call). */
  const tick = () => { const due = [...frames.entries()]; frames.clear(); for (const [, fn] of due) fn(0); };
  const move = (clientX: number, clientY: number, over: EventTarget | null = null, pointerType = 'mouse') => {
    for (const fn of listeners.get('pointermove') ?? []) fn({ clientX, clientY, pointerType, target: over } as unknown as Event);
  };
  const out = (relatedTarget: EventTarget | null) => { for (const fn of listeners.get('pointerout') ?? []) fn({ relatedTarget } as unknown as Event); };
  return { win, count, total, pending: () => frames.size, tick, move, out, media, root, queries };
}

/** An element whose box is where the test says. */
function boxed(left: number, top: number, width = 200, height = 100): HTMLElement {
  const el = document.createElement('div');
  el.getBoundingClientRect = () => ({ left, top, right: left + width, bottom: top + height, width, height, x: left, y: top, toJSON: () => ({}) });
  return el;
}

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

  test('the last receiver leaving removes every listener and cancels the frame', () => {
    const s = standIn();
    const light = createLight(s.win);
    const off1 = light.register(boxed(0, 0), vi.fn());
    const off2 = light.register(boxed(0, 0), vi.fn());
    s.move(30, 30);
    expect(s.pending()).toBe(1);
    off1();
    expect(s.count('pointermove')).toBe(1);
    off2();
    expect(s.total()).toBe(0);
    expect(s.pending()).toBe(0);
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
    s.move(310, 210, inner);
    arrive(s);
    expect(button.style.getPropertyValue('--kb-light-x')).toBe('10px');
    expect(button.style.getPropertyValue('--kb-light-y')).toBe('10px');
    s.move(900, 700, document.body);
    arrive(s);
    expect(button.style.getPropertyValue('--kb-light-x')).toBe('');
    expect(LIT_SELECTOR).toBe('.kb-glass-button, .kb-glass-tab, .kb-glass-lit');
  });
});

describe('useLight', () => {
  test('registers for the component\'s life and writes the element\'s own two properties, never the root\'s', () => {
    const s = standIn();
    const light = createLight(s.win);
    function Lit() {
      const ref = useRef<HTMLDivElement>(null);
      useLight(ref, undefined, light);
      return <div ref={ref} data-testid="lit" />;
    }
    const { getByTestId, unmount } = render(<Lit />);
    const el = getByTestId('lit');
    el.getBoundingClientRect = () => ({ left: 20, top: 10, right: 220, bottom: 110, width: 200, height: 100, x: 20, y: 10, toJSON: () => ({}) });
    expect(s.count('pointermove')).toBe(1);
    s.move(120, 60);
    arrive(s);
    expect(el.style.getPropertyValue('--kb-light-x')).toBe('100px');
    expect(el.style.getPropertyValue('--kb-light-y')).toBe('50px');
    expect(document.documentElement.style.getPropertyValue('--kb-light-x')).toBe('');
    s.out(null);
    expect(el.style.getPropertyValue('--kb-light-x')).toBe('');
    unmount();
    expect(s.total()).toBe(0);
  });
});
