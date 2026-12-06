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
const keyboard = (): KeyboardLock | undefined => (globalThis.navigator as { keyboard?: KeyboardLock } | undefined)?.keyboard;

export function useFullScreen(): { supported: boolean; on: boolean; toggle: () => void } {
  const supported = typeof document !== 'undefined' && document.fullscreenEnabled === true;
  const [on, setOn] = useState(() => typeof document !== 'undefined' && document.fullscreenElement != null);
  useEffect(() => {
    const sync = () => setOn(document.fullscreenElement != null);
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  const toggle = useCallback(() => {
    const kb = keyboard();
    if (document.fullscreenElement != null) {
      void Promise.resolve(document.exitFullscreen()).catch(() => {});
      kb?.unlock?.();
      return;
    }
    void Promise.resolve(document.documentElement.requestFullscreen())
      .then(() => kb?.lock?.(['Escape']))
      .catch(() => {});
  }, []);
  return { supported, on, toggle };
}
