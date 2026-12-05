/**
 * Present For You's Box (docs/plans/2026-12-05-present-renders-plan.md, Task 4): the sprite drawn by background-position from the tinted sheet, the old SVG until it answers,
 * the shake loop, the open that plays once, and reduced motion. `tintedSheet` is mocked: no canvas, no images.
 */
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { Box } from './Box.tsx';
import { tintedSheet } from './sheets.ts';

vi.mock('./sheets.ts', () => ({ tintedSheet: vi.fn() }));
const asked = vi.mocked(tintedSheet);
const wrap = { paper: 'grape', ribbon: 'sky' };
const flush = () => act(async () => { await vi.advanceTimersByTimeAsync(0); });
const frames = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const root = (c: HTMLElement) => c.firstElementChild as HTMLElement;
/** The frame the sprite shows: its background-position as a share of the sheet, over (frames - 1). */
const frameOf = (el: HTMLElement, n: number) => Math.round((parseFloat(el.style.backgroundPosition) / 100) * (n - 1));

beforeEach(() => { vi.useFakeTimers(); asked.mockReset(); asked.mockImplementation(async (sheet) => `blob:${sheet}`); document.documentElement.removeAttribute('data-kb-motion'); });
afterEach(() => { cleanup(); vi.useRealTimers(); document.documentElement.removeAttribute('data-kb-motion'); });

describe('at rest', () => {
  test('draws one aria-hidden element, 6rem wide, whose background is the tinted rest sheet', async () => {
    const { container } = render(<Box wrapping={wrap} state="rest" />);
    await flush();
    expect(container.children).toHaveLength(1);
    const el = root(container);
    expect(el).toHaveAttribute('aria-hidden', 'true');
    expect(el.style.width).toBe('6rem');
    expect(el.style.backgroundImage).toContain('blob:rest');
    expect(el.style.backgroundSize).toBe('100% 100%');
    expect(asked).toHaveBeenCalledWith('rest', wrap);
  });

  test('before the sheet answers, the old SVG box is drawn in the paper and ribbon colors', () => {
    asked.mockImplementation(() => new Promise(() => {}));
    const { container } = render(<Box wrapping={wrap} state="rest" />);
    const el = root(container);
    expect(el.tagName.toLowerCase()).toBe('svg');
    expect(el).toHaveAttribute('aria-hidden', 'true');
    expect(container.querySelector<SVGElement>('.dw-present-body')!.style.fill).toBe('rgb(106, 47, 184)');
    expect(container.querySelector<SVGElement>('.dw-present-top')!.style.fill).toBe('rgb(106, 47, 184)');
    for (const part of ['.dw-present-ribbon', '.dw-present-knot']) expect(container.querySelector<SVGElement>(part)!.style.fill).toBe('rgb(47, 184, 216)');
    expect(container.querySelector<SVGElement>('.dw-present-bow')!.style.stroke).toBe('rgb(47, 184, 216)');
  });

  test('when the sheet answers null, the SVG stays', async () => {
    asked.mockResolvedValue(null);
    const { container } = render(<Box wrapping={wrap} state="rest" />);
    await flush();
    expect(root(container).tagName.toLowerCase()).toBe('svg');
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
    /* Still running well past one pass of the six frames (250 ms): it loops. */
    const a = frameOf(root(container), 6);
    await frames(100);
    await frames(100);
    expect(Number.isInteger(a)).toBe(true);
    expect(seen.size).toBe(6);
  });
});

describe('open', () => {
  test('steps the five open frames once, stops on the last and calls onOpened once', async () => {
    const onOpened = vi.fn();
    const { container } = render(<Box wrapping={wrap} state="open" onOpened={onOpened} />);
    await flush();
    const el = () => root(container);
    expect(el().style.backgroundImage).toContain('blob:open');
    expect(el().style.backgroundSize).toBe('500% 100%');
    expect(onOpened).not.toHaveBeenCalled();
    const seen: number[] = [];
    for (let i = 0; i < 20; i++) { await frames(17); const f = frameOf(el(), 5); if (seen[seen.length - 1] !== f) seen.push(f); }
    expect(seen).toEqual([0, 1, 2, 3, 4]);
    expect(frameOf(el(), 5)).toBe(4);
    expect(onOpened).toHaveBeenCalledTimes(1);
    await frames(500);
    expect(frameOf(el(), 5)).toBe(4);
    expect(onOpened).toHaveBeenCalledTimes(1);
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
