/**
 * Present For You's Box (docs/plans/2026-12-05-present-renders-plan.md, Task 4; its width is the stylesheet's, Task 5 of docs/plans/2026-12-13-paper-confetti-plan.md): the sprite drawn by background-position from the tinted sheet, the old SVG until it answers,
 * the shake loop, the open that plays once, and reduced motion. `tintedSheet` is mocked: no canvas, no images.
 */
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { Box } from './Box.tsx';
import { OPEN_FPS, OPEN_MS } from './timing.ts';
import { releaseSheet, tintedSheet } from './sheets.ts';

vi.mock('./sheets.ts', () => ({ decodedSheet: async () => {}, tintedSheet: vi.fn(), releaseSheet: vi.fn() }));
const released = vi.mocked(releaseSheet);
const asked = vi.mocked(tintedSheet);
const wrap = { paper: 'grape', ribbon: 'sky' };
const flush = () => act(async () => { await vi.advanceTimersByTimeAsync(0); });
const frames = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const root = (c: HTMLElement) => c.firstElementChild as HTMLElement;
/** The frame the sprite shows: its background-position as a share of the sheet, over (frames - 1). */
const frameOf = (el: HTMLElement, n: number) => Math.round((parseFloat(el.style.backgroundPosition) / 100) * (n - 1));

beforeEach(() => { vi.useFakeTimers(); asked.mockReset(); released.mockReset(); asked.mockImplementation(async (sheet) => `blob:${sheet}`); document.documentElement.removeAttribute('data-kb-motion'); });
afterEach(() => { cleanup(); vi.useRealTimers(); document.documentElement.removeAttribute('data-kb-motion'); });

describe('at rest', () => {
  test('draws one aria-hidden element, sized by the stylesheet and not inline, whose background is the tinted rest sheet', async () => {
    const { container } = render(<Box wrapping={wrap} state="rest" />);
    await flush();
    expect(container.children).toHaveLength(1);
    const el = root(container);
    expect(el).toHaveAttribute('aria-hidden', 'true');
    expect(el.style.width).toBe('');
    expect(el.style.backgroundImage).toContain('blob:rest');
    expect(el.style.backgroundSize).toBe('100% 100%');
    expect(asked).toHaveBeenCalledWith('rest', wrap);
  });

  test('before the sheet answers, the old SVG box is drawn in the paper and ribbon colors', () => {
    asked.mockImplementation(() => new Promise(() => {}));
    const { container } = render(<Box wrapping={wrap} state="rest" />);
    const el = root(container);
    expect(el).toHaveClass('dw-present-sprite');
    expect(el.style.width).toBe('');
    expect(el).toHaveAttribute('aria-hidden', 'true');
    expect(el.querySelector('svg')).not.toBeNull();
    expect(container.querySelector<SVGElement>('.dw-present-body')!.style.fill).toBe('rgb(106, 47, 184)');
    expect(container.querySelector<SVGElement>('.dw-present-top')!.style.fill).toBe('rgb(106, 47, 184)');
    for (const part of ['.dw-present-ribbon', '.dw-present-knot']) expect(container.querySelector<SVGElement>(part)!.style.fill).toBe('rgb(47, 184, 216)');
    expect(container.querySelector<SVGElement>('.dw-present-bow')!.style.stroke).toBe('rgb(47, 184, 216)');
  });

  test('when the sheet answers null, the SVG stays', async () => {
    asked.mockResolvedValue(null);
    const { container } = render(<Box wrapping={wrap} state="rest" />);
    await flush();
    expect(root(container).querySelector('svg')).not.toBeNull();
    expect(root(container).style.backgroundImage).toBe('');
  });

  test('the slot is the same class and size before and after the sheet answers', async () => {
    let answer: (u: string) => void = () => {};
    asked.mockImplementation(() => new Promise((r) => { answer = r; }));
    const { container } = render(<Box wrapping={wrap} state="rest" />);
    const before = root(container);
    const { className, width } = { className: before.className, width: before.style.width };
    await act(async () => { answer('blob:rest'); });
    const after = root(container);
    expect(after.className).toBe(className);
    expect(after.style.width).toBe(width);
    expect(after.querySelector('svg')).toBeNull();
  });
});

describe('shake', () => {
  test('steps the shake sheet\'s six frames at 24 fps and loops', async () => {
    const { container } = render(<Box wrapping={wrap} state="shake" />);
    await flush();
    const el = root(container);
    expect(el.style.backgroundImage).toContain('blob:shake');
    expect(el.style.backgroundSize).toBe('600% 100%');
    const seen = new Set<number>();
    for (let i = 0; i < 40; i++) { await frames(17); seen.add(frameOf(root(container), 6)); }
    expect([...seen].sort()).toEqual([0, 1, 2, 3, 4, 5]);
    /* It loops: after frame 5, frame 0 comes again. */
    const run: number[] = [];
    for (let i = 0; i < 60; i++) { await frames(17); const f = frameOf(root(container), 6); if (run[run.length - 1] !== f) run.push(f); }
    const at5 = run.indexOf(5);
    expect(at5).toBeGreaterThanOrEqual(0);
    expect(run[at5 + 1]).toBe(0);
  });

  test('changing from rest to shake keeps showing the rest sprite until the shake sheet answers', async () => {
    const pending: Record<string, (u: string) => void> = {};
    asked.mockImplementation((sheet) => sheet === 'rest' ? Promise.resolve('blob:rest') : new Promise((r) => { pending[sheet] = r; }));
    const { container, rerender } = render(<Box wrapping={wrap} state="rest" />);
    await flush();
    rerender(<Box wrapping={wrap} state="shake" />);
    await frames(100);
    expect(root(container).style.backgroundImage).toContain('blob:rest');
    expect(root(container).querySelector('svg')).toBeNull();
    await act(async () => { pending.shake!('blob:shake'); });
    expect(root(container).style.backgroundImage).toContain('blob:shake');
  });
});

