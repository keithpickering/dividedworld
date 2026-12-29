/**
 * The still picture of a post that Cut to Pieces cuts up (docs/plans/2026-12-28-cut-to-pieces-plan.md, Task 2). `stillOf` reads everything it needs from the live row at once, in one pass of layout reads, and builds one master
 * copy from it; `piece(n)` clones the master and draws its canvases. After `stillOf` nothing reads the row, and nothing ever writes to it.
 * One thing still does so by way of the browser: a copy has no ids, so a drawing's own `url(#...)` (a Steel Chair's bend, a gradient) finds the live row's, as Tune It Out's picture does, and a piece shows it as the row has it now.
 *
 * The copy is a copy of the post as it stood: nothing in it moves, loads or plays, nothing below the cut is in it that need not be, and each canvas holds only the piece's own box of what was there.
 */
import { unturned } from '../../../../engine/ui/cards/body.ts';
import { NEVER, OVER_THE_SET, shellOf } from '../row-copy.ts';
import { DENT_SCALE } from '../steel-chair/dent.ts';
import './still.css';

/** The canvas pixels all the pieces of one still hold together, at most. */
export const MOST_PX = 8_000_000;
/** How far a Steel Chair's bend moves a pixel at most (steel-chair/dent.ts): what a piece takes from around its own box of anything bent. */
const BENT = DENT_SCALE / 2;
/** The lines kept past the cut in a long text: `text-wrap: pretty` (base.css) sets the last few lines by those after them. */
const MARGIN_LINES = 4;

export interface Still {
  /** The copy that goes behind piece `n`'s outline: a new element of a cell plus `pad` on every side, showing the row there. */
  piece(n: number): HTMLElement;
}

interface How { readonly wide: number; readonly tall: number; readonly cols: number; readonly rows: number; readonly pad: number }

/** Elements whose empty shell, below the cut, is a plain `div`: a clone of one would load, play or draw itself. */
const REPLACED = new Set(['img', 'video', 'canvas', 'iframe', 'audio', 'object', 'embed', 'input', 'select', 'textarea']);
const PICTURES = 'canvas, img, video';
const PLAYERS = 'iframe, audio, object, embed';
/** What a canvas that stands for a picture or a video never takes from it. */
const OF_THE_MEDIUM = new Set(['src', 'srcset', 'sizes', 'width', 'height', 'alt', 'loading', 'decoding', 'referrerpolicy', 'controls', 'preload', 'poster', 'autoplay', 'loop', 'muted', 'playsinline', 'crossorigin', 'usemap', 'name', 'tabindex', 'style']);
/** The properties that place and dress an element, written on what stands for one whose tag selectors no longer match it. */
const PLACING = [
  'display', 'position', 'top', 'right', 'bottom', 'left', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left', 'float', 'clear', 'vertical-align', 'transform', 'transform-origin', 'translate', 'rotate', 'scale', 'opacity', 'filter',
  'mix-blend-mode', 'mask', 'clip-path', 'z-index', 'box-shadow', 'background', 'image-rendering', 'align-self', 'justify-self', 'order', 'flex', 'grid-area', 'visibility', 'border-radius',
  ...['top', 'right', 'bottom', 'left'].flatMap((side) => ['width', 'style', 'color'].map((of) => `border-${side}-${of}`)),
];

const px = (value: string): number => parseFloat(value) || 0;
const styleOf = (el: Element, pseudo?: string) => { const s = getComputedStyle(el, pseudo); return (name: string): string => s.getPropertyValue(name) ?? ''; };
const set = (el: HTMLElement, styles: Record<string, string>, priority = '') => { for (const [name, value] of Object.entries(styles)) el.style.setProperty(name, value, priority); };
/** The size the layout gave an element, which a turn or a scale of its drawn box does not change. A layout size is a whole number, so where the two are the same but for that, the box's fraction is kept. */
const laidOut = (el: Element, rect: DOMRect) => {
  const of = (layout: number, drawn: number) => (layout && Math.abs(layout - drawn) >= 1 ? layout : drawn);
  return { w: of((el as HTMLElement).offsetWidth, rect.width), h: of((el as HTMLElement).offsetHeight, rect.height) };
};
const blank = () => document.createElement('canvas');

/* Below the cut. */

