/**
 * The row's room for Cut to Pieces (docs/plans/2026-12-28-cut-to-pieces-plan.md, Task 4). The post's own height is read with the hold off, in one task, so nothing is painted without it and no hold feeds back into
 * what is read; then the row carries `data-dw-cut` and the stylesheet holds it to the picture's height and the foot's, and the post's content area to the height it had, so that what is in it is drawn as before and is only clipped. It is read again on a new width, and when `gen` says the post changed.
 */
import { useLayoutEffect, useState, type RefObject } from 'react';
import { areaOfRow, rowOf } from '../../../../engine/ui/cards/body.ts';
import { pictureTall, type Count, type Size } from './puzzle.ts';

/** A test's page lays nothing out, not even its own root (jsdom); a browser whose row is not shown still lays that out, and so waits for the row. */
const laysOut = () => document.documentElement.getClientRects().length > 0;
const UNLAID: Size = { w: 600, h: 300 };

/** The picture's size, or null until the row has a width. */
export function useRoom(root: RefObject<HTMLElement | null>, foot: RefObject<HTMLElement | null>, count: Count, gen: number): Size | null {
  const [size, setSize] = useState<Size | null>(null);
  const [under, setUnder] = useState(0);

  useLayoutEffect(() => {
    const row = root.current && rowOf(root.current);
    if (!row) return;
    let width = -1;
    const read = (): Size => {
      if (!laysOut()) return UNLAID;
      const held = row.hasAttribute('data-dw-cut');
      const [x, y] = [window.scrollX, window.scrollY];
      row.removeAttribute('data-dw-cut');
      const is = { w: row.offsetWidth, h: row.offsetHeight };
      const area = areaOfRow(row)?.offsetHeight;
      if (area) row.style.setProperty('--dw-cut-area', `${area}px`);
      if (held) row.setAttribute('data-dw-cut', '');
      /* A row that was taller held than not can have pulled the page up with it. */
      if (window.scrollY !== y) window.scrollTo(x, y);
      return is;
    };
    const measure = () => {
      const post = read();
      if (post.w <= 0) return;
      width = post.w;
      const h = pictureTall(post, count);
      setSize((was) => (was?.w === post.w && was.h === h ? was : { w: post.w, h }));
    };
    measure();
    if (typeof ResizeObserver !== 'function') return;
    /* Its height is the hold's own, so only its width is news. */
    const rows = new ResizeObserver(() => { if (row.offsetWidth !== width) measure(); });
    rows.observe(row);
    return () => rows.disconnect();
  }, [root, count, gen]);

  /* The foot's height changes as its words open and as they wrap. */
  useLayoutEffect(() => {
    const el = foot.current;
    if (!el) return;
    const measure = () => setUnder(el.offsetHeight);
    measure();
    if (typeof ResizeObserver !== 'function') return;
    const feet = new ResizeObserver(measure);
    feet.observe(el);
    return () => feet.disconnect();
  });

  useLayoutEffect(() => {
    const row = root.current && rowOf(root.current);
    if (!row || !size) return;
    row.setAttribute('data-dw-cut', '');
    row.style.setProperty('--dw-cut-tall', `${size.h + under}px`);
    row.style.setProperty('--dw-cut-foot', `${under}px`);
  }, [root, size, under]);
  useLayoutEffect(() => {
    const row = root.current && rowOf(root.current);
    return () => {
      row?.removeAttribute('data-dw-cut');
      row?.style.removeProperty('--dw-cut-tall');
      row?.style.removeProperty('--dw-cut-foot');
      row?.style.removeProperty('--dw-cut-area');
    };
  }, [root]);

  return size;
}
