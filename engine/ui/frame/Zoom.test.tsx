/**
 * The caption's travel (Zoom.tsx; the window toy's design, section 5): one box in the title bar's gradient, run from one box to another with
 * the Web Animations API in eight steps over 230ms, and no travel at all where motion is reduced or the browser cannot animate.
 */
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { Zoom, ZOOM_MS, awayFrom, barPlace, cancelZoom, noteBar, takeAway, travel, travels, whenShown, zoom, zooming } from './Zoom.tsx';

const rect = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;

type Run = { keyframes: Keyframe[]; options: KeyframeAnimationOptions; done: () => void };
let runs: Run[];
function stubAnimate() {
  runs = [];
  cancelled = 0;
  (Element.prototype as { animate?: unknown }).animate = function (keyframes: Keyframe[], options: KeyframeAnimationOptions) {
    let done!: () => void;
    const finished = new Promise<void>((r) => { done = r; });
    runs.push({ keyframes, options, done });
    return { finished, cancel: () => { cancelled += 1; done(); } };
  };
}
let cancelled = 0;
beforeEach(() => { document.documentElement.removeAttribute('data-kb-motion'); });
afterEach(() => {
  cleanup();
  delete (Element.prototype as { animate?: unknown }).animate;
  document.documentElement.removeAttribute('data-kb-motion');
});

