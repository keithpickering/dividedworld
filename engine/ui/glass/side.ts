/**
 * The side HUD: the layout of a window that is wide and short, as a phone held sideways is, where the HUD is a rail at the
 * side (docs/plans/2026-12-30-landscape-phone-plan.md). `sideHud` is the rule, and `sideHudHere` is the one place the
 * plan's flag is read: every style and branch of the plan hangs on the root's mark `data-kb-hud="side"`, which useBoard.ts
 * sets from this and nothing sets while the flag is dark.
 */
import { useSyncExternalStore } from 'react';
import { engineFlags } from '../../flags.ts';
import { textSize } from '../appearance.ts';
import { WHERE } from '../where.ts';

export interface SideWindow { readonly width: number; readonly height: number; readonly textSize: number }

/** The narrowest window with room for a rail beside the page. */
const NARROWEST = 560;
/** A window is short under this height, and under the taller one from LARGE_TEXT up, where the same pieces take more of it. */
const SHORT = 480;
const SHORT_AT_LARGE_TEXT = 600;
const LARGE_TEXT = 150;

/** The rule alone. */
export function sideHud(w: SideWindow): boolean {
  return w.width > w.height && w.width >= NARROWEST && w.height < (w.textSize >= LARGE_TEXT ? SHORT_AT_LARGE_TEXT : SHORT);
}

/**
 * The rule for this window, while the feature is lit in this build. It reads the window's own width and height, so a browser
 * that shortens the window for a keyboard is judged by the height that is left.
 */
export function sideHudHere(size: number): boolean {
  if (typeof window === 'undefined' || !engineFlags.lit('landscape-phone', WHERE)) return false;
  return sideHud({ width: globalThis.innerWidth, height: globalThis.innerHeight, textSize: size });
}

/* One resize listener and one watch of the root's text size behind every caller, put up with the first and taken down with the last. */
const watchers = new Set<() => void>();
const changed = (): void => { for (const w of [...watchers]) w(); };
let watch: MutationObserver | null = null;

function subscribe(onChange: () => void): () => void {
  if (watchers.size === 0) {
    globalThis.addEventListener?.('resize', changed);
    if (typeof MutationObserver === 'function') {
      watch = new MutationObserver(changed);
      watch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-kb-text-size'] });
    }
  }
  watchers.add(onChange);
  return () => {
    watchers.delete(onChange);
    if (watchers.size > 0) return;
    globalThis.removeEventListener?.('resize', changed);
    watch?.disconnect();
    watch = null;
  };
}

const here = (): boolean => typeof window !== 'undefined' && sideHudHere(textSize());

/** Kept current as the window or the text size changes. */
export function useSideHud(): boolean {
  return useSyncExternalStore(subscribe, here, () => false);
}
