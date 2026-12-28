/**
 * The frame's one window (window.tsx): outside a frame `useWindow` answers `open` and a `send` that does nothing; the store follows
 * `nextWindow`; the root's attribute names the state while it is away and is gone on `open` and on unmount.
 */
import { act, cleanup, render, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { useWindow, useWindowStore, WindowCtx } from './window.tsx';

afterEach(() => { cleanup(); document.documentElement.removeAttribute('data-kb-window'); });

describe('useWindow', () => {
  test('outside a frame it answers open and a send that does nothing', () => {
    const { result } = renderHook(() => useWindow());
    expect(result.current.state).toBe('open');
    act(() => result.current.send({ type: 'minimize' }));
    expect(result.current.state).toBe('open');
    expect(document.documentElement.hasAttribute('data-kb-window')).toBe(false);
  });
});

describe('useWindowStore', () => {
  function Host() {
    const store = useWindowStore();
    (globalThis as { store?: typeof store }).store = store;
    return <WindowCtx.Provider value={store}><span /></WindowCtx.Provider>;
  }
  const store = () => (globalThis as unknown as { store: ReturnType<typeof useWindowStore> }).store;

  test('minimize, close and open set and clear the root\'s attribute', () => {
    render(<Host />);
    expect(store().state).toBe('open');
    expect(document.documentElement.hasAttribute('data-kb-window')).toBe(false);
    act(() => store().send({ type: 'minimize' }));
    expect(store().state).toBe('minimized');
    expect(document.documentElement.getAttribute('data-kb-window')).toBe('minimized');
    act(() => store().send({ type: 'moved', closes: true }));
    expect(document.documentElement.getAttribute('data-kb-window')).toBe('closed');
    act(() => store().send({ type: 'open' }));
    expect(document.documentElement.hasAttribute('data-kb-window')).toBe(false);
  });

  test('the attribute is removed when the frame unmounts while away', () => {
    const view = render(<Host />);
    act(() => store().send({ type: 'minimize' }));
    expect(document.documentElement.getAttribute('data-kb-window')).toBe('minimized');
    view.unmount();
    expect(document.documentElement.hasAttribute('data-kb-window')).toBe(false);
  });

  test('a send after the frame unmounted writes no attribute', () => {
    const view = render(<Host />);
    const { send } = store();
    view.unmount();
    send({ type: 'minimize' });
    expect(document.documentElement.hasAttribute('data-kb-window')).toBe(false);
  });
});
