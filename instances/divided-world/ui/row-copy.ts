/**
 * What a copy of a post's row takes and what it leaves, for the pictures made of one: Tune It Out's station (tune-it-out/row-picture.ts), Cut to Pieces' pieces (cut-to-pieces/still.ts) and Deplatformer's picture of the post
 * (deplatformer/picture.ts). Node reads this file too (the picture's acceptance test), so it imports no sheet and does nothing as it loads.
 */
import { LOADING_MARK, SETTLING_MARK } from '../../../engine/ui/cards/settling.ts';

/**
 * What a copy never carries: an id is the row's alone, and the engine's marks say what the live row is doing (one copied would never be taken off). `data-dw-tune-set` gives the row the set's room and `data-dw-cut` holds it to
 * the puzzle's, and a picture is given its height by what draws it.
 */
export const NEVER: ReadonlySet<string> = new Set(['id', SETTLING_MARK, LOADING_MARK, 'data-dw-tune-set', 'data-dw-cut']);

/** What the row holds beside the post and draws over it for itself: the cover's own host, a cue's bubble (cards/Cue.tsx) and a play's landing (cards/Landing.tsx). None is the post, so none is in its picture. */
export const OVER_THE_SET = '.kb-row-cover, [data-kb-cue-slot], .kb-landing-flood, .kb-landing-layer';

/** What a shell takes of the element the row stands in: its class and its data. The post's number finds a post in the page (engine/ui/glass/back.ts), so it is taken only where `seq` asks. */
export const ofPlace = (name: string, seq = false): boolean => name === 'class' || (name.startsWith('data-') && (seq || name !== 'data-kb-seq') && !NEVER.has(name));

/**
 * `copy` inside an element with the class and the data of the element the row stands in: a place lays its row out by that (a thread's post is stacked by its article's layout, and on a phone). The stylesheet or the caller
 * gives the shell no box of its own, and nothing else of the place is in it.
 */
export function shellOf(place: Element | null, copy: Element, seq = false): HTMLElement {
  const shell = document.createElement('div');
  for (const { name, value } of place?.attributes ?? []) if (ofPlace(name, seq)) shell.setAttribute(name, value);
  shell.setAttribute('data-dw-shell', '');
  shell.append(copy);
  return shell;
}

export const px = (value: string): number => parseFloat(value) || 0;
export const styleOf = (el: Element, pseudo?: string) => { const s = getComputedStyle(el, pseudo); return (name: string): string => s.getPropertyValue(name) ?? ''; };
export const set = (el: HTMLElement, styles: Record<string, string>, priority = '') => { for (const [name, value] of Object.entries(styles)) el.style.setProperty(name, value, priority); };
/** The size the layout gave an element, which a turn or a scale of its drawn box does not change. A layout size is a whole number, so where the two are the same but for that, the box's fraction is kept. */
export const laidOut = (el: Element, rect: DOMRect) => {
  const of = (layout: number, drawn: number) => (layout && Math.abs(layout - drawn) >= 1 ? layout : drawn);
  return { w: of((el as HTMLElement).offsetWidth, rect.width), h: of((el as HTMLElement).offsetHeight, rect.height) };
};

/** What a canvas that stands for a picture or a video never takes from it. */
export const OF_THE_MEDIUM = new Set(['src', 'srcset', 'sizes', 'width', 'height', 'alt', 'loading', 'decoding', 'referrerpolicy', 'controls', 'preload', 'poster', 'autoplay', 'loop', 'muted', 'playsinline', 'crossorigin', 'usemap', 'name', 'tabindex', 'style']);
/** The properties that place and dress an element, written on what stands for one whose tag selectors no longer match it. */
export const PLACING = [
  'display', 'position', 'top', 'right', 'bottom', 'left', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left', 'float', 'clear', 'vertical-align', 'transform', 'transform-origin', 'translate', 'rotate', 'scale', 'opacity', 'filter',
  'mix-blend-mode', 'mask', 'clip-path', 'z-index', 'box-shadow', 'background', 'image-rendering', 'align-self', 'justify-self', 'order', 'flex', 'grid-area', 'visibility', 'border-radius',
  ...['top', 'right', 'bottom', 'left'].flatMap((side) => ['width', 'style', 'color'].map((of) => `border-${side}-${of}`)),
];

