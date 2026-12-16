/**
 * The window's drawn scrollbar (WindowScrollbar.tsx), against a fake scroll source and fake timers: the thumb follows the source, a drag
 * scrolls, a held track press pages and stops at the pointer, a held arrow repeats and stops on release or leave, only the primary
 * button presses, nothing is drawn maximized, and it is hidden from the accessibility tree with no tab stop.
 * Geometry: the bar is 600px high, so its track is 568 (between two 16px arrows) and sits 100px down the screen; the content is five views.
 */
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { ScrollSource } from './scroll-source.ts';
import { WindowScrollbar } from './WindowScrollbar.tsx';

function fakeSource(init: { view: number; content: number; scroll: number }) {
  const state = { ...init };
  const listeners = new Set<() => void>();
  const source: ScrollSource & { reads: number; to: number[] } = {
    reads: 0,
    to: [],
    read() { this.reads++; return { ...state }; },
    scrollTo(y) { this.to.push(y); state.scroll = y; listeners.forEach((f) => f()); },
    subscribe(f) { listeners.add(f); return () => { listeners.delete(f); }; },
  };
  return { source, state, notify: () => listeners.forEach((f) => f()), listeners };
}

let windowed = true;
let changed: (() => void) | null = null;
/** The browser window crossing the windowed width, as matchMedia reports it. */
const cross = (to: boolean) => act(() => { windowed = to; changed?.(); });
const heights: Record<string, number> = { 'kb-wsb': 600, 'kb-wsb-track': 568 };
beforeEach(() => {
  windowed = true;
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'requestAnimationFrame', 'cancelAnimationFrame'] });
  changed = null;
  vi.stubGlobal('matchMedia', () => ({
    get matches() { return windowed; },
    addEventListener: (_: string, f: () => void) => { changed = f; },
    removeEventListener: () => { changed = null; },
  }));
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) { return heights[this.className.split(' ')[0]!] ?? 0; });
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const top = this.classList.contains('kb-wsb-track') ? 100 : 0;
    return { top, bottom: top + 568, left: 0, right: 16, width: 16, height: 568, x: 0, y: top, toJSON: () => ({}) };
  });
  HTMLElement.prototype.setPointerCapture = vi.fn();
  HTMLElement.prototype.releasePointerCapture = vi.fn();
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const frame = () => act(() => { vi.advanceTimersByTime(20); });
const bar = (c: HTMLElement) => c.querySelector('.kb-wsb') as HTMLElement;
const part = (c: HTMLElement, cls: string) => c.querySelector(`.kb-wsb-${cls}`) as HTMLElement;
const down = (el: Element, clientY = 0, button = 0) => fireEvent.pointerDown(el, { clientY, button, pointerId: 1, isPrimary: true });
function mount(init = { view: 1000, content: 5000, scroll: 0 }) {
  const f = fakeSource(init);
  const r = render(<WindowScrollbar source={f.source} />);
  frame();
  return { ...f, ...r };
}

