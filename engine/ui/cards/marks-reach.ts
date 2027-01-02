/**
 * The room a strip of marks takes (Marks.tsx `MarkStrip`), measured and told to what stands beside it. The strip is out of the page's flow, so neither can know it otherwise:
 *
 * - its own cell (`.kb-marks-anchor`) is told the strip's width, `--kb-marks-width` (marks.css), and takes that room in its row;
 * - the content area under its row is told how far the marks reach over it, `--kb-marks-reach`: the px from the area's right edge, inside its border, to the left edge of the leftmost strip. An effect that
 *   hangs something over the area's top border reads it to stand clear of the marks (body.ts says what an effect may count on).
 *
 * The area is the one directly under the strip's row: a post's body under its date row, an ORIGIN box's area under the box's head, which may hold two strips, and, in a view that lifted a post's words out of the page, the box it marks as standing under
 * its own row of marks (`data-kb-marks-under`). A strip that stands anywhere else (a fold's bar, a postbit, a thread's head) is over no area and tells none, and an area nobody tells is 0 (thread.css).
 *
 * One watcher serves the page, and what it is told of in a frame is read together and then written together, so a page of posts costs one layout and not one each. It is told only when a strip, what stands
 * after it in the row, or an area changes size: nothing here runs on a frame of its own. A value that has not changed is not written. What reads the reach is out of the flow, so writing it changes no size
 * the watcher watches.
 *
 * What moves an area and changes no size is told by whoever moves it, once the area is back: a landing shakes the area sideways while the strip above it stands still, and the mark it lands with appears
 * inside the shake, so that measure is off by as much as the shake (`measureReach`, called by Landing.tsx).
 */
import { rowOfStrip } from '../thread/fold.tsx';
import { areaOfRow, unturned } from './body.ts';

const WIDTH = '--kb-marks-width';
const REACH = '--kb-marks-reach';

/** The content area directly under the row `strip` stands in, or null where it stands over none. */
export function areaUnder(strip: Element): HTMLElement | null {
  const row = rowOfStrip(strip.parentElement);
  if (row?.matches('header.kb-act-meta')) return row.parentElement && areaOfRow(row.parentElement);
  const under = row?.nextElementSibling;
  if (under instanceof HTMLElement && under.hasAttribute('data-kb-marks-under')) return under;
  /* The box's row follows its head; a box with nothing to show has none. */
  const next = row?.matches('.kb-origin-head') ? row.nextElementSibling : null;
  return next instanceof HTMLElement && next.matches('[data-kb-post-row]') ? areaOfRow(next) : null;
}

/** The strips over each area, and the area each watched element speaks for (a strip, what stands after it, the area itself). */
const strips = new Map<HTMLElement, Set<HTMLElement>>();
const speaks = new Map<Element, HTMLElement>();
let watcher: ResizeObserver | null = null;
const watched = new Set<Element>();

function watch(el: Element): void {
  if (typeof ResizeObserver === 'undefined' || watched.has(el)) return;
  watcher ??= new ResizeObserver((entries) => told(entries.map((e) => e.target)));
  watched.add(el);
  watcher.observe(el);
}

function unwatch(el: Element): void {
  if (!watched.delete(el)) return;
  /* An element is watched only by a watcher there is. */
  watcher!.unobserve(el);
  if (watched.size === 0) { watcher!.disconnect(); watcher = null; }
}

function told(targets: readonly Element[]): void {
  /* The widths first: a cell's width can move the strip beside it (the ORIGIN box's head holds two). */
  tellWidths(targets.filter((el): el is HTMLElement => el instanceof HTMLElement && el.classList.contains('kb-marks')));
  tellReaches(new Set(targets.flatMap((el) => speaks.get(el) ?? [])));
}

function write(el: HTMLElement, name: string, value: string): void {
  if (el.style.getPropertyValue(name) !== value) el.style.setProperty(name, value);
}

function tellWidths(of: readonly HTMLElement[]): void {
  const widths = of.map((strip) => Math.ceil(strip.getBoundingClientRect().width));
  of.forEach((strip, i) => { if (strip.parentElement) write(strip.parentElement, WIDTH, `${widths[i]}px`); });
}

function tellReaches(areas: ReadonlySet<HTMLElement>): void {
  const reaches = [...areas].map((area) => [area, unturned(area, () => reachOver(area))] as const);
  for (const [area, reach] of reaches) write(area, REACH, `${reach}px`);
}

function reachOver(area: HTMLElement): number {
  const box = area.getBoundingClientRect();
  /* An area that is not drawn (its row shut, its tab hidden) has no marks over it; it is measured again as it is drawn. */
  if (box.width === 0) return 0;
  /* The rects are as drawn and the reach is in the layout's px: a view that is still scaling in draws them apart, and no size changes as it lands, so it is not measured again. Its scale is taken off however near 1 it is: the area's right edge moves by the area's whole width times what is left of the scaling, some px in the last half percent of it. Only a view scales: an area in the page whose box is another width is turned. */
  const drawn = area.hasAttribute('data-kb-marks-under') && area.offsetWidth > 0 ? box.width / area.offsetWidth : 1;
  const right = box.left + (area.clientLeft + area.clientWidth) * drawn;
  let reach = 0;
  for (const strip of strips.get(area) ?? []) {
    const s = strip.getBoundingClientRect();
    if (s.width > 0) reach = Math.max(reach, (right - s.left) / drawn);
  }
  return Math.ceil(reach);
}

/** Measures how far the marks reach over `area` again; nothing where no marks are over it. */
export function measureReach(area: HTMLElement): void {
  if (strips.has(area)) tellReaches(new Set([area]));
}

/** Tells `strip`'s cell its width, now and as it changes, until the returned function is called. */
export function watchWidth(strip: HTMLElement): () => void {
  tellWidths([strip]);
  watch(strip);
  return () => unwatch(strip);
}

/** Tells `area` how far `strip` reaches over it as either changes size, until the returned function is called: the last strip to go leaves the area as it was. A new watch is answered before the next paint. */
export function watchReach(strip: HTMLElement, area: HTMLElement): () => void {
  const over = strips.get(area) ?? new Set();
  strips.set(area, over.add(strip));
  /* What stands after the strip (the post's number) pushes it left. */
  const last = rowOfStrip(strip.parentElement)?.lastElementChild ?? null;
  const after = last && !last.contains(strip) && !last.querySelector('.kb-marks') ? last : null;
  speaks.set(strip, area);
  speaks.set(area, area);
  if (after) { speaks.set(after, area); watch(after); }
  watch(area);
  if (typeof ResizeObserver === 'undefined') tellReaches(new Set([area]));
  return () => {
    over.delete(strip);
    speaks.delete(strip);
    if (after) { speaks.delete(after); unwatch(after); }
    /* The strip that is left may move into the room of the one that goes, which changes no size. The one that goes is still in the page as this is called, so it is measured once the page is as it will be. */
    if (over.size > 0) { queueMicrotask(() => { if (strips.has(area)) tellReaches(new Set([area])); }); return; }
    strips.delete(area);
    speaks.delete(area);
    unwatch(area);
    area.style.removeProperty(REACH);
  };
}
