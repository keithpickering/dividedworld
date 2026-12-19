import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { TitleBar, type TitleBarProps } from './TitleBar.tsx';

afterEach(() => { cleanup(); document.head.innerHTML = ''; });

const bar = (over: Partial<TitleBarProps> = {}) =>
  render(<TitleBar title="Home" active canMaximize onMaximize={() => {}} onClose={() => {}} {...over} />);

describe('TitleBar', () => {
  test('the buttons are one group named Window', () => {
    bar();
    const g = screen.getByRole('group', { name: 'Window' });
    expect(g.querySelectorAll('button')).toHaveLength(3);
  });

  test('roving focus: one tab stop, arrows, Home and End, skipping the disabled Minimize', () => {
    bar();
    const max = screen.getByRole('button', { name: 'Maximize' });
    const close = screen.getByRole('button', { name: 'Close' });
    const min = screen.getByRole('button', { name: 'Minimize' });
    const stops = screen.getAllByRole('button').filter((b) => b.tabIndex === 0);
    expect(stops).toEqual([max]);
    expect(min.tabIndex).toBe(-1);
    const group = screen.getByRole('group', { name: 'Window' });
    max.focus();
    fireEvent.keyDown(max, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(close);
    fireEvent.keyDown(close, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(max);
    fireEvent.keyDown(max, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(close);
    fireEvent.keyDown(close, { key: 'Home' });
    expect(document.activeElement).toBe(max);
    fireEvent.keyDown(max, { key: 'End' });
    expect(document.activeElement).toBe(close);
    expect(group.contains(document.activeElement)).toBe(true);
    expect(screen.getAllByRole('button').filter((b) => b.tabIndex === 0)).toEqual([close]);
  });

  test('Minimize is aria-disabled and its presses call neither onMaximize nor onClose; it acts with onMinimize', () => {
    const onMaximize = vi.fn();
    const onClose = vi.fn();
    bar({ onMaximize, onClose });
    const min = screen.getByRole('button', { name: 'Minimize' });
    expect(min.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(min);
    fireEvent.keyDown(min, { key: 'Enter' });
    fireEvent.keyDown(min, { key: ' ' });
    expect(onMaximize).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    cleanup();
    const onMinimize = vi.fn();
    bar({ onMinimize });
    const live = screen.getByRole('button', { name: 'Minimize' });
    expect(live.getAttribute('aria-disabled')).toBeNull();
    fireEvent.click(live);
    expect(onMinimize).toHaveBeenCalledTimes(1);
  });

  test('exactly one tab stop remains when canMaximize or maximized changes while Close holds it', () => {
    const stops = () => screen.getAllByRole('button').filter((b) => b.tabIndex === 0);
    const { rerender } = bar();
    const close = screen.getByRole('button', { name: 'Close' });
    act(() => close.focus());
    expect(stops()).toEqual([close]);
    rerender(<TitleBar title="Home" active canMaximize={false} onClose={() => {}} />);
    expect(stops()).toHaveLength(1);
    expect(stops()[0]).toBe(screen.getByRole('button', { name: 'Close' }));
    rerender(<TitleBar title="Home" active canMaximize maximized onMaximize={() => {}} onClose={() => {}} />);
    expect(stops()).toHaveLength(1);
    rerender(<TitleBar title="Home" active canMaximize onMaximize={() => {}} onClose={() => {}} />);
    expect(stops()).toHaveLength(1);
  });

  test('Maximize becomes Restore while maximized, with a different glyph', () => {
    bar();
    const before = screen.getByRole('button', { name: 'Maximize' }).innerHTML;
    expect(screen.queryByRole('button', { name: 'Restore' })).toBeNull();
    cleanup();
    bar({ maximized: true });
    expect(screen.queryByRole('button', { name: 'Maximize' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Restore' }).innerHTML).not.toBe(before);
  });

  test('clicking Maximize calls onMaximize', () => {
    const onMaximize = vi.fn();
    bar({ onMaximize });
    fireEvent.click(screen.getByRole('button', { name: 'Maximize' }));
    expect(onMaximize).toHaveBeenCalledTimes(1);
  });

  test('Maximize is drawn but aria-disabled without canMaximize: no call on a press, none on a double click of the bar', () => {
    const onMaximize = vi.fn();
    const { container } = bar({ onMaximize, canMaximize: false });
    const max = screen.getByRole('button', { name: 'Maximize' });
    expect(max.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(max);
    fireEvent.doubleClick(container.firstElementChild!);
    fireEvent.doubleClick(screen.getByText('Home'));
    expect(onMaximize).not.toHaveBeenCalled();
    expect(screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Minimize', 'Maximize', 'Close']);
  });

  test('the arrow keys skip a disabled Maximize', () => {
    bar({ canMaximize: false, onMinimize: () => {} });
    const min = screen.getByRole('button', { name: 'Minimize' });
    const close = screen.getByRole('button', { name: 'Close' });
    close.focus();
    fireEvent.keyDown(close, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(min);
    fireEvent.keyDown(min, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(close);
    expect(screen.getByRole('button', { name: 'Maximize' }).tabIndex).toBe(-1);
  });

  test('the Restore glyph is two outlined windows, a path of its own', () => {
    const d = () => screen.getByRole('button', { name: /Maximize|Restore/u }).querySelector('path')!.getAttribute('d');
    bar();
    const maximizeD = d();
    cleanup();
    bar({ maximized: true });
    expect(d()).toBe('M5 1h8v7h-2V7h1V3H6v2H5zM2 5h8v7H2zm1 2v4h6V7z');
    expect(d()).not.toBe(maximizeD);
  });

  test('no Close without onClose; Close calls it', () => {
    bar({ onClose: undefined });
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
    cleanup();
    const onClose = vi.fn();
    bar({ onClose });
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test('a double click on the bar calls onMaximize; on a button it does not', () => {
    const onMaximize = vi.fn();
    const { container } = bar({ onMaximize });
    fireEvent.doubleClick(container.firstElementChild!);
    expect(onMaximize).toHaveBeenCalledTimes(1);
    fireEvent.doubleClick(screen.getByText('Home'));
    expect(onMaximize).toHaveBeenCalledTimes(2);
    fireEvent.doubleClick(screen.getByRole('button', { name: 'Maximize' }));
    fireEvent.doubleClick(screen.getByRole('button', { name: 'Close' }));
    expect(onMaximize).toHaveBeenCalledTimes(2);
  });

  test('a double click does nothing when Maximize is disabled', () => {
    const onMaximize = vi.fn();
    const { container } = bar({ onMaximize, canMaximize: false });
    fireEvent.doubleClick(container.firstElementChild!);
    expect(onMaximize).not.toHaveBeenCalled();
  });

  test('the title is in an aria-hidden span', () => {
    bar();
    const t = screen.getByText('Home');
    expect(t.tagName).toBe('SPAN');
    expect(t.getAttribute('aria-hidden')).toBe('true');
  });

  test('active={false} sets data-kb-active', () => {
    const { container, rerender } = bar();
    expect(container.firstElementChild!.getAttribute('data-kb-active')).toBe('true');
    rerender(<TitleBar title="Home" active={false} />);
    expect(container.firstElementChild!.getAttribute('data-kb-active')).toBe('false');
  });

  test('the icon is the document favicon, read on mount, with no alt text', () => {
    document.head.innerHTML = '<link rel="shortcut icon" href="/fav.png">';
    const { container } = bar();
    const img = container.querySelector('img')!;
    expect(img.getAttribute('src')).toBe('/fav.png');
    expect(img.getAttribute('alt')).toBe('');
  });

  test('a double click on the icon calls onMaximize', () => {
    document.head.innerHTML = '<link rel="icon" href="/fav.png">';
    const onMaximize = vi.fn();
    const { container } = bar({ onMaximize });
    fireEvent.doubleClick(container.querySelector('img')!);
    expect(onMaximize).toHaveBeenCalledTimes(1);
  });

  test('a double click with canMaximize but no onMaximize does nothing and does not throw', () => {
    const { container } = bar({ onMaximize: undefined });
    expect(() => fireEvent.doubleClick(container.firstElementChild!)).not.toThrow();
  });

  test('no icon is drawn when the document has none', () => {
    const { container } = bar();
    expect(container.querySelector('img')).toBeNull();
  });
});

describe('titlebar.css', () => {
  const sheet = readFileSync(join(process.cwd(), 'engine/ui/frame/titlebar.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');
  test('paints the gray face around the strip: background-color takes the last layer\'s clip, and a content-box clip would leave the padding transparent', () => {
    const rule = /\.kb-titlebar\s*\{([^}]*)\}/u.exec(sheet)![1]!;
    expect(rule).toMatch(/background-color:\s*var\(--kb-meter-face\)/u);
    const clip = /background-clip:\s*([^;]+);/u.exec(rule)?.[1]?.split(',').map((v) => v.trim()) ?? ['border-box'];
    expect(clip.at(-1)).not.toBe('content-box');
    expect(clip[0]).toBe('content-box');
  });
});