/**
 * Writes on `made`, which stands for `el` in a copy, what `el` has that is not its tag's: its attributes (none of a medium's own, and an object's `data` only for a picture), its inline style, and the properties that place and
 * dress it, which the tag's selectors no longer give. A style is written through the CSSOM: the site's policy refuses one written as an attribute (web/headers.ts).
 */
export function dressAs(el: Element, made: HTMLElement, picture: boolean): void {
  for (const { name, value } of el.attributes) {
    if (OF_THE_MEDIUM.has(name) || (name === 'data' && !picture)) continue;
    /* The parser takes names that `setAttribute` refuses (`@click`), and such an attribute says nothing of how the element is drawn. */
    try { made.setAttribute(name, value); } catch { /* without it */ }
  }
  made.style.cssText = (el as HTMLElement).style.cssText;
  const read = styleOf(el);
  for (const name of PLACING) { const value = read(name); if (value) made.style.setProperty(name, value); }
}

/** Moves all that is in a copy by as much as its original is scrolled: a clone starts at its own beginning, and one not on the page yet cannot be scrolled. `of`: what each child is the copy of. */
export function shiftBy(copy: HTMLElement, x: number, y: number, of: ReadonlyMap<Node, Element>): void {
  for (const node of [...copy.childNodes]) {
    let kid = node as HTMLElement;
    if (!(node instanceof Element)) { kid = document.createElement('span'); node.replaceWith(kid); kid.append(node); }
    const read = of.has(node) ? styleOf(of.get(node)!) : () => '';
    if (!/^(relative|absolute)$/.test(read('position'))) kid.style.setProperty('position', 'relative');
    set(kid, { left: `${px(read('left')) - x}px`, top: `${px(read('top')) - y}px` });
  }
}

/* Nothing moves. */

const cssName = (key: string) => (key === 'cssFloat' ? 'float' : key === 'cssOffset' ? 'offset' : key.startsWith('--') ? key : key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`));
const NOT_A_PROPERTY = new Set(['offset', 'computedOffset', 'easing', 'composite']);

export interface Moving { readonly values: Map<Element, Map<string, string>>; readonly paused: Map<Element, Map<'before' | 'after', { name: string; delay: number; order: number }[]>> }

/** The running values of what moves in the row, read now. */
export function movingIn(row: HTMLElement): Moving {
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

export function stillIt(moving: Moving, copies: Map<Element, HTMLElement>): void {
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

/**
 * What holds a still copy's pseudo-elements, under `scope`: `stillIt` marks what runs, and the rest stops. Cut to Pieces' sheet is cut-to-pieces/still.css, which is the same rules for `[data-dw-still]`
 * (row-copy.test.tsx holds the two to each other); the post's picture is an SVG that loads no sheet, so it writes these into itself.
 */
export const stillRules = (scope: string): string => `${scope} *, ${scope} *::before, ${scope} *::after { transition: none !important; }
${scope} *, ${scope} *:not([data-dw-still-before])::before, ${scope} *:not([data-dw-still-after])::after { animation: none !important; }
${scope} [data-dw-still-before]::before { animation-play-state: paused !important; animation-delay: var(--dw-still-before) !important; }
${scope} [data-dw-still-after]::after { animation-play-state: paused !important; animation-delay: var(--dw-still-after) !important; }`;

export interface Source { readonly image: CanvasImageSource; readonly w: number; readonly h: number }

/** What can be drawn of a canvas, a picture or a video now: the source and its own size, or null. */
export function sourceOf(el: Element): Source | null {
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
