/**
 * The caption's travel (Zoom.tsx; the window toy's design, section 5): one box in the title bar's gradient, run from one box to another with
 * the Web Animations API in eight steps over 230ms, and no travel at all where motion is reduced or the browser cannot animate.
 */
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { Zoom, travels, zoom } from './Zoom.tsx';

const rect = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;

type Run = { keyframes: Keyframe[]; options: KeyframeAnimationOptions; done: () => void };
let runs: Run[];
function stubAnimate() {
  runs = [];
  (Element.prototype as { animate?: unknown }).animate = function (keyframes: Keyframe[], options: KeyframeAnimationOptions) {
    let done!: () => void;
    const finished = new Promise<void>((r) => { done = r; });
    runs.push({ keyframes, options, done });
    return { finished, cancel: () => done() };
  };
}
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
});
