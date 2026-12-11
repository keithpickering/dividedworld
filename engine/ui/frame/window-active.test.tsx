import { act, cleanup, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { Modal } from '../modal.tsx';
import { useWindowActive } from './window-active.ts';

let focused = true;
beforeEach(() => { focused = true; vi.spyOn(document, 'hasFocus').mockImplementation(() => focused); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const move = (to: boolean) => act(() => {
  focused = to;
  window.dispatchEvent(new Event(to ? 'focus' : 'blur'));
});

describe('useWindowActive', () => {
  test('is true while the document has focus, read on mount', () => {
    expect(renderHook(() => useWindowActive()).result.current).toBe(true);
  });

  test('is false from the start when the document has no focus on mount', () => {
    focused = false;
    expect(renderHook(() => useWindowActive()).result.current).toBe(false);
  });

  test('blur makes it inactive and focus makes it active again', () => {
    const { result } = renderHook(() => useWindowActive());
    move(false);
    expect(result.current).toBe(false);
    move(true);
    expect(result.current).toBe(true);
  });

  test('is inactive while a modal is open, and active again once it closes', () => {
    const { result } = renderHook(() => useWindowActive());
    const view = render(<Modal title="Turn" onClose={() => {}}><button type="button">Inside</button></Modal>);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(result.current).toBe(false);
    view.unmount();
    expect(result.current).toBe(true);
  });

  test('removes its window listeners on unmount', () => {
    const remove = vi.spyOn(window, 'removeEventListener');
    renderHook(() => useWindowActive()).unmount();
    expect(remove).toHaveBeenCalledWith('focus', expect.any(Function));
    expect(remove).toHaveBeenCalledWith('blur', expect.any(Function));
  });
});