describe('WindowScrollbar', () => {
  test('the thumb\'s place follows the source', () => {
    const { container, state, notify } = mount();
    const thumb = part(container, 'thumb');
    expect([thumb.style.top, thumb.style.height]).toEqual(['0px', '114px']);
    state.scroll = 2000;
    notify();
    frame();
    expect([thumb.style.top, thumb.style.height]).toEqual(['227px', '114px']);
  });

  test('reads the source at most once a frame, however often it changes', () => {
    const { source, notify } = mount();
    const before = source.reads;
    for (let i = 0; i < 20; i++) notify();
    frame();
    expect(source.reads - before).toBe(1);
  });

  test('a drag scrolls, keeping the point of the thumb that was pressed under the pointer, and holds the pointer', () => {
    const { container, source } = mount();
    const thumb = part(container, 'thumb');
    down(thumb, 110);
    expect(thumb.setPointerCapture).toHaveBeenCalledWith(1);
    expect(thumb.hasAttribute('data-kb-pressed')).toBe(true);
    fireEvent.pointerMove(thumb, { clientY: 210, pointerId: 1, buttons: 1 });
    /* The thumb's start is 100 along the track (210 - 100 - the 10 grabbed), of a room of 454, over a range of 4000. */
    expect(source.to.at(-1)).toBe(881);
    fireEvent.pointerMove(thumb, { clientY: 9999, pointerId: 1, buttons: 1 });
    expect(source.to.at(-1)).toBe(4000);
    fireEvent.pointerUp(thumb, { pointerId: 1 });
    expect(thumb.hasAttribute('data-kb-pressed')).toBe(false);
    fireEvent.pointerMove(thumb, { clientY: 150, pointerId: 1 });
    expect(source.to.at(-1)).toBe(4000);
  });

  test('a press on the track pages toward the pointer, repeats, and stops where the thumb reaches it', () => {
    const { container, source } = mount();
    down(part(container, 'track'), 400);
    /* A page is the bar's own 600 less a line. */
    expect(source.to).toEqual([560]);
    act(() => { vi.advanceTimersByTime(249); });
    expect(source.to).toEqual([560]);
    act(() => { vi.advanceTimersByTime(1); });
    expect(source.to).toEqual([560, 1120]);
    act(() => { vi.advanceTimersByTime(2000); });
    /* At 1680 the thumb (191 to 305 along the track) is under the pointer (300), and the press stops. */
    expect(source.to).toEqual([560, 1120, 1680]);
  });

  test('a held track press follows the pointer: moved over the thumb, the repeat stops there', () => {
    const { container, source } = mount();
    const track = part(container, 'track');
    down(track, 400);
    expect(source.to).toEqual([560]);
    /* The thumb now spans 64 to 177 along the track; 150 along it is over the thumb, where the original 300 was not. */
    fireEvent.pointerMove(track, { clientY: 250 });
    act(() => { vi.advanceTimersByTime(2000); });
    expect(source.to).toEqual([560]);
  });

  test('a press on the track above the thumb pages up', () => {
    const { container, source } = mount({ view: 1000, content: 5000, scroll: 4000 });
    down(part(container, 'track'), 110);
    expect(source.to).toEqual([3440]);
  });

  test('a held arrow steps a line and repeats until release', () => {
    const { container, source } = mount();
    const arrow = part(container, 'down');
    down(arrow);
    expect(source.to).toEqual([40]);
    expect(arrow.hasAttribute('data-kb-pressed')).toBe(true);
    act(() => { vi.advanceTimersByTime(250); });
    expect(source.to).toEqual([40, 80]);
    act(() => { vi.advanceTimersByTime(100); });
    expect(source.to).toEqual([40, 80, 120, 160]);
    fireEvent.pointerUp(arrow);
    expect(arrow.hasAttribute('data-kb-pressed')).toBe(false);
    act(() => { vi.advanceTimersByTime(1000); });
    expect(source.to).toHaveLength(4);
  });

  test('the up arrow steps up; leaving the arrow stops the repeat', () => {
    const { container, source } = mount({ view: 1000, content: 5000, scroll: 1000 });
    const arrow = part(container, 'up');
    down(arrow);
    expect(source.to).toEqual([960]);
    fireEvent.pointerLeave(arrow);
    act(() => { vi.advanceTimersByTime(1000); });
    expect(source.to).toEqual([960]);
  });

  test('leaving the track stops a held page', () => {
    const { container, source } = mount();
    const track = part(container, 'track');
    down(track, 400);
    fireEvent.pointerLeave(track);
    act(() => { vi.advanceTimersByTime(1000); });
    expect(source.to).toEqual([560]);
  });

  test('only the primary button presses', () => {
    const { container, source } = mount();
    down(part(container, 'down'), 0, 2);
    down(part(container, 'track'), 400, 1);
    down(part(container, 'thumb'), 10, 2);
    fireEvent.pointerMove(part(container, 'thumb'), { clientY: 200, pointerId: 1 });
    act(() => { vi.advanceTimersByTime(1000); });
    expect(source.to).toEqual([]);
  });

  test('a page that does not scroll shows the track and the arrows, marked empty, and no thumb', () => {
    const { container, source } = mount({ view: 1000, content: 1000, scroll: 0 });
    expect(part(container, 'thumb')).toBeNull();
    expect(bar(container).hasAttribute('data-kb-empty')).toBe(true);
    down(part(container, 'down'));
    down(part(container, 'track'), 400);
    expect(source.to).toEqual([]);
  });

  test('nothing is drawn, and nothing is read or watched, while maximized', () => {
    windowed = false;
    const { container, source, listeners } = mount();
    expect(container.firstChild).toBeNull();
    expect(source.reads).toBe(0);
    expect(listeners.size).toBe(0);
  });

  test('it is hidden from the accessibility tree and holds no focusable element', () => {
    const { container } = mount();
    expect(bar(container).getAttribute('aria-hidden')).toBe('true');
    expect(container.querySelectorAll('a, button, input, select, textarea, [tabindex], [contenteditable]')).toHaveLength(0);
  });

  test('it stops watching the source when it goes', () => {
    const { unmount, listeners } = mount();
    expect(listeners.size).toBe(1);
    unmount();
    expect(listeners.size).toBe(0);
  });

  describe('letting go', () => {
    const drag = (c: HTMLElement) => { const thumb = part(c, 'thumb'); down(thumb, 110); return thumb; };
    const bareMove = (el: Element) => fireEvent.pointerMove(el, { clientY: 300, pointerId: 1, buttons: 0 });

    test('a canceled drag scrolls nothing on a later bare move', () => {
      const { container, source } = mount();
      const thumb = drag(container);
      fireEvent.pointerCancel(thumb, { pointerId: 1 });
      bareMove(thumb);
      fireEvent.pointerMove(thumb, { clientY: 300, pointerId: 1, buttons: 1 });
      expect(source.to).toEqual([]);
    });

    test('losing the pointer capture ends the drag', () => {
      const { container, source } = mount();
      const thumb = drag(container);
      fireEvent.lostPointerCapture(thumb, { pointerId: 1 });
      fireEvent.pointerMove(thumb, { clientY: 300, pointerId: 1, buttons: 1 });
      expect(source.to).toEqual([]);
      expect(thumb.hasAttribute('data-kb-pressed')).toBe(false);
    });

    test('a move with no button held does not drag', () => {
      const { container, source } = mount();
      const thumb = drag(container);
      bareMove(thumb);
      expect(thumb.hasAttribute('data-kb-pressed')).toBe(false);
      fireEvent.pointerMove(thumb, { clientY: 300, pointerId: 1, buttons: 1 });
      expect(source.to).toEqual([]);
    });

    test('leaving windowed during a drag ends it, even when the thumb comes back', () => {
      const { container, source } = mount();
      drag(container);
      cross(false);
      cross(true);
      frame();
      const thumb = part(container, 'thumb');
      expect(thumb.hasAttribute('data-kb-pressed')).toBe(false);
      fireEvent.pointerMove(thumb, { clientY: 300, pointerId: 1, buttons: 1 });
      expect(source.to).toEqual([]);
    });

    test('the page ceasing to scroll during a drag ends it', () => {
      const { container, source, state, notify } = mount();
      drag(container);
      state.content = state.view;
      notify();
      frame();
      state.content = 5000;
      notify();
      frame();
      const thumb = part(container, 'thumb');
      expect(thumb.hasAttribute('data-kb-pressed')).toBe(false);
      fireEvent.pointerMove(thumb, { clientY: 300, pointerId: 1, buttons: 1 });
      expect(source.to).toEqual([]);
    });

    test.each([['a held track press', 'track', 400], ['a held arrow', 'down', 0]] as const)('leaving windowed stops %s', (_, which, y) => {
      const { container, source } = mount();
      down(part(container, which), y);
      const pages = source.to.length;
      cross(false);
      act(() => { vi.advanceTimersByTime(2000); });
      expect(source.to).toHaveLength(pages);
    });
  });
});
