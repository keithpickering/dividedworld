/** The plate's own tests (docs/plans/2026-12-19-moment-plate-plan.md, Task 2): what the acceptance pack leaves to the builder: a change of height while mounted, the order of focus and reset, and where there is no ResizeObserver. */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { StrictMode } from 'react';
import { MomentPlate } from './MomentPlate.tsx';

let height = 40;
let scrollBy: ReturnType<typeof vi.spyOn>;
const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight');
/* The animation frames the plate asks for, run by the test and never by the clock, so one test's release never lands in the next. */
let frames: (() => void)[] = [];
const frame = () => { const now = frames; frames = []; for (const f of now) f(); };
const observers: { cb: () => void; observed: Element[]; disconnected: boolean }[] = [];

class FakeObserver {
  readonly rec: { cb: () => void; observed: Element[]; disconnected: boolean };
  constructor(cb: () => void) { this.rec = { cb, observed: [], disconnected: false }; observers.push(this.rec); }
  observe(el: Element) { this.rec.observed.push(el); }
  disconnect() { this.rec.disconnected = true; }
  unobserve() { /* none */ }
}

beforeEach(() => {
  height = 40;
  observers.length = 0;
  frames = [];
  vi.stubGlobal('requestAnimationFrame', (f: () => void) => { frames.push(f); return frames.length; });
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get: () => height });
  scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => undefined);
  vi.stubGlobal('ResizeObserver', FakeObserver);
});
afterEach(() => {
  cleanup();
  frame(); frame();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  if (original) Object.defineProperty(HTMLElement.prototype, 'offsetHeight', original);
  else delete (HTMLElement.prototype as { offsetHeight?: number }).offsetHeight;
});

describe('the height the plate keeps while mounted', () => {
  test('a change of height scrolls by the difference only, and unmount scrolls back by the last height', () => {
    const { unmount } = render(<MomentPlate label="As it landed" keep />);
    expect(scrollBy).toHaveBeenCalledWith({ top: 40, behavior: 'instant' });
    expect(observers).toHaveLength(1);
    scrollBy.mockClear();
    height = 64;
    act(() => observers[0]!.cb());
    expect(scrollBy).toHaveBeenCalledTimes(1);
    expect(scrollBy).toHaveBeenCalledWith({ top: 24, behavior: 'instant' });
    scrollBy.mockClear();
    height = 52;
    act(() => observers[0]!.cb());
    expect(scrollBy).toHaveBeenCalledWith({ top: -12, behavior: 'instant' });
    scrollBy.mockClear();
    act(() => observers[0]!.cb());
    expect(scrollBy).not.toHaveBeenCalled();
    height = 99;
    unmount();
    expect(scrollBy).toHaveBeenCalledTimes(1);
    expect(scrollBy).toHaveBeenCalledWith({ top: -52, behavior: 'instant' });
    expect(observers[0]!.disconnected).toBe(true);
  });

  test('a plate that grows from no height scrolls by its whole height, and back by it', () => {
    height = 0;
    const { unmount } = render(<MomentPlate label="As it landed" keep />);
    expect(scrollBy).not.toHaveBeenCalled();
    height = 30;
    act(() => observers[0]!.cb());
    expect(scrollBy).toHaveBeenCalledWith({ top: 30, behavior: 'instant' });
    scrollBy.mockClear();
    unmount();
    expect(scrollBy).toHaveBeenCalledWith({ top: -30, behavior: 'instant' });
  });

  test('keep turned on while mounted scrolls for the plate, and turned off scrolls back', () => {
    const { rerender } = render(<MomentPlate label="As it landed" />);
    expect(scrollBy).not.toHaveBeenCalled();
    rerender(<MomentPlate label="As it landed" keep />);
    expect(scrollBy).toHaveBeenCalledTimes(1);
    expect(scrollBy).toHaveBeenLastCalledWith({ top: 40, behavior: 'instant' });
    rerender(<MomentPlate label="As it landed" keep={false} />);
    expect(scrollBy).toHaveBeenCalledTimes(2);
    expect(scrollBy).toHaveBeenLastCalledWith({ top: -40, behavior: 'instant' });
  });

  test('without keep no observer is made', () => {
    render(<MomentPlate label="As it landed" />);
    expect(observers).toHaveLength(0);
  });

  test('it renders and keeps its mount scroll where ResizeObserver is not defined', () => {
    vi.stubGlobal('ResizeObserver', undefined);
    const { unmount } = render(<MomentPlate label="As it landed" keep />);
    expect(scrollBy).toHaveBeenCalledWith({ top: 40, behavior: 'instant' });
    unmount();
    expect(scrollBy).toHaveBeenLastCalledWith({ top: -40, behavior: 'instant' });
  });
});