/** A node as read off the row: what is in it, and where it stands. `line` is the top of the line (or of the block, with its margin) that an element starts, or that a text is cut at; null for an element with no box. */
type Seen =
  | { readonly text: Text; readonly cut: number | null; readonly line: number }
  | { readonly el: Element; readonly kids: readonly Seen[]; readonly gone: boolean; readonly size: { readonly w: number; readonly h: number }; readonly inline: boolean; readonly line: number | null };

/** The top of the line of `height` that a box of words stands in the middle of. */
const lineTop = (rect: DOMRect, height: number) => rect.top - (height - rect.height) / 2;

/** Where a long text that runs past the cut is cut, and the first box of what is left out. */
function cutOf(text: Text, limit: number): { cut: number; first: DOMRect } | null {
  const range = document.createRange();
  if (typeof range.getClientRects !== 'function') return null;
  const rects = (from: number, to: number) => { range.setStart(text, from); range.setEnd(text, to); return range.getClientRects(); };
  const whole = Array.from(rects(0, text.length));
  if (!whole.some((r) => r.top >= limit)) return null;
  /* A long post is many texts, and nearly all of them are wholly past the cut. */
  if (whole[0]!.top >= limit) return { cut: 0, first: whole[0]! };
  let lo = 0, hi = text.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    const first = rects(mid, text.length)[0];
    if (first && first.top < limit) lo = mid + 1; else hi = mid;
  }
  if (/[\uD800-\uDBFF]/.test(text.data.charAt(lo - 1))) lo -= 1;
  return { cut: lo, first: rects(lo, text.length)[0]! };
}

/** Reads a node and all in it, and answers with the highest top of it and of everything in it (px from the row's), for a box that has one. */
function scan(el: Element, top: number, tall: number): { seen: Seen; highest: number } {
  const rect = el.getBoundingClientRect();
  const boxed = el.getClientRects().length > 0;
  const read = styleOf(el);
  const line = px(read('line-height')) || 20;
  const inline = /^(inline|contents)$/.test(read('display'));
  let highest = boxed ? rect.top - top : Infinity;
  const kids: Seen[] = [];
  /* An svg is one drawing: nothing of it is left out. */
  if (el.namespaceURI !== 'http://www.w3.org/2000/svg') {
    /* Words go down the page, so once one text is past the cut the texts after it are, and are left out unmeasured, until something stays between them: then the next one's place is wanted again. */
    let past = false;
    for (const node of el.childNodes) {
      if (node instanceof Text) {
        if (past) { kids.push({ text: node, cut: 0, line: 0 }); continue; }
        /* A text is measured only where its element runs past the cut by the margin at all. */
        const limit = top + tall + MARGIN_LINES * line;
        const cut = boxed && rect.bottom > limit ? cutOf(node, limit) : null;
        past = cut !== null;
        kids.push({ text: node, cut: cut?.cut ?? null, line: cut ? lineTop(cut.first, line) : 0 });
      } else if (node instanceof Element && !node.matches(OVER_THE_SET) && !node.matches('picture > source')) {
        const kid = scan(node, top, tall);
        highest = Math.min(highest, kid.highest);
        if (kid.highest < tall) past = false;
        kids.push(kid.seen);
      }
    }
  }
  const starts = boxed ? (inline ? lineTop(rect, line) : rect.top - px(read('margin-top'))) : null;
  return { seen: { el, kids, gone: boxed && highest >= tall, size: laidOut(el, rect), inline, line: starts }, highest };
}

/** Takes off a clone everything a copy never carries, from it and from all in it. */
function strip(el: Element): void {
  for (const each of [el, ...el.querySelectorAll('*')]) {
    for (const name of [...NEVER, 'inert']) each.removeAttribute(name);
    if (each.matches('input, select, textarea, button')) each.removeAttribute('name');
  }
}

/** An element of `size` to the px, whatever its class says. */
const hold = (el: HTMLElement, size: { w?: number; h: number }) => set(el, {
  ...(size.w === undefined ? {} : { width: `${size.w}px`, 'min-width': '0px', 'max-width': 'none' }),
  height: `${size.h}px`, 'min-height': '0px', 'max-height': 'none', 'box-sizing': 'border-box',
}, 'important');

