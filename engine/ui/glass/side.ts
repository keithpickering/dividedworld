/**
 * The side HUD: the layout of a window that is wide and short, as a phone held sideways is, where the HUD is a rail at the
 * side (docs/plans/2026-12-30-landscape-phone-plan.md). `sideHud` is the rule, and `landscapeLit` is the one place the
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

/** Whether the feature is lit in this build: the one place its flag is read. */
export function landscapeLit(): boolean {
  return engineFlags.lit('landscape-phone', WHERE);
}

/**
 * The rule for this window, while the feature is lit in this build. It reads the window's own width and height, so a browser
 * that shortens the window for a keyboard is judged by the height that is left.
 */
export function sideHudHere(size: number): boolean {
  if (typeof window === 'undefined' || !landscapeLit()) return false;
  return sideHud({ width: globalThis.innerWidth, height: globalThis.innerHeight, textSize: size });
}

/** The window right of the rail, less what a keyboard or a late note takes of it. */
export interface SideRoom { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number }
export interface SideLens { readonly at: 'beside' | 'over' | 'low'; readonly left: number; readonly top: number; readonly width: number; readonly height: number }

/* The narrowest room, at 100% text, that holds a readable page beside a readable Lens; both grow with the text. */
const BESIDE_FROM = 520;
const BESIDE_SHARE = 0.47;
const BESIDE_MIN = 280;
const BESIDE_MAX = 360;
const EDGE = 8;
const OVER_LEFT = 16;
/* A strip at the foot while a moment plays above it: its bar and a few lines. */
const LOW_SHARE = 0.28;
const LOW_MIN = 88;

/** Where the Lens stands in the room: beside the page where it has the width, else over the room, or low in it while the page is what the reader watches. */
export function sideLens(room: SideRoom, textSize: number, low: boolean): SideLens {
  const w = room.right - room.left;
  const h = room.bottom - room.top;
  const tall = Math.max(0, h - 2 * EDGE);
  if (w >= (BESIDE_FROM * textSize) / 100) {
    const width = Math.min(BESIDE_MAX, Math.max(BESIDE_MIN, Math.round(w * BESIDE_SHARE)));
    return { at: 'beside', left: room.right - EDGE - width, top: room.top + EDGE, width, height: tall };
  }
  const left = room.left + OVER_LEFT;
  const width = Math.max(0, w - OVER_LEFT - EDGE);
  if (!low) return { at: 'over', left, top: room.top + EDGE, width, height: tall };
  const height = Math.max(LOW_MIN, Math.round(h * LOW_SHARE));
  return { at: 'low', left, top: room.bottom - EDGE - height, width, height };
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

/*
 * The room's top and foot: how far the visual viewport's edges stand inside the window, which is what a keyboard covers. A
 * reader's pinch to zoom moves those edges too and covers nothing, so it counts as none. One listener however many callers, as above.
 */
let holding = 0;

function writeEdges(): void {
  const view = globalThis.visualViewport;
  const held = view && view.scale === 1 ? view : null;
  const top = held ? Math.max(0, Math.round(held.offsetTop)) : 0;
  const foot = held ? Math.max(0, Math.round(globalThis.innerHeight - held.offsetTop - held.height)) : 0;
  const style = document.documentElement.style;
  style.setProperty('--kb-room-top', `${top}px`);
  style.setProperty('--kb-room-foot', `${foot}px`);
}

/** Publishes `--kb-room-top` and `--kb-room-foot` on the root until the returned function is called, by every caller that asked. */
export function publishRoomEdges(): () => void {
  if (holding === 0) {
    globalThis.addEventListener('resize', writeEdges);
    globalThis.visualViewport?.addEventListener('resize', writeEdges);
    globalThis.visualViewport?.addEventListener('scroll', writeEdges);
  }
  holding += 1;
  writeEdges();
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    holding -= 1;
    if (holding > 0) return;
    globalThis.removeEventListener('resize', writeEdges);
    globalThis.visualViewport?.removeEventListener('resize', writeEdges);
    globalThis.visualViewport?.removeEventListener('scroll', writeEdges);
    document.documentElement.style.removeProperty('--kb-room-top');
    document.documentElement.style.removeProperty('--kb-room-foot');
  };
}

const here = (): boolean => typeof window !== 'undefined' && sideHudHere(textSize());

/** Kept current as the window or the text size changes. */
export function useSideHud(): boolean {
  return useSyncExternalStore(subscribe, here, () => false);
}