describe('the status', () => {
  test('with no status the plate draws no status part, which would stand as an empty gap in the line', () => {
    const { container, rerender } = render(<MomentPlate label="As it landed" />);
    expect(container.querySelector('.kb-moment-plate-status')).toBeNull();
    rerender(<MomentPlate label="As it landed" status={null} />);
    expect(container.querySelector('.kb-moment-plate-status')).toBeNull();
    rerender(<MomentPlate label="As it landed" status="Loading the moment…" />);
    expect(container.querySelector('.kb-moment-plate-status')?.textContent).toBe('Loading the moment…');
  });
});

describe('the buttons', () => {
  test('a press on Reset focuses the button before it calls reset', () => {
    const order: string[] = [];
    const reset = vi.fn(() => order.push(document.activeElement?.textContent === 'Reset' ? 'reset-focused' : 'reset-unfocused'));
    render(<MomentPlate label="As it landed" reset={reset} />);
    const button = screen.getByRole('button', { name: 'Reset' });
    const focus = vi.spyOn(button, 'focus').mockImplementation(() => { order.push('focus'); HTMLElement.prototype.focus.call(button); });
    fireEvent.click(button);
    expect(focus).toHaveBeenCalledTimes(1);
    expect(order).toEqual(['focus', 'reset-focused']);
  });

  test('the buttons are type="button" and the ink is not set from a missing value', () => {
    const { container } = render(<MomentPlate label="As it landed" reset={() => undefined} back={() => undefined} ink={undefined} />);
    for (const b of screen.getAllByRole('button')) expect(b.getAttribute('type')).toBe('button');
    expect(container.querySelector<HTMLElement>('.kb-moment-plate')!.getAttribute('style') ?? '').not.toContain('--kb-moment-ink');
  });
});

describe('scroll anchoring while the plate keeps the page still (issue #2048, F1)', () => {
  const scroller = (): HTMLElement => (document.scrollingElement as HTMLElement | null) ?? document.documentElement;
  /* `frame()` is one animation frame: what was asked for before it runs, and what that asks for waits for the next. */
  beforeEach(() => { scroller().style.overflowAnchor = ''; });
  afterEach(() => { scroller().style.overflowAnchor = ''; });

  test('the scroller takes no anchor while a keeping plate is mounted, and has its own value back two frames after', () => {
    scroller().style.overflowAnchor = 'auto';
    const { unmount } = render(<MomentPlate label="As it landed" keep />);
    expect(scroller().style.overflowAnchor).toBe('none');
    unmount();
    expect(scroller().style.overflowAnchor).toBe('none');
    frame();
    expect(scroller().style.overflowAnchor).toBe('none');
    frame();
    expect(scroller().style.overflowAnchor).toBe('auto');
  });

  test('it is set before the plate\'s height is first read, and a value the page had not set is left unset after', () => {
    let seen = '';
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get: () => { seen ||= scroller().style.overflowAnchor; return height; } });
    const { unmount } = render(<MomentPlate label="As it landed" keep />);
    expect(seen).toBe('none');
    unmount();
    frame(); frame();
    expect(scroller().style.overflowAnchor).toBe('');
  });

  test('strict mode\'s mount, cleanup and mount in one tick keeps the anchor off, and the last unmount gives it back', () => {
    scroller().style.overflowAnchor = 'auto';
    const { unmount } = render(<StrictMode><MomentPlate label="As it landed" keep /></StrictMode>);
    expect(scroller().style.overflowAnchor).toBe('none');
    frame();
    frame();
    expect(scroller().style.overflowAnchor).toBe('none');
    unmount();
    frame();
    frame();
    expect(scroller().style.overflowAnchor).toBe('auto');
  });

  test('a plate that does not keep leaves the anchor alone', () => {
    const { unmount } = render(<MomentPlate label="As it landed" />);
    expect(scroller().style.overflowAnchor).toBe('');
    unmount();
    expect(frames).toHaveLength(0);
  });

  test('two plates do not fight: the anchor is back only when the last has gone, and a plate mounted meanwhile keeps it off', () => {
    scroller().style.overflowAnchor = 'auto';
    const a = render(<MomentPlate label="As it landed" keep />);
    const b = render(<MomentPlate label="As it landed" keep />);
    a.unmount();
    frame(); frame();
    expect(scroller().style.overflowAnchor).toBe('none');
    b.unmount();
    frame();
    const c = render(<MomentPlate label="As it landed" keep />);
    frame();
    expect(scroller().style.overflowAnchor).toBe('none');
    c.unmount();
    frame();
    expect(scroller().style.overflowAnchor).toBe('none');
    frame();
    expect(scroller().style.overflowAnchor).toBe('auto');
  });

  test('while another plate still holds the anchor off, a plate going asks for no restore, and the value does not come back until the last has gone', () => {
    scroller().style.overflowAnchor = 'auto';
    const a = render(<MomentPlate label="As it landed" keep />);
    const b = render(<MomentPlate label="As it landed" keep />);
    a.unmount();
    expect(frames).toHaveLength(0);
    b.unmount();
    expect(frames).toHaveLength(1);
  });
});
