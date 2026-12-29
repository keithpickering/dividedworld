/**
 * The drag of a piece (docs/plans/2026-12-28-cut-to-pieces-plan.md, Task 4): one pointer at a time, captured. While it moves, the element's `transform` is written once a frame and nothing else changes; the piece
 * is let go where the pointer went up, which the last move may not have reached, or where it was last where the pointer is canceled, lost or the page hidden. Held near the window's top or bottom it scrolls the page.
 */
import { useEffect, useRef, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { heldIn, type Kept, type Size } from './puzzle.ts';
import { transformOf } from './Pieces.tsx';

/** A pointer that never went this far from where it went down was a press, and moves nothing. */
const SLOP = 5;
/** How near the window's top or bottom a held piece scrolls it, and the most a frame scrolls, px. */
const EDGE = 70, STEP = 12;

interface Held {
  readonly n: number; readonly pointer: number; readonly el: HTMLElement; readonly from: readonly [number, number];
  /* Where it went down, in the window's x and the page's y; where the pointer is now, in the window's. */
  readonly x: number; readonly y: number;
  cx: number; cy: number; far: boolean; dirty: boolean;
}

export interface Dragged {
  /** The puzzle as it lies, or null while nothing may be pressed. */
  readonly puzzle: () => { readonly kept: Kept; readonly size: Size } | null;
  /** A piece has begun to move. */
  readonly onLift: (n: number) => void;
  /** It was let go here, in shares of the picture; answers with the puzzle after. */
  readonly onDrop: (n: number, at: readonly [number, number]) => Kept;
}

/** `busy` is true from a piece's first move until it is let go: the picture is not made meanwhile (picture.ts). */
export function useDrag(board: RefObject<HTMLElement | null>, busy: RefObject<boolean>, how: Dragged) {
  const held = useRef<Held | null>(null);
  const top = useRef(2);
  const frame = useRef(0);
  const latest = useRef(how);
  latest.current = how;

  const placeOf = (d: Held, size: Size): [number, number] => [d.from[0] + (d.cx - d.x) / size.w, d.from[1] + (d.cy + window.scrollY - d.y) / size.h];

  const tick = () => {
    const d = held.current;
    const is = latest.current.puzzle();
    if (!d || !is) return;
    const v = d.cy < EDGE ? d.cy - EDGE : Math.max(0, d.cy - (window.innerHeight - EDGE));
    if (v !== 0) {
      const was = window.scrollY;
      window.scrollBy(0, Math.max(-STEP, Math.min(STEP, v / 5)));
      d.dirty ||= window.scrollY !== was;
    }
    if (d.dirty) d.el.style.transform = transformOf(heldIn(is.kept, placeOf(d, is.size)), is.size, is.kept);
    d.dirty = false;
    frame.current = requestAnimationFrame(tick);
  };

  /** Lets go of the piece where the pointer was last. */
  const release = () => {
    const d = held.current;
    if (!d) return;
    held.current = null;
    busy.current = false;
    cancelAnimationFrame(frame.current);
    d.el.removeAttribute('data-held');
    const is = latest.current.puzzle();
    if (!d.far || !is) return;
    const now = latest.current.onDrop(d.n, placeOf(d, is.size));
    /* Written here too: React writes only what differs from what it last wrote, and a drop that leaves a piece where it was differs in nothing. */
    d.el.style.transform = transformOf(now.at[d.n] ?? [(d.n % now.cols) / now.cols, Math.floor(d.n / now.cols) / now.rows], is.size, now);
    if (!now.at[d.n]) d.el.setAttribute('data-pop', '');
  };

  const move = (e: ReactPointerEvent) => {
    const d = held.current;
    if (!d || e.pointerId !== d.pointer) return null;
    d.cx = e.clientX;
    d.cy = e.clientY;
    d.dirty = true;
    if (!d.far && Math.hypot(d.cx - d.x, d.cy + window.scrollY - d.y) >= SLOP) {
      d.far = true;
      busy.current = true;
      d.el.setAttribute('data-held', '');
      latest.current.onLift(d.n);
      frame.current = requestAnimationFrame(tick);
    }
    return d;
  };

  useEffect(() => {
    const el = board.current;
    /* A finger on a loose piece never scrolls the page, whatever a browser makes of `touch-action`; only a listener that is not passive may say so. */
    const touch = (e: Event) => {
      const n = (e.target as Element).closest('[data-dw-hit]')?.parentElement?.getAttribute('data-dw-piece');
      if (n != null && latest.current.puzzle()?.kept.at[Number(n)] && e.cancelable) e.preventDefault();
    };
    const hidden = () => { if (document.visibilityState === 'hidden') release(); };
    el?.addEventListener('touchstart', touch, { passive: false });
    document.addEventListener('visibilitychange', hidden);
    return () => {
      el?.removeEventListener('touchstart', touch);
      document.removeEventListener('visibilitychange', hidden);
      held.current = null;
      cancelAnimationFrame(frame.current);
    };
  }, [board]);

  return {
    on: {
      onPointerDown: (e: ReactPointerEvent) => {
        const hit = (e.target as Element).closest<HTMLElement>('[data-dw-hit]');
        const is = latest.current.puzzle();
        if (held.current || !hit || !is || e.button > 0) return;
        const el = hit.parentElement!;
        const n = Number(el.getAttribute('data-dw-piece'));
        const from = is.kept.at[n];
        if (!from) return;
        hit.setPointerCapture?.(e.pointerId);
        el.style.zIndex = String(++top.current);
        held.current = { n, pointer: e.pointerId, el, from, x: e.clientX, y: e.clientY + window.scrollY, cx: e.clientX, cy: e.clientY, far: false, dirty: false };
      },
      onPointerMove: (e: ReactPointerEvent) => { move(e); },
      onPointerUp: (e: ReactPointerEvent) => { if (move(e)) release(); },
      onPointerCancel: (e: ReactPointerEvent) => { if (e.pointerId === held.current?.pointer) release(); },
      onLostPointerCapture: (e: ReactPointerEvent) => { if (e.pointerId === held.current?.pointer) release(); },
      onContextMenu: (e: { preventDefault(): void }) => e.preventDefault(),
    },
  };
}
