/**
 * Full Screen for the toolbar (docs/plans/2026-12-06-browser-toolbar-design.md, section 6). Entering asks the document
 * for full screen, then, where the browser has Keyboard Lock (Chromium), locks Escape so a press of Esc stays the
 * page's (the HUD's Menu) and holding it leaves full screen. Elsewhere the first Esc leaves full screen, as those
 * browsers require. Leaving exits and unlocks. A refusal of either call is ignored: the button then does nothing,
 * and `on` follows only what `fullscreenchange` reports. `supported` is false where the document cannot (an iPhone).
 */
import { useCallback, useEffect, useState } from 'react';

/* Keyboard Lock is not in lib.dom. */
type KeyboardLock = { lock?: (keys?: string[]) => Promise<void>; unlock?: () => void };
const keyboard = (): KeyboardLock | undefined =>
  (globalThis.navigator as { keyboard?: KeyboardLock } | undefined)?.keyboard;
const here = () => document.fullscreenElement != null;

export function useFullScreen(): { supported: boolean; on: boolean; toggle: () => void } {
  const supported = typeof document !== 'undefined' && document.fullscreenEnabled === true;
  const [on, setOn] = useState(() => typeof document !== 'undefined' && here());
  useEffect(() => {
    /* However full screen ends (the button, Esc held, F11, the browser's own exit), the keyboard is released. */
    const sync = () => {
      setOn(here());
      if (!here()) keyboard()?.unlock?.();
    };
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  const toggle = useCallback(() => {
    if (here()) {
      void Promise.resolve().then(() => document.exitFullscreen()).catch(() => {});
      return;
    }
    void Promise.resolve()
      .then(() => document.documentElement.requestFullscreen())
      .then(() => { if (here()) return keyboard()?.lock?.(['Escape']); })
      .catch(() => {});
  }, []);
  return { supported, on, toggle };
}