/** The empty shell that keeps the room of an element left out, so that what comes after it stays where it was. */
function shellFor(seen: Extract<Seen, { el: Element }>): HTMLElement {
  /* A line break's room is the break itself. */
  if (seen.el.localName === 'br') return document.createElement('br');
  const shell = REPLACED.has(seen.el.localName) ? document.createElement('div') : seen.el.cloneNode(false) as HTMLElement;
  if (shell.localName === 'div') shell.className = seen.el.getAttribute('class') ?? '';
  strip(shell);
  hold(shell, seen.size);
  if (styleOf(seen.el)('display') === 'inline') shell.style.display = 'inline-block';
  return shell;
}

/** What stands in the master for an element of the row: itself, a canvas for a picture or a video, or an empty box for what loads or plays. */
function standIn(el: Element): HTMLElement {
  const picture = el.matches('img, video');
  if (!picture && !el.matches(PLAYERS)) return el.cloneNode(false) as HTMLElement;
  const made = picture ? blank() : document.createElement('div');
  for (const { name, value } of el.attributes) if (!OF_THE_MEDIUM.has(name) && !(name === 'data' && !picture)) made.setAttribute(name, value);
  made.style.cssText = (el as HTMLElement).style.cssText;
  const read = styleOf(el);
  for (const name of PLACING) { const value = read(name); if (value) made.style.setProperty(name, value); }
  if (!picture) {
    const size = laidOut(el, el.getBoundingClientRect());
    hold(made, size);
    if (size.w === 0 || size.h === 0) made.style.display = 'none';
  }
  return made;
}

/** Moves all that is in a copy by as much as its original is scrolled: a clone starts at its own beginning, and one not on the page yet cannot be scrolled. `of`: what each child is the copy of. */
function shiftBy(copy: HTMLElement, x: number, y: number, of: ReadonlyMap<Node, Element>): void {
  for (const node of [...copy.childNodes]) {
    let kid = node as HTMLElement;
    if (!(node instanceof Element)) { kid = document.createElement('span'); node.replaceWith(kid); kid.append(node); }
    const read = of.has(node) ? styleOf(of.get(node)!) : () => '';
    if (!/^(relative|absolute)$/.test(read('position'))) kid.style.setProperty('position', 'relative');
    set(kid, { left: `${px(read('left')) - x}px`, top: `${px(read('top')) - y}px` });
  }
}

/** The master's copy of what was read. `lost` says that something was left out of it and no block has yet kept its height. */
function build(seen: Extract<Seen, { el: Element }>, copies: Map<Element, HTMLElement>): { copy: HTMLElement; lost: boolean } {
  if (seen.el.namespaceURI === 'http://www.w3.org/2000/svg') {
    const copy = seen.el.cloneNode(true) as HTMLElement;
    strip(copy);
    const own = [seen.el, ...seen.el.querySelectorAll('*')];
    [copy, ...copy.querySelectorAll<HTMLElement>('*')].forEach((made, i) => copies.set(own[i]!, made));
    return { copy, lost: false };
  }
  const copy = standIn(seen.el);
  strip(copy);
  copies.set(seen.el, copy);
  /* What has nothing in it of its own once it stands for something else: a video's sources, a canvas's fallback words. */
  if (seen.el.matches(`${PICTURES}, ${PLAYERS}`)) return { copy, lost: false };
  let lost = false;
  const last = seen.kids.map((kid) => ('text' in kid ? kid.cut === null && kid.text.data.trim() !== '' : !kid.gone)).lastIndexOf(true);
  /* The top of the line a long text was cut at, until the next thing that stays: one spacer stands for all that is left out between them. */
  let from: number | null = null;
  seen.kids.forEach((kid, i) => {
    if ('text' in kid) {
      if (kid.cut === null) { if (from === null) copy.append(kid.text.cloneNode()); return; }
      lost = true;
      if (kid.cut > 0) copy.append(kid.text.data.slice(0, kid.cut));
      from ??= kid.line;
    } else if (kid.gone) {
      lost = true;
      if (from === null && i < last) copy.append(shellFor(kid));
    } else {
      if (from !== null && kid.line !== null) {
        const spacer = document.createElement('span');
        set(spacer, { display: 'block', height: `${kid.line - from}px` });
        copy.append(spacer);
        from = null;
      }
      const made = build(kid, copies);
      lost ||= made.lost;
      copy.append(made.copy);
    }
  });
  const { scrollLeft: x, scrollTop: y } = seen.el;
  if (x !== 0 || y !== 0) shiftBy(copy, x, y, new Map(seen.kids.flatMap((kid) => ('el' in kid && copies.has(kid.el) ? [[copies.get(kid.el)!, kid.el]] : []))));
  if (lost && !seen.inline) { hold(copy, { h: seen.size.h }); return { copy, lost: false }; }
  return { copy, lost };
}

