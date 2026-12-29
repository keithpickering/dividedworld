/** The builder's tests of the row's room (room.ts): what a page that lays out is measured as, and waited on. */
import { act, cleanup } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { rectOf } from './layout.test.helpers.ts';
import { mount, tick } from './mount.test.helpers.tsx';

/* A page that lays out: the row is as wide as `page.w` (0 is a row not shown) and its post `page.h` tall, which the hold does not change what is read of. */
const page = { w: 0, h: 0 };
const reports: (() => void)[] = [];
beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  reports.length = 0;
  vi.spyOn(document.documentElement, 'getClientRects').mockReturnValue([rectOf(0, 0, 800, 600)] as unknown as DOMRectList);
  const of = (read: () => number) => function (this: HTMLElement) { return this.hasAttribute('data-kb-post-row') ? (this.hasAttribute('data-dw-cut') ? Number.NaN : read()) : this.hasAttribute('data-kb-content-area') ? (this.closest('[data-dw-cut]') ? Number.NaN : read() - 97) : 0; };
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) { return this.hasAttribute('data-kb-post-row') ? page.w : 0; });
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(of(() => page.h));
  vi.stubGlobal('ResizeObserver', class { constructor(cb: () => void) { reports.push(cb); } observe() {} disconnect() {} });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const resized = () => { act(() => { for (const report of reports) report(); }); tick(); };
const height = (m: ReturnType<typeof mount>) => m.row.style.getPropertyValue('--dw-cut-tall');

describe('the row\'s room', () => {
  test('nothing is dealt on a row with no width: it is waited for', () => {
    Object.assign(page, { w: 0, h: 0 });
    const m = mount();
    expect(m.pieces()).toHaveLength(0);
    expect(m.stored()).toBeNull();
    expect(m.row.hasAttribute('data-dw-cut')).toBe(false);
    Object.assign(page, { w: 390, h: 100 });
    resized();
    expect(m.pieces()).toHaveLength(12);
    expect(m.stored()).toMatchObject({ cols: 4, rows: 3 });
    expect(height(m)).toBe('240px');
  });

  test('the post\'s own height is read with the hold off, held between 240 and 560, and read again when the post changes', async () => {
    Object.assign(page, { w: 900, h: 20_000 });
    const m = mount();
    expect(height(m)).toBe('560px');
    expect(m.row.style.getPropertyValue('--dw-cut-area'), 'the content area keeps its own height, whatever the row is held to').toBe('19903px');
    page.h = 400;
    await act(async () => { m.row.querySelector('p')!.append('edited'); });
    tick(500);
    expect(height(m)).toBe('400px');
    expect(m.row.style.getPropertyValue('--dw-cut-area')).toBe('303px');
    m.unmount();
    expect(m.row.getAttribute('style') ?? '').toBe('');
  });

  test('a new width keeps the grid and what is placed', () => {
    Object.assign(page, { w: 900, h: 400 });
    const m = mount();
    const kept = m.stored();
    page.w = 390;
    resized();
    expect(m.stored()).toEqual(kept);
    expect(m.piece(0).style.width).toBe(`${390 / kept!.cols + 2 * Number(/-?[\d.]+/.exec(m.piece(0).querySelector('path')!.getAttribute('d')!)![0])}px`);
  });
});
