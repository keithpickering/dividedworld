/**
 * Whether the browser window is wider than the board's window, so the board is drawn as a window on the desktop (the board-window design,
 * section 1): the media query `(min-width: 1281px)`, WINDOW_MAX plus 1, which every windowed stylesheet rule says the same (window-media.test.ts
 * holds them equal). Followed live; where there is no matchMedia (a test's jsdom) the answer is no.
 */
import { useEffect, useState } from 'react';
import { WINDOW_MAX } from './window-place.ts';

export const WINDOWED_QUERY = `(min-width: ${WINDOW_MAX + 1}px)`;

const read = (): boolean => typeof globalThis.matchMedia === 'function' && globalThis.matchMedia(WINDOWED_QUERY).matches;

export function useWindowed(): boolean {
  const [windowed, setWindowed] = useState(read);
  useEffect(() => {
    if (typeof globalThis.matchMedia !== 'function') return;
    const query = globalThis.matchMedia(WINDOWED_QUERY);
    const sync = () => setWindowed(query.matches);
    sync();
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, []);
  return windowed;
}
