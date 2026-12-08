/**
 * The room a wide window leaves at the column's left (#1497, the owner's answer of 2026-12-08): the title's lockup always bleeds off the window's left edge,
 * and on a window wider than the column (centered, 1440px at the Main layout) that edge is this far past the column's. It is measured where the column
 * stands, not worked out from the window's width, which a scrollbar that takes room would make wrong, and written as `--kb-head-reach` on the column
 * (shell.css has it at 0 until then; parts.css adds it to the head's bleed). It is in the column's own pixels, which the board's zoom scales.
 */
import { useLayoutEffect, type RefObject } from 'react';

/** How far the column's left edge is from its parent's, in the column's own pixels (never below nothing). */
export function headReach(column: HTMLElement): number {
  const parent = column.parentElement;
  if (!parent) return 0;
  const zoom = parseFloat(getComputedStyle(column).zoom) || 1;
  return Math.max(0, Math.round((column.getBoundingClientRect().left - parent.getBoundingClientRect().left) / zoom * 100) / 100);
}

/** Keeps `--kb-head-reach` on the column current: measured as it mounts, before it is painted, and as the page it stands in changes size. */
export function useHeadReach(column: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const el = column.current;
    if (!el) return;
    const measure = () => el.style.setProperty('--kb-head-reach', `${headReach(el)}px`);
    measure();
    const watch = typeof ResizeObserver === 'function' && el.parentElement ? new ResizeObserver(measure) : null;
    watch?.observe(el.parentElement!);
    window.addEventListener('resize', measure);
    return () => { watch?.disconnect(); window.removeEventListener('resize', measure); el.style.removeProperty('--kb-head-reach'); };
  }, [column]);
}
