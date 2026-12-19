/**
 * The frame's one window as a toy (docs/plans/2026-12-19-window-toy-design.md, section 2): open, minimized to the taskbar item, or closed to the
 * desktop icon. The state is the pure `nextWindow`'s (window-state.ts), kept in the browser's memory and nowhere else, so a reload opens it.
 * The frame makes the store once (`useWindowStore`) and provides it; a piece of the page reads it with `useWindow()`, which outside a frame
 * answers `open` and a `send` that does nothing, so a story or a test with no frame is unchanged.
 *
 * While the window is away the root says so (`data-kb-window`), which the style sheets read to lay the page out of the way and to quiet the
 * layers that follow a post; the attribute is gone on `open` and when the frame unmounts.
 */
import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useReducer } from 'react';
import { nextWindow, type WindowEvent, type WindowState } from './window-state.ts';

export type WindowStore = { readonly state: WindowState; readonly send: (event: WindowEvent) => void };

export const WindowCtx = createContext<WindowStore>({ state: 'open', send: () => {} });

export function useWindowStore(): WindowStore {
  const [state, send] = useReducer(nextWindow, 'open' satisfies WindowState);
  const stable = useCallback((event: WindowEvent) => send(event), []);
  /* A layout effect, declared before the frame's own, so the page is laid out again before the frame puts the scroll back (Frame.tsx). */
  useLayoutEffect(() => {
    const root = document.documentElement;
    if (state === 'open') root.removeAttribute('data-kb-window');
    else root.setAttribute('data-kb-window', state);
  }, [state]);
  useLayoutEffect(() => () => document.documentElement.removeAttribute('data-kb-window'), []);
  return useMemo(() => ({ state, send: stable }), [state, stable]);
}

/** The frame's window, or an open one that takes no event where there is no frame. */
export function useWindow(): WindowStore {
  return useContext(WindowCtx);
}
