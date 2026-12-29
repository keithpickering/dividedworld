/**
 * A page laid out by hand for jsdom, which lays nothing out, for this folder's builder tests (still.test.tsx, faces.test.tsx).
 *
 * - `data-box="x y w h"` gives an element its box; an element without one has none (no client rects, a zero rect).
 * - `data-css="name: value; ..."` is what `getComputedStyle` answers for it, and `data-before` / `data-after` for its pseudo-elements. A name not given falls back to the inline style, and `display` and
 *   `visibility` to what a browser would say.
 * - Text is laid out in its parent's box, 10 px a character and 20 px a line, wrapped at the box's width.
 */
import { vi } from 'vitest';

const INLINE = new Set(['A', 'B', 'I', 'EM', 'SPAN', 'IMG', 'U', 'S', 'CODE', 'STRONG', 'SMALL', 'BR', 'CANVAS', 'VIDEO']);

export const rectOf = (x: number, y: number, w: number, h: number): DOMRect => ({ x, y, width: w, height: h, left: x, top: y, right: x + w, bottom: y + h, toJSON: () => ({}) }) as DOMRect;

const boxOf = (el: Element): DOMRect | null => {
  const said = el.getAttribute('data-box');
  if (said === null) return null;
  const [x, y, w, h] = said.split(' ').map(Number) as [number, number, number, number];
  return rectOf(x, y, w, h);
};

const parse = (text: string | null): Record<string, string> => Object.fromEntries((text ?? '').split(';').filter((d) => d.includes(':')).map((d) => [d.slice(0, d.indexOf(':')).trim(), d.slice(d.indexOf(':') + 1).trim()]));

function valueOf(el: Element, name: string, pseudo: string | null): string {
  const own = parse(el.getAttribute(pseudo === '::before' ? 'data-before' : pseudo === '::after' ? 'data-after' : 'data-css'))[name];
  if (own !== undefined) return own;
  if (pseudo) return '';
  const inline = (el as HTMLElement).style?.getPropertyValue(name);
  if (inline) return inline;
  if (name === 'display') return INLINE.has(el.tagName) ? 'inline' : 'block';
  if (name === 'visibility') return el.parentElement ? valueOf(el.parentElement, name, null) : 'visible';
  return '';
}

/** The rects of the characters `from` to `to` of a text node, a rect for each line they are on. */
function textRects(node: Text, from: number, to: number): DOMRect[] {
  const box = node.parentElement && boxOf(node.parentElement);
  if (!box || to <= from) return [];
  const per = Math.max(1, Math.floor(box.width / 10));
  const out: DOMRect[] = [];
  for (let line = Math.floor(from / per); line * per < to; line++) {
    const a = Math.max(from, line * per), b = Math.min(to, (line + 1) * per);
    out.push(rectOf(box.left + (a - line * per) * 10, box.top + line * 20, (b - a) * 10, 20));
  }
  return out;
}

function rangeRects(range: Range): DOMRect[] {
  const { startContainer: from, endContainer: to, startOffset, endOffset } = range;
  if (from === to && from instanceof Text) return textRects(from, startOffset, endOffset);
  const out: DOMRect[] = [];
  const root = range.commonAncestorContainer;
  const walk = document.createTreeWalker(root);
  for (let node: Node | null = walk.currentNode; node; node = walk.nextNode()) {
    if (node === root || !range.intersectsNode(node)) continue;
    if (node instanceof Text) out.push(...textRects(node, node === from ? startOffset : 0, node === to ? endOffset : node.length));
    else if (node instanceof Element && from === to && from.childNodes[startOffset] === node) { const box = boxOf(node); if (box) out.push(box); }
  }
  return out;
}

/** Lays the page out until `vi.restoreAllMocks` and `takeDown`. */
export function layOut(): void {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) { return boxOf(this) ?? rectOf(0, 0, 0, 0); });
  vi.spyOn(Element.prototype, 'getClientRects').mockImplementation(function (this: Element) { const b = boxOf(this); return (b ? [b] : []) as unknown as DOMRectList; });
  Object.defineProperty(Range.prototype, 'getClientRects', { configurable: true, value(this: Range) { return rangeRects(this); } });
  vi.stubGlobal('getComputedStyle', (el: Element, pseudo?: string | null) => ({ getPropertyValue: (name: string) => valueOf(el, name, pseudo ?? null) }));
}

export function takeDown(): void {
  delete (Range.prototype as { getClientRects?: unknown }).getClientRects;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
}

/** A row of the given box in a thread's post, holding `inside`. */
export function rowWith(inside: string, box = '0 0 600 300'): HTMLElement {
  const host = document.createElement('div');
  host.innerHTML = `<div class="kb-act" data-kb-seq="3" data-kb-kind="post"><div class="kb-act-grid" data-kb-post-row data-box="${box}">${inside}</div></div>`;
  document.body.append(host);
  return host.querySelector<HTMLElement>('[data-kb-post-row]')!;
}
