import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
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

  test('Minimize is aria-disabled and does nothing without onMinimize; it acts with one', () => {
    bar();
    const min = screen.getByRole('button', { name: 'Minimize' });
    expect(min.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(min);
    cleanup();
    const onMinimize = vi.fn();
    bar({ onMinimize });
    const live = screen.getByRole('button', { name: 'Minimize' });
    expect(live.getAttribute('aria-disabled')).toBeNull();
    fireEvent.click(live);
    expect(onMinimize).toHaveBeenCalledTimes(1);
  });

  test('Maximize becomes Restore while maximized, with a different glyph', () => {
    const { container } = bar();
    const before = screen.getByRole('button', { name: 'Maximize' }).innerHTML;
    expect(screen.queryByRole('button', { name: 'Restore' })).toBeNull();
    cleanup();
    bar({ maximized: true });
    expect(screen.queryByRole('button', { name: 'Maximize' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Restore' }).innerHTML).not.toBe(before);
    void container;
  });

  test('clicking Maximize calls onMaximize', () => {
    const onMaximize = vi.fn();
    bar({ onMaximize });
    fireEvent.click(screen.getByRole('button', { name: 'Maximize' }));
    expect(onMaximize).toHaveBeenCalledTimes(1);
  });

  test('no Maximize without canMaximize', () => {
    bar({ canMaximize: false });
    expect(screen.queryByRole('button', { name: 'Maximize' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Restore' })).toBeNull();
    expect(screen.getAllByRole('button')).toHaveLength(2);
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

  test('a double click does nothing when Maximize is not drawn', () => {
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

  test('no icon is drawn when the document has none', () => {
    const { container } = bar();
    expect(container.querySelector('img')).toBeNull();
  });
});