/* Nothing moves. */

const cssName = (key: string) => (key === 'cssFloat' ? 'float' : key === 'cssOffset' ? 'offset' : key.startsWith('--') ? key : key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`));
const NOT_A_PROPERTY = new Set(['offset', 'computedOffset', 'easing', 'composite']);

interface Moving { readonly values: Map<Element, Map<string, string>>; readonly paused: Map<Element, Map<'before' | 'after', { name: string; delay: number; order: number }[]>> }

/** The running values of what moves in the row, read now. */
function movingIn(row: HTMLElement): Moving {
  const moving: Moving = { values: new Map(), paused: new Map() };
  for (const animation of row.getAnimations?.({ subtree: true }) ?? []) {
    const effect = animation.effect as KeyframeEffect | null;
    const target = effect?.target;
    if (!effect || !target || !row.contains(target)) continue;
    const pseudo = effect.pseudoElement;
    if (!pseudo) {
      const read = styleOf(target);
      const values = moving.values.get(target) ?? new Map<string, string>();
      for (const frame of effect.getKeyframes()) for (const key of Object.keys(frame)) if (!NOT_A_PROPERTY.has(key)) values.set(cssName(key), read(cssName(key)));
      moving.values.set(target, values);
    } else if (pseudo === '::before' || pseudo === '::after') {
      const name = (animation as CSSAnimation).animationName;
      if (!name) continue;
      const side = pseudo === '::before' ? 'before' : 'after';
      const names = styleOf(target, pseudo)('animation-name').split(',').map((n) => n.trim());
      const sides = moving.paused.get(target) ?? new Map();
      /* Paused, a delay of d shows the frame at -d past its start, by the same iterations, direction and fill; so a delay of its own less the time it has run shows the frame it is at now. */
      sides.set(side, [...(sides.get(side) ?? []), { name, order: names.indexOf(name), delay: Number(effect.getTiming().delay ?? 0) - Number(animation.currentTime ?? 0) }]);
      moving.paused.set(target, sides);
    }
  }
  return moving;
}

function stillIt(moving: Moving, copies: Map<Element, HTMLElement>): void {
  for (const [el, values] of moving.values) {
    const copy = copies.get(el);
    if (!copy) continue;
    for (const [name, value] of values) copy.style.setProperty(name, value, 'important');
    copy.style.setProperty('animation', 'none', 'important');
  }
  for (const [el, sides] of moving.paused) {
    const copy = copies.get(el);
    if (!copy) continue;
    for (const [side, list] of sides) {
      copy.setAttribute(`data-dw-still-${side}`, '');
      copy.style.setProperty(`--dw-still-${side}`, [...list].sort((a, b) => a.order - b.order).map((a) => `${a.delay}ms`).join(', '));
    }
  }
}

/* Canvases, pictures and videos. */

/** Whether anything is painted on a canvas, or null where it cannot be read (a picture from elsewhere taints it). */
function shows(g: CanvasRenderingContext2D, { w, h }: { w: number; h: number }): boolean | null {
  try {
    const { data } = g.getImageData(0, 0, w, h);
    for (let i = 3; i < data.length; i += 4) if (data[i]) return true;
    return false;
  } catch { return null; }
}

interface Box { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
const meet = (a: Box, b: Box): Box | null => {
  const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y);
  const w = Math.min(a.x + a.w, b.x + b.w) - x, h = Math.min(a.y + a.h, b.y + b.h) - y;
  return w > 0 && h > 0 ? { x, y, w, h } : null;
};

interface Source { readonly image: CanvasImageSource; readonly w: number; readonly h: number }

/** What can be drawn of a canvas, a picture or a video now: the source and its own size, or null. */
function sourceOf(el: Element): Source | null {
  const of = (image: CanvasImageSource, w: number, h: number) => (w > 0 && h > 0 ? { image, w, h } : null);
  if (el instanceof HTMLCanvasElement) return of(el, el.width, el.height);
  if (el instanceof HTMLImageElement) return el.complete ? of(el, el.naturalWidth, el.naturalHeight) : null;
  const video = el as HTMLVideoElement;
  const frame = video.readyState >= 2 ? of(video, video.videoWidth, video.videoHeight) : null;
  /* A video shows its poster until it has a frame and has been played. */
  if (!video.getAttribute('poster') || (frame && !(video.paused && video.currentTime === 0))) return frame;
  const poster = new Image();
  poster.src = video.poster;
  return poster.complete ? of(poster, poster.naturalWidth, poster.naturalHeight) : frame;
}

/** Where the source is drawn in a content box of `w` by `h`, by the element's `object-fit` and `object-position`. */
function placed(el: Element, source: Source, w: number, h: number): Box {
  const read = styleOf(el);
  const fit = read('object-fit') || (el instanceof HTMLVideoElement ? 'contain' : 'fill');
  let size = { w, h };
  if (fit !== 'fill') {
    const contain = Math.min(w / source.w, h / source.h);
    const scale = fit === 'contain' ? contain : fit === 'cover' ? Math.max(w / source.w, h / source.h) : fit === 'none' ? 1 : Math.min(1, contain);
    size = { w: source.w * scale, h: source.h * scale };
  }
  const [across = '50%', down = '50%'] = (read('object-position') || '50% 50%').split(' ');
  const at = (value: string, room: number) => (value.endsWith('%') ? (px(value) / 100) * room : px(value));
  return { x: at(across, w - size.w) + 0, y: at(down, h - size.h) + 0, ...size };
}

/** Whether a computed transform does more than move. */
function turns(read: (name: string) => string): boolean {
  if (['rotate', 'scale'].some((name) => read(name) !== '' && read(name) !== 'none')) return true;
  const transform = read('transform');
  return !(transform === '' || transform === 'none' || /^matrix\(1, 0, 0, 1,/.test(transform) || /^matrix3d\(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0,/.test(transform));
}

/** A canvas, a picture or a video as read: its boxes in the row's px, and what is drawn of it. */
interface Picture {
  readonly source: Source | null;
  /** The content box, and, under a turn, the box it is drawn in. */
  readonly content: Box;
  readonly drawn: Box;
  readonly fit: Box;
  readonly turned: boolean;
  /** It is a canvas in the row: an effect's drawing and nothing else, where a post's picture may have a ground or a border of its own. */
  readonly bare: boolean;
  readonly bent: boolean;
  readonly radius: string;
  readonly padding: { readonly top: number; readonly right: number; readonly bottom: number; readonly left: number };
  readonly outer: { readonly w: number; readonly h: number };
}

function pictureOf(el: Element, row: Element, origin: DOMRect): Picture {
  let turned = false, bent = false;
  for (let up: Element | null = el; up && up !== row; up = up.parentElement) {
    const read = styleOf(up);
    turned ||= turns(read);
    bent ||= read('filter').includes('url(');
  }
  const read = styleOf(el);
  const rect = el.getBoundingClientRect();
  const outer = laidOut(el, rect);
  const side = (name: string) => px(read(name));
  const padding = { top: side('padding-top'), right: side('padding-right'), bottom: side('padding-bottom'), left: side('padding-left') };
  const border = { top: side('border-top-width'), right: side('border-right-width'), bottom: side('border-bottom-width'), left: side('border-left-width') };
  const content = {
    x: rect.left - origin.left + border.left + padding.left, y: rect.top - origin.top + border.top + padding.top,
    w: Math.max(0, outer.w - border.left - border.right - padding.left - padding.right), h: Math.max(0, outer.h - border.top - border.bottom - padding.top - padding.bottom),
  };
  const source = sourceOf(el);
  const radius = read('border-radius');
  const clip = read('clip-path');
  return {
    source, content, drawn: { x: rect.left - origin.left, y: rect.top - origin.top, w: rect.width, h: rect.height },
    fit: source ? placed(el, source, content.w, content.h) : content, turned, bent, bare: el instanceof HTMLCanvasElement,
    radius: /[1-9]/.test(radius) && (clip === '' || clip === 'none') ? radius : '', padding, outer,
  };
}

/** A box widened to the lines between the pixels of a bitmap `density` to the px that starts at `whole`'s corner, and held in it: drawn from there to there, nothing is resampled. */
function snapped(box: Box, whole: Box, density: number): Box {
  /* A line a hair's breadth off, by the arithmetic of fractions, is on it. */
  const line = (at: number, round: (n: number) => number, off: number) => round(at * density + off) / density;
  const x = line(box.x - whole.x, Math.floor, 1e-6), y = line(box.y - whole.y, Math.floor, 1e-6);
  return { x: whole.x + x, y: whole.y + y, w: Math.min(whole.w, line(box.x + box.w - whole.x, Math.ceil, -1e-6)) - x, h: Math.min(whole.h, line(box.y + box.h - whole.y, Math.ceil, -1e-6)) - y };
}

/** The part of a picture's content that piece `n` holds (its own px in the row), or null where it holds none. */
function partOf(picture: Picture, above: Box | null, how: How, n: number): Box | null {
  const cell = { w: how.wide / how.cols, h: how.tall / how.rows };
  const slack = picture.bent ? BENT : 0;
  const box = {
    x: (n % how.cols) * cell.w - how.pad - slack, y: Math.floor(n / how.cols) * cell.h - how.pad - slack,
    w: cell.w + 2 * (how.pad + slack), h: cell.h + 2 * (how.pad + slack),
  };
  if (picture.turned) return meet(picture.drawn, box) && above;
  return above && meet(above, box);
}

/**
 * Sizes every canvas of every piece, and the snapshot each is drawn from, at one scale that keeps all the pieces' canvases within `MOST_PX`, and draws the snapshots. Answers with what gives a piece's copy its canvases.
 */
function canvasesFor(pictures: readonly Picture[], how: How): (piece: Element, n: number) => void {
  const count = how.cols * how.rows;
  const dpr = globalThis.devicePixelRatio || 1;
  const kept = pictures.map((picture) => {
    const { content, turned, source, fit } = picture;
    const kept = turned ? (content.w > 0 && content.h > 0 ? content : null) : meet(content, { x: content.x, y: content.y, w: content.w, h: how.tall - content.y });
    const density = source && fit.w > 0 && fit.h > 0 ? Math.min(dpr, Math.max(source.w / fit.w, source.h / fit.h)) : 1;
    const above = kept && snapped(kept, content, density);
    const parts = Array.from({ length: count }, (_, n) => { const part = partOf(picture, above, how, n); return part && snapped(part, above!, density); });
    return { picture, above, density, parts };
  });
  const sized = (box: Box | null, density: number, k: number) => (box ? { w: Math.max(1, Math.floor(Math.ceil(box.w * density - 1e-6) * k)), h: Math.max(1, Math.floor(Math.ceil(box.h * density - 1e-6) * k)) } : { w: 1, h: 1 });
  const total = (k: number) => kept.reduce((sum, { parts, density }) => parts.reduce((all, part) => { const s = sized(part, density, k); return all + s.w * s.h; }, sum), 0);
  let k = 1;
  if (total(k) > MOST_PX) {
    k = Math.sqrt(MOST_PX / total(k));
    /* The 1 by 1s cannot shrink, so the rest shrinks for them. */
    while (total(k) > MOST_PX && k > 1e-6) k *= 0.99;
  }
  const drawInto = (canvas: HTMLCanvasElement, draw: (g: CanvasRenderingContext2D) => void): boolean => {
    try {
      const g = canvas.getContext('2d', { willReadFrequently: true });
      if (!g) return false;
      draw(g);
      return true;
    } catch { return false; /* What cannot be read is drawn as nothing. */ }
  };
  const snapshots = kept.map(({ picture: { source, content, fit }, above, density }) => {
    if (!source || !above) return null;
    const snapshot = blank();
    const size = sized(above, density, k);
    snapshot.width = size.w;
    snapshot.height = size.h;
    const sx = size.w / above.w, sy = size.h / above.h;
    return drawInto(snapshot, (g) => g.drawImage(source.image, (fit.x - (above.x - content.x)) * sx, (fit.y - (above.y - content.y)) * sy, fit.w * sx, fit.h * sy)) ? snapshot : null;
  });
  return (piece, n) => {
    for (const canvas of piece.querySelectorAll<HTMLCanvasElement>('canvas[data-dw-still-px]')) {
      const i = Number(canvas.getAttribute('data-dw-still-px'));
      const { picture: { content, padding, outer, radius, bare }, above, density, parts } = kept[i]!;
      const part = parts[n]!;
      const size = sized(part, density, k);
      canvas.width = size.w;
      canvas.height = size.h;
      /* The outer box is the original's, and its content box is the part: masks, transforms, blend, stacking and flow are untouched. */
      set(canvas, {
        width: `${outer.w}px`, height: `${outer.h}px`, 'box-sizing': 'border-box', 'min-width': '0px', 'min-height': '0px', 'max-width': 'none', 'max-height': 'none', 'aspect-ratio': 'auto', 'object-fit': 'fill',
        'padding-top': `${padding.top + (part ? part.y - content.y : content.h)}px`,
        'padding-right': `${padding.right + (part ? content.x + content.w - part.x - part.w : 0)}px`,
        'padding-bottom': `${padding.bottom + (part ? content.y + content.h - part.y - part.h : 0)}px`,
        'padding-left': `${padding.left + (part ? part.x - content.x : content.w)}px`,
      }, 'important');
      if (radius) canvas.style.setProperty('clip-path', `inset(0 round ${radius})`);
      const snapshot = snapshots[i];
      let clear = !part;
      if (snapshot && part) {
        const sx = snapshot.width / above!.w, sy = snapshot.height / above!.h;
        drawInto(canvas, (g) => {
          g.drawImage(snapshot, (part.x - above!.x) * sx, (part.y - above!.y) * sy, part.w * sx, part.h * sy, 0, 0, size.w, size.h);
          clear = shows(g, size) === false;
        });
      }
      /* A canvas with nothing to show is not painted, though it keeps its box: a row under ink or glitter has several, each the row's size, and 48 pieces of them more than halved a drag's frame rate. */
      if (clear && bare) canvas.style.setProperty('visibility', 'hidden', 'important');
    }
  };
}

export function stillOf(row: HTMLElement, how: How): Still {
  const { master, draw } = unturned(row, () => {
    const origin = row.getBoundingClientRect();
    const read = scan(row, origin.top, how.tall).seen as Extract<Seen, { el: Element }>;
    const moving = movingIn(row);
    const copies = new Map<Element, HTMLElement>();
    const copy = build(read, copies).copy;
    const pictures: Picture[] = [];
    for (const [el, made] of copies) {
      if (!el.matches(PICTURES)) continue;
      made.setAttribute('data-dw-still-px', String(pictures.length));
      pictures.push(pictureOf(el, row, origin));
    }
    stillIt(moving, copies);
    /* The row's own turn is the fold's, never the picture's. */
    copy.style.removeProperty('transform');
    set(copy, { width: '100%', 'box-sizing': 'border-box', 'min-height': `${how.tall}px` });
    const shell = shellOf(row.parentElement, copy, true);
    shell.style.setProperty('display', 'contents', 'important');
    return { master: shell, draw: canvasesFor(pictures, how) };
  });
  return {
    piece(n) {
      if (!Number.isInteger(n) || n < 0 || n >= how.cols * how.rows) throw new RangeError(`no piece ${n}`);
      const cell = { w: how.wide / how.cols, h: how.tall / how.rows };
      const root = document.createElement('div');
      root.setAttribute('inert', '');
      root.setAttribute('aria-hidden', 'true');
      root.setAttribute('data-dw-still', '');
      set(root, { width: `${cell.w + 2 * how.pad}px`, height: `${cell.h + 2 * how.pad}px`, position: 'relative', overflow: 'hidden' });
      const holder = document.createElement('div');
      set(holder, { position: 'absolute', left: `${how.pad - (n % how.cols) * cell.w}px`, top: `${how.pad - Math.floor(n / how.cols) * cell.h}px`, width: `${how.wide}px` });
      holder.append(master.cloneNode(true));
      root.append(holder);
      draw(root, n);
      return root;
    },
  };
}
