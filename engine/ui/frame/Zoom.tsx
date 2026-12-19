/**
 * The caption's travel (the window toy's design, section 5): Windows' zoom was the title bar's strip, without its words, running from one box to
 * the other in eight steps over about 230ms. `<Zoom />` is that strip, one box mounted once by the frame while the toy is lit, invisible except
 * while it runs; `zoom(from, to)` runs it with the Web Animations API over left, top, width and height and resolves when it ends. Where nothing
 * can travel (motion is reduced, by the device or the player's setting, `motionReduced()`; the browser has no `animate`; no box is mounted) it
 * resolves at once and draws nothing, and `travels()` says so beforehand, so a caller changes its state in the same tick it was pressed.
 *
 * A zoom always ends: if the animation's `finished` has not settled in twice its length, a timer cancels it, so no state a zoom holds (a press
 * turned away, an item drawn unseen) outlives it (CLAUDE.md, "No player is ever stuck"). Each zoom holds a token and only the latest one clears
 * the box's state, so a zoom a move or a newer zoom overtook ends without touching the newer one's, and `travel` tells its caller it was overtaken.
 *
 * The store here is the little the frame's two sides share: the title bar's last box while the window was open (`noteBar`), where the bar will
 * stand when the window comes back (`barPlace`), the minimize's zoom that waits for the taskbar item to be laid out (`awayFrom`), whether the
 * item is still hidden for it, and whether the zoom back is running, which turns a second press away.
 */
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { motionReduced } from '../appearance.ts';
import './zoom.css';

/** The animation's length and easing: eight steps, as Windows' zoom stood. */
export const ZOOM_MS = 230;
export const ZOOM_EASING = 'steps(8, end)';

let box: HTMLElement | null = null;
let running = false;
let hiding = false;
let pending: DOMRect | null = null;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((f) => f());
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };

/** True when a zoom would draw: a box is mounted, the browser animates and motion is not reduced. */
export function travels(): boolean {
  return box !== null && typeof box.animate === 'function' && !motionReduced();
}

/**
 * True while the zoom back runs: a press on the item or the icon then does nothing. Minimize's own zoom is not one: it ends at the item, which is
 * pressable the moment it is laid out (it is only drawn unseen), so a press then waits for that zoom (`whenShown`) rather than being lost.
 */
export function zooming(): boolean {
  return running && !hiding;
}

/** A promise that resolves when the item is no longer hidden for Minimize's zoom, or null when it is not hidden now. */
export function whenShown(): Promise<void> | null {
  if (!hiding) return null;
  return new Promise((resolve) => {
    const off = subscribe(() => { if (!hiding) { off(); resolve(); } });
  });
}

/** The taskbar item is drawn at opacity 0 while this is true: the caption is on its way to it. */
export function useItemHidden(): boolean {
  return useSyncExternalStore(subscribe, () => hiding, () => false);
}

/** The latest zoom's token, its animation, and the timer that ends it. Only the latest clears the box's state. */
let latest = 0;
let animation: Animation | null = null;

function settle(): void {
  running = false;
  box?.removeAttribute('data-kb-zooming');
}

/**
 * Runs the caption from one box to the other. Resolves true when this zoom ended as the latest, false when a newer zoom or `cancelZoom`
 * overtook it (its caller then does nothing: the state it held is the newer one's). Resolves at once, true, where nothing travels.
 */
export async function travel(from: DOMRect, to: DOMRect): Promise<boolean> {
  const el = box;
  if (!travels() || el === null) return true;
  animation?.cancel();
  const mine = ++latest;
  running = true;
  el.setAttribute('data-kb-zooming', '');
  const at = (r: DOMRect): Keyframe => ({ left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
  const own = el.animate([at(from), at(to)], { duration: ZOOM_MS, easing: ZOOM_EASING });
  animation = own;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    /* An animation that never settles (a tab the browser has parked, a stub) is cancelled by the timer, which settles it. */
    await Promise.race([own.finished, new Promise<void>((resolve) => { timer = setTimeout(() => { own.cancel(); resolve(); }, ZOOM_MS * 2); })]);
  } catch {
    /* A cancelled animation (the box unmounted, a newer zoom) is an ended one. */
  } finally {
    clearTimeout(timer);
    if (mine === latest) { animation = null; settle(); }
  }
  return mine === latest;
}

export async function zoom(from: DOMRect, to: DOMRect): Promise<void> {
  await travel(from, to);
}

/** Ends whatever zoom runs or waits, and shows the item: the window came back by another road (a move) or the frame went. The overtaken zoom's caller does nothing. */
export function cancelZoom(): void {
  const was = pending !== null || hiding || running;
  latest += 1;
  pending = null;
  hiding = false;
  const a = animation;
  animation = null;
  settle();
  a?.cancel();
  if (was) changed();
}

/**
 * Minimize's zoom: the window is already away, and the item is not laid out yet, so the title bar's box waits here until the item takes it
 * (`takeAway`), which then zooms to the item's own box. The item is hidden from now until the zoom ends. Nothing is kept where nothing travels.
 */
export function awayFrom(bar: DOMRect): void {
  if (!travels()) return;
  pending = bar;
  hiding = true;
  changed();
}

/** The item calls this when it is laid out: it zooms the waiting bar to the item's box and shows the item when the zoom ends, unless it was overtaken. */
export function takeAway(item: HTMLElement | null): void {
  const from = pending;
  pending = null;
  if (from === null) return;
  if (item === null) { hiding = false; changed(); return; }
  void travel(from, item.getBoundingClientRect()).then((latestOne) => { if (latestOne) { hiding = false; changed(); } });
}

/* The bar's box while the window was open, with where the window's own left and width stood then, so a resize while away moves it. */
let bar: { rect: DOMRect; left: number; width: number } | null = null;
let probe: HTMLElement | null = null;

/** The window's left edge and width as the root's custom properties lay them out now, read through the probe (zoom.css): `var()` resolves in layout, where a parse would not. */
function windowNow(): { left: number; width: number } {
  if (probe === null) return { left: 0, width: window.innerWidth };
  const r = probe.getBoundingClientRect();
  return { left: r.left, width: r.width };
}

/** The title bar's box, read while the window is open. */
export function noteBar(rect: DOMRect): void {
  bar = { rect, ...windowNow() };
}

/**
 * Where the title bar will be laid out when the window is back: the last box read while open, corrected for a resize by the window's left and
 * width (`--kb-window-left`, `--kb-window-width`) now against then, or the screen's width where nothing was read.
 */
export function barPlace(): DOMRect {
  const now = windowNow();
  if (bar === null) return new DOMRect(now.left, 0, now.width, 18);
  const { rect } = bar;
  return new DOMRect(rect.left + (now.left - bar.left), Math.max(0, rect.top), Math.max(0, rect.width + (now.width - bar.width)), rect.height);
}

export function Zoom() {
  const ref = useRef<HTMLDivElement>(null);
  const probeRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box = ref.current;
    probe = probeRef.current;
    return () => {
      /* An unmount ends a zoom: its animation is cancelled, and nothing is left hidden, waiting or running. */
      cancelZoom();
      box = null;
      probe = null;
      bar = null;
      changed();
    };
  }, []);
  return (
    <>
      <div ref={ref} className="kb-zoom" aria-hidden="true" />
      <div ref={probeRef} className="kb-zoom-probe" aria-hidden="true" />
    </>
  );
}