describe('open', () => {
  test('steps the five open frames once, at OPEN_FPS (slower than the sheet\'s own, so the recoil is seen), stops on the last and calls onOpened once, OPEN_MS in', async () => {
    const onOpened = vi.fn();
    const { container } = render(<Box wrapping={wrap} state="open" onOpened={onOpened} />);
    await flush();
    const el = () => root(container);
    expect(el().style.backgroundImage).toContain('blob:open');
    expect(el().style.backgroundSize).toBe('500% 100%');
    expect(onOpened).not.toHaveBeenCalled();
    const seen: number[] = [];
    let last = 0;
    for (let t = 0; t < OPEN_MS + 100; t += 17) { await frames(17); const f = frameOf(el(), 5); if (seen[seen.length - 1] !== f) { seen.push(f); last = t; } }
    expect(seen).toEqual([0, 1, 2, 3, 4]);
    /* The last frame is reached a frame's length before the end, not at a 24 fps blink. */
    expect(last).toBeGreaterThanOrEqual(OPEN_MS - 1000 / OPEN_FPS - 17);
    expect(onOpened).toHaveBeenCalledTimes(1);
    await frames(500);
    expect(frameOf(el(), 5)).toBe(4);
    expect(onOpened).toHaveBeenCalledTimes(1);
  });
});

describe('open, before and without a tint', () => {
  test('does not step or finish until the open sheet answers, then finishes on time', async () => {
    let answer: (u: string) => void = () => {};
    asked.mockImplementation(() => new Promise((r) => { answer = r; }));
    const onOpened = vi.fn();
    render(<Box wrapping={wrap} state="open" onOpened={onOpened} />);
    await frames(500);
    expect(onOpened).not.toHaveBeenCalled();
    await act(async () => { answer('blob:open'); });
    await frames(OPEN_MS - 100);
    expect(onOpened).not.toHaveBeenCalled();
    await frames(200);
    expect(onOpened).toHaveBeenCalledTimes(1);
  });

  test('when the tint answers null, onOpened still comes on time', async () => {
    asked.mockResolvedValue(null);
    const onOpened = vi.fn();
    const { container } = render(<Box wrapping={wrap} state="open" onOpened={onOpened} />);
    await flush();
    expect(onOpened).not.toHaveBeenCalled();
    await frames(OPEN_MS + 100);
    expect(onOpened).toHaveBeenCalledTimes(1);
    expect(root(container).querySelector('svg')).not.toBeNull();
  });
});

describe('holding the sheets', () => {
  test('a sheet is released when the next one replaces it, and the last on unmount: once per answered ask', async () => {
    const { rerender, unmount } = render(<Box wrapping={wrap} state="rest" />);
    await flush();
    expect(released).not.toHaveBeenCalled();
    rerender(<Box wrapping={wrap} state="shake" />);
    await flush();
    expect(released.mock.calls).toEqual([['rest', wrap]]);
    unmount();
    expect(released.mock.calls).toEqual([['rest', wrap], ['shake', wrap]]);
  });

  test('an answer that arrives after the box is gone is released at once, and a null answer holds nothing', async () => {
    let answer: (u: string) => void = () => {};
    asked.mockImplementation(() => new Promise((r) => { answer = r; }));
    const { unmount } = render(<Box wrapping={wrap} state="rest" />);
    unmount();
    expect(released).not.toHaveBeenCalled();
    await act(async () => { answer('blob:rest'); });
    expect(released.mock.calls).toEqual([['rest', wrap]]);
    released.mockReset();
    cleanup();
    asked.mockResolvedValue(null);
    render(<Box wrapping={wrap} state="rest" />).unmount();
    await flush();
    expect(released).not.toHaveBeenCalled();
  });
});

describe('reduced motion', () => {
  beforeEach(() => document.documentElement.setAttribute('data-kb-motion', 'reduce'));

  test('shake draws the rest frame, and open does too and calls onOpened at once', async () => {
    const shaking = render(<Box wrapping={wrap} state="shake" />);
    await flush();
    expect(root(shaking.container).style.backgroundImage).toContain('blob:rest');
    expect(root(shaking.container).style.backgroundSize).toBe('100% 100%');
    await frames(300);
    expect(root(shaking.container).style.backgroundSize).toBe('100% 100%');
    cleanup();
    const onOpened = vi.fn();
    const opening = render(<Box wrapping={wrap} state="open" onOpened={onOpened} />);
    await flush();
    expect(onOpened).toHaveBeenCalledTimes(1);
    expect(root(opening.container).style.backgroundImage).toContain('blob:rest');
    await frames(500);
    expect(onOpened).toHaveBeenCalledTimes(1);
  });
});