describe('Zoom', () => {
  test('draws one hidden box that takes no press', () => {
    const { container } = render(<Zoom />);
    const box = container.querySelector('.kb-zoom')!;
    expect(box).not.toBeNull();
    expect(box.getAttribute('aria-hidden')).toBe('true');
    expect(box.hasAttribute('data-kb-zooming')).toBe(false);
  });

  test('runs one animation of 230ms in eight steps over left, top, width and height', async () => {
    stubAnimate();
    const { container } = render(<Zoom />);
    let ended = false;
    let p!: Promise<void>;
    act(() => { p = zoom(rect(10, 20, 300, 18), rect(400, 500, 160, 28)).then(() => { ended = true; }); });
    expect(runs).toHaveLength(1);
    expect(runs[0]!.options.duration).toBe(230);
    expect(runs[0]!.options.easing).toBe('steps(8, end)');
    expect(runs[0]!.keyframes).toEqual([
      { left: '10px', top: '20px', width: '300px', height: '18px' },
      { left: '400px', top: '500px', width: '160px', height: '28px' },
    ]);
    expect(container.querySelector('.kb-zoom')!.hasAttribute('data-kb-zooming')).toBe(true);
    await Promise.resolve();
    expect(ended, 'not before the animation finishes').toBe(false);
    await act(async () => { runs[0]!.done(); await p; });
    expect(ended).toBe(true);
    expect(container.querySelector('.kb-zoom')!.hasAttribute('data-kb-zooming')).toBe(false);
  });

  test('resolves at once, and runs nothing, where motion is reduced', async () => {
    stubAnimate();
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    render(<Zoom />);
    expect(travels()).toBe(false);
    await zoom(rect(0, 0, 1, 1), rect(2, 2, 3, 3));
    expect(runs).toHaveLength(0);
  });

  test('resolves at once where the browser cannot animate, and with no box mounted', async () => {
    render(<Zoom />);
    expect(travels()).toBe(false);
    await zoom(rect(0, 0, 1, 1), rect(2, 2, 3, 3));
    cleanup();
    stubAnimate();
    expect(travels()).toBe(false);
    await zoom(rect(0, 0, 1, 1), rect(2, 2, 3, 3));
    expect(runs).toHaveLength(0);
  });

  test('a zoom whose animation never finishes is ended by a timer, and cancelled, so no press is ever lost for it', async () => {
    vi.useFakeTimers();
    try {
      stubAnimate();
      const { container } = render(<Zoom />);
      let ended = false;
      act(() => { void travel(rect(0, 0, 1, 1), rect(2, 2, 3, 3)).then(() => { ended = true; }); });
      await vi.advanceTimersByTimeAsync(ZOOM_MS * 2 - 1);
      expect(ended).toBe(false);
      await vi.advanceTimersByTimeAsync(2);
      expect(ended).toBe(true);
      expect(cancelled).toBe(1);
      expect(container.querySelector('.kb-zoom')!.hasAttribute('data-kb-zooming')).toBe(false);
    } finally { vi.useRealTimers(); }
  });

  test('the latest zoom alone clears the state and answers true: an older one that ends later is a stale one', async () => {
    stubAnimate();
    const { container } = render(<Zoom />);
    let first: boolean | null = null;
    let second: boolean | null = null;
    act(() => {
      void travel(rect(0, 0, 1, 1), rect(2, 2, 3, 3)).then((v) => { first = v; });
      void travel(rect(0, 0, 1, 1), rect(5, 5, 3, 3)).then((v) => { second = v; });
    });
    expect(runs).toHaveLength(2);
    await act(async () => { await Promise.resolve(); });
    expect(first, 'the first was ended by the second').toBe(false);
    expect(container.querySelector('.kb-zoom')!.hasAttribute('data-kb-zooming'), 'still drawn for the second').toBe(true);
    await act(async () => { runs[1]!.done(); });
    expect(second).toBe(true);
    expect(container.querySelector('.kb-zoom')!.hasAttribute('data-kb-zooming')).toBe(false);
  });

  test('an unmount mid-zoom cancels it and leaves nothing running, hidden or waiting', async () => {
    stubAnimate();
    const { unmount, container } = render(<Zoom />);
    const box = container.querySelector('.kb-zoom')!;
    (box as unknown as { getAnimations: () => { cancel: () => void }[] }).getAnimations = () => [{ cancel: () => runs[0]!.done() }];
    awayFrom(rect(0, 0, 1, 1));
    const item = document.createElement('button');
    act(() => { takeAway(item); });
    expect(zooming()).toBe(false);
    unmount();
    await Promise.resolve();
    expect(travels()).toBe(false);
    expect(zooming()).toBe(false);
  });

  test('cancelZoom while Minimize\'s zoom waits for the item or runs drops it: the item is shown and nothing is left running', async () => {
    stubAnimate();
    render(<Zoom />);
    awayFrom(rect(0, 0, 1, 1));
    act(() => { cancelZoom(); });
    const item = document.createElement('button');
    act(() => { takeAway(item); });
    expect(runs, 'a dropped zoom is not taken').toHaveLength(0);
    awayFrom(rect(0, 0, 1, 1));
    act(() => { takeAway(item); });
    expect(runs).toHaveLength(1);
    act(() => { cancelZoom(); });
    expect(cancelled).toBe(1);
  });

  test('a zoom that ends on its own leaves no timer behind to cancel it later', async () => {
    vi.useFakeTimers();
    try {
      stubAnimate();
      render(<Zoom />);
      let p!: Promise<boolean>;
      act(() => { p = travel(rect(0, 0, 1, 1), rect(2, 2, 3, 3)); });
      await act(async () => { runs[0]!.done(); await p; });
      await vi.advanceTimersByTimeAsync(ZOOM_MS * 3);
      expect(cancelled, 'the ended animation is not cancelled by a stale timer').toBe(0);
    } finally { vi.useRealTimers(); }
  });

  test('Minimize\'s zoom with no item to land on shows the item at once, and a press waiting on it goes on', async () => {
    stubAnimate();
    render(<Zoom />);
    awayFrom(rect(0, 0, 1, 1));
    const shown = whenShown();
    expect(shown, 'the item is hidden while the zoom waits').not.toBeNull();
    let goesOn = false;
    void shown!.then(() => { goesOn = true; });
    act(() => { takeAway(null); });
    await Promise.resolve();
    expect(goesOn).toBe(true);
    expect(whenShown()).toBeNull();
  });

  test('barPlace is the last bar box read, moved by how far the window\'s left edge and width have moved since', () => {
    render(<Zoom />);
    const probe = document.querySelector('.kb-zoom-probe')!;
    let at = { left: 100, width: 1000 };
    probe.getBoundingClientRect = () => rect(at.left, 0, at.width, 0);
    noteBar(rect(104, 0, 992, 18));
    expect(barPlace()).toMatchObject({ left: 104, top: 0, width: 992, height: 18 });
    at = { left: 50, width: 900 };
    expect(barPlace()).toMatchObject({ left: 54, top: 0, width: 892, height: 18 });
  });
});
