/**
 * What stands in the content area a wall is on, as the Draw tile must keep clear of it: the words, the lines of what stands beside them, and the reactions row, read from the
 * page for tile.ts's rule (issue #2461).
 */
import type { Body, Edges } from './tile.ts';

const CONTROLS = 'a[href], button, input, select, textarea, img, svg, video, iframe, canvas';
/** The boxes of what `el` draws: each line of its words and each control or picture in it. What the engine lifts over a post's ink brings its own ground, so it is one box. */
function linesOf(el: Element): Edges[] {
  if (el.matches('[data-kb-over-ink]')) return [el.getBoundingClientRect()];
  const out: Edges[] = [...el.querySelectorAll(CONTROLS)].map((c) => c.getBoundingClientRect());
  const walker = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!(n as Text).data.trim() || n.parentElement!.closest('.kb-visually-hidden')) continue;
    const range = el.ownerDocument.createRange();
    range.selectNodeContents(n);
    out.push(...range.getClientRects());
  }
  return out;
}

const moved = (r: Edges, up: number): Edges => ({ left: r.left, top: r.top - up, right: r.right, bottom: r.bottom - up });

/** What the content area holds in its flow, the reactions row apart: the effects' own layers lie over all of it, and are nothing the tile could cover. Only its own row: an ORIGIN box's area has none, and never answers with the row of the post it stands in. */
export function partsOf(cell: HTMLElement): { readonly row: HTMLElement | null; readonly parts: readonly HTMLElement[] } {
  const all = ([...cell.children] as HTMLElement[]).filter((el) => !el.hasAttribute('data-kb-band'));
  const row = all.find((el) => el.classList.contains('kb-reactions')) ?? null;
  return { row, parts: all.filter((el) => el !== row) };
}

/**
 * The body as it lies with no line given to the tile, whose element is `foot`, `area` being the padding box of `cell`. Without the line (`foot` is then no taller than nothing) it is
 * as it is read. With it, what stands between the words and the foot would lie higher by the line, and the foot itself (the row and what is under it, or the
 * body's end) stays where the body has room to spare. Where it has none the foot would rise too, by at most the line: it is read as rising by all of it, the least room the
 * foot could have, so a place found clear is still clear once the line is gone.
 */
export function readBody(cell: HTMLElement, area: Edges, foot: Element): Body {
  const { row, parts } = partsOf(cell);
  const line = foot.getBoundingClientRect().height;
  const at = row ? [...cell.children].indexOf(row) : Infinity;
  const under = (el: Element) => [...cell.children].indexOf(el) > at;
  const over = parts.filter((el) => !under(el));
  const end = row ? row.getBoundingClientRect().top : area.bottom - (parseFloat(getComputedStyle(cell).paddingBottom) || 0);
  const flowEnd = Math.max(...over.map((el) => el.getBoundingClientRect().bottom + (parseFloat(getComputedStyle(el).marginBottom) || 0)));
  const rise = end - flowEnd > 1 ? 0 : line;
  const box = (el: Element): Edges => el.getBoundingClientRect();
  const rest = parts.flatMap((el): Edges[] => {
    if (el.contains(foot)) { const r = box(el); return [{ left: r.left, top: r.top, right: r.right, bottom: r.bottom - line }]; }
    return linesOf(el).map((r) => moved(r, under(el) ? rise : line));
  });
  const tiles = row ? [...row.querySelectorAll(':scope > ul > li, :scope > button, :scope > p')].map((el) => moved(box(el), rise)) : [];
  return { area: { ...area, bottom: area.bottom - rise }, row: tiles, rest };
}
