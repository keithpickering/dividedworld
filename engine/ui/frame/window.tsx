/**
 * The frame's one window as a toy (docs/plans/2026-12-19-window-toy-design.md, section 2): open, minimized to the taskbar item, or closed to the
 * desktop icon. The state is the pure `nextWindow`'s (window-state.ts), kept in the browser's memory and nowhere else, so a reload opens it.
 * The frame makes the store once (`useWindowStore`) and provides it; a piece of the page reads it with `useWindow()`, which outside a frame
 * answers `open` and a `send` that does nothing, so a story or a test with no frame is unchanged.
 *
 * While the window is away the root says so (`data-kb-window`), which the style sheets read to lay the page out of the way and to quiet the
 * layers that follow a post; the attribute is gone on `open` and when the frame unmounts.
 */
import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useReducer, useRef } from 'react';
import { nextWindow, type WindowEvent, type WindowState } from './window-state.ts';

export type WindowStore = { readonly state: WindowState; readonly send: (event: WindowEvent) => void };

export const WindowCtx = createContext<WindowStore>({ state: 'open', send: () => {} });

function paint(state: WindowState): void {
  const root = document.documentElement;
  if (state === 'open') root.removeAttribute('data-kb-window');
  else root.setAttribute('data-kb-window', state);
}

export function useWindowStore(): WindowStore {
  const [state, dispatch] = useReducer(nextWindow, 'open' satisfies WindowState);
  /*
   * The root's attribute follows an event at once, not with the render it causes: a state change made in a layout effect is rendered only after
   * every layout effect of the commit has run, and the router's restore of a Back's scroll (router.tsx) is one of them, so with the attribute
   * kept for the render the page would still be out of the layout when the scroll is put back and the browser would clamp it to the top.
   * `now` is the state the reducer will reach, kept beside it by the same function.
   */
  const now = useRef<WindowState>('open');
  /* A send after the store unmounted (a frame left for the glass, a late event) writes no attribute onto a root the frame no longer owns. */
  const mounted = useRef(true);
  const send = useCallback((event: WindowEvent) => {
    if (!mounted.current) return;
    now.current = nextWindow(now.current, event);
    paint(now.current);
    dispatch(event);
  }, []);
  /* Still declared before the frame's own layout effects, so the attribute is right whatever else set it (a state this render reached). */
  useLayoutEffect(() => { now.current = state; paint(state); }, [state]);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; document.documentElement.removeAttribute('data-kb-window'); };
  }, []);
  return useMemo(() => ({ state, send }), [state, send]);
}

/** The frame's window, or an open one that takes no event where there is no frame. */
export function useWindow(): WindowStore {
  return useContext(WindowCtx);
}
