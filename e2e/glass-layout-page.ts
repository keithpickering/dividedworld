/**
 * The layout check's gatherer: what e2e/glass-layout.spec.ts reads in the page, for the judgment
 * in e2e/glass-layout.ts (which says, in its header, what counts as a text block, a control, a
 * scroll on purpose and a hidden element). The spec bundles this file for the browser (esbuild,
 * an IIFE named `kbGlassLayout`) and calls `gather` through one `page.evaluate`; nothing here runs
 * in Node. A calm region is an element marked `data-kb-calm-region` (engine/ui/glass/Calm.tsx).
 */
import type {
  BlockFact, ControlFact, ControlInRow, LayoutFacts, Located, PanelFact, RowFact, UprightFact,
} from './glass-layout.ts';
import type { Box } from './glass-text.ts';
import { lineCount, type Span } from './glass-layout.ts';
import { inkBand, metricsOf } from './glass-text-page.ts';

const toBox = (r: DOMRect): Box => ({ x: r.left, y: r.top, width: r.width, height: r.height });
const zoomOf = (el: Element) => (el as Element & { currentCSSZoom?: number }).currentCSSZoom ?? 1;

const paths = new WeakMap<Element, string>();
function pathOf(el: Element): string {
  const known = paths.get(el);
  if (known !== undefined) return known;
  const parent = el.parentElement;
  const index = parent ? [...parent.children].indexOf(el) + 1 : 1;
  const classes = [...el.classList].slice(0, 2).map((c) => `.${c}`).join('');
  const seg = `${el.tagName.toLowerCase()}${classes}:nth-child(${index})`;
  const path = parent && parent !== document.documentElement ? `${pathOf(parent)} > ${seg}` : seg;
  paths.set(el, path);
  return path;
}

/** A visually hidden clip: absolute, and up to 2px, `clip`, or `clip-path: inset(50%)` (the glass's `.kb-visually-hidden`, which also sets `overflow: hidden`). */
function isVisuallyHiddenClip(s: CSSStyleDeclaration, r: DOMRect): boolean {
  if (r.width <= 2 && r.height <= 2) return true;
  if (s.position === 'absolute' && /^inset\(50%\)/.test(s.clipPath)) return true;
  return s.position === 'absolute' && s.clip !== 'auto' && s.clip !== '';
}

/**
 * Drawn at all: it has a box, is not `visibility: hidden`, is not in a `[hidden]` or `[inert]` subtree, and is not a visually hidden clip or inside one.
 * What stands inside a visually hidden clip is for the reader and never drawn, whatever its own box measures (a readout of a card's lines is a row of
 * `nowrap` spans in a 1px clip, and the row is as wide as its words): the clip hides it, so no edge of it can overflow anything the player sees.
 */
function visible(el: Element): boolean {
  if (el.closest('[hidden], [inert]')) return false;
  if (!el.checkVisibility({ checkVisibilityCSS: true, visibilityProperty: true })) return false;
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return false;
  const s = getComputedStyle(el);
  if (isVisuallyHiddenClip(s, r)) return false;
  for (let a = el.parentElement; a; a = a.parentElement) {
    if (a.tagName === 'BODY') break;
    const as = getComputedStyle(a);
    if (as.position === 'absolute' && as.overflow !== 'visible' && isVisuallyHiddenClip(as, a.getBoundingClientRect())) return false;
  }
  return true;
}

/**
 * The part of a box a clipping or scrolling ancestor leaves in view, or null when none: a control scrolled out of its row
 * (the class cards past the visible ones) is not drawn there, so no panel's cut can hide it, and one half in view (a Lens's
 * tab at the end of its list) is judged by the half that is.
 */
function inView(el: Element): { readonly rect: DOMRect; readonly clipped: boolean } | null {
  let r = el.getBoundingClientRect();
  let clipped = false;
  for (let a = el.parentElement; a && a !== document.body && a !== document.documentElement; a = a.parentElement) {
    const s = getComputedStyle(a);
    if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
    const b = a.getBoundingClientRect();
    const left = Math.max(r.left, b.left);
    const right = Math.min(r.right, b.right);
    const top = Math.max(r.top, b.top);
    const bottom = Math.min(r.bottom, b.bottom);
    if (right <= left || bottom <= top) return null;
    if (left !== r.left || right !== r.right || top !== r.top || bottom !== r.bottom) { r = new DOMRect(left, top, right - left, bottom - top); clipped = true; }
  }
  return { rect: r, clipped };
}

/** Whether a stylesheet rule or the inline style of `el` itself declares `overflow-x: auto|scroll`: a scroll on purpose, as a computed value cannot say (a page that scrolls because a child pushed it wide computes the same). */
function declaresScroll(el: Element): boolean {
  if (el.hasAttribute('data-kb-scroll')) return true;
  const on = (v: string) => v === 'auto' || v === 'scroll';
  if (on((el as HTMLElement).style?.overflowX ?? '')) return true;
  const walk = (rules: CSSRuleList): boolean => {
    for (const rule of rules) {
      if (rule instanceof CSSStyleRule) {
        if (on(rule.style.overflowX) && el.matches(rule.selectorText)) return true;
      } else if ('cssRules' in rule && walk((rule as CSSGroupingRule).cssRules)) return true;
    }
    return false;
  };
  for (const sheet of document.styleSheets) {
    try { if (walk(sheet.cssRules)) return true; } catch { /* a sheet from another origin cannot be read */ }
  }
  return false;
}

const scrollerCache = new WeakMap<Element, boolean>();
/** An element that scrolls on purpose and has more than it shows. */
function scrollsOnPurpose(el: Element): boolean {
  let known = scrollerCache.get(el);
  if (known === undefined) {
    known = el.scrollWidth > el.clientWidth + 1 && ['auto', 'scroll'].includes(getComputedStyle(el).overflowX) && declaresScroll(el);
    scrollerCache.set(el, known);
  }
  return known;
}

interface Container { readonly scroller: Element | null }
const containers = new WeakMap<Element, Container>();
/** The element that scrolls on purpose that `el` lies inside, if any. A clipping ancestor excuses nothing: what it hides, the player loses. */
function containerOf(el: Element): Container {
  const known = containers.get(el);
  if (known) return known;
  const parent = el.parentElement;
  let c: Container = { scroller: null };
  if (parent && parent !== document.body && parent !== document.documentElement) {
    const above = containerOf(parent);
    c = { scroller: above.scroller ?? (scrollsOnPurpose(parent) ? parent : null) };
  }
  containers.set(el, c);
  return c;
}

/* ---- blocks ---- */

const CONTROL = 'button, a[href], input, select, textarea, [role="button"], [role="tab"], [role="radio"]';
const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;

let measuring: CanvasRenderingContext2D | null = null;
function widthOf(text: string, s: CSSStyleDeclaration, zoom: number): number {
  measuring ??= document.createElement('canvas').getContext('2d')!;
  const size = parseFloat(s.fontSize) * zoom;
  measuring.font = `${s.fontStyle} ${s.fontWeight} ${size}px ${s.fontFamily}`;
  (measuring as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = s.letterSpacing === 'normal' ? '0px' : `${parseFloat(s.letterSpacing) * zoom}px`;
  const shown = s.textTransform === 'uppercase' ? text.toUpperCase() : s.textTransform === 'lowercase' ? text.toLowerCase() : text;
  return measuring.measureText(shown).width;
}

/**
 * The part of `r` (an element's box) that nothing else is drawn over: the page's own layers (the HUD over the board, a dialog
 * over its page) cover the rest. Read by sampling a grid of points in the part of the box inside the window, and taking
 * the bounds of those where the element, something inside it or something holding it is on top. Null when none is; the
 * whole box when none of it is in the window (the page scrolls to it).
 */
function seenOf(el: Element, r: Box): Box | null {
  const x0 = Math.max(0, r.x);
  const y0 = Math.max(0, r.y);
  const x1 = Math.min(innerWidth - 1, r.x + r.width);
  const y1 = Math.min(innerHeight - 1, r.y + r.height);
  if (x1 <= x0 || y1 <= y0) return r;
  const N = 8;
  let box: Box | null = null;
  for (let i = 0; i <= N; i++) {
    for (let j = 0; j <= N; j++) {
      const x = x0 + ((x1 - x0) * i) / N;
      const y = y0 + ((y1 - y0) * j) / N;
      const hit = document.elementFromPoint(x, y);
      if (hit === null || el.contains(hit) || hit.contains(el)) {
        const sx = (x1 - x0) / N;
        const sy = (y1 - y0) / N;
        /* A cell about the point, kept inside the element's box. */
        const cx0 = Math.max(r.x, x - sx / 2);
        const cy0 = Math.max(r.y, y - sy / 2);
        const b: Box = { x: cx0, y: cy0, width: Math.min(r.x + r.width, x + sx / 2) - cx0, height: Math.min(r.y + r.height, y + sy / 2) - cy0 };
        box = box === null ? b : { x: Math.min(box.x, b.x), y: Math.min(box.y, b.y), width: Math.max(box.x + box.width, b.x + b.width) - Math.min(box.x, b.x), height: Math.max(box.y + box.height, b.y + b.height) - Math.min(box.y, b.y) };
      }
    }
  }
  return box;
}

/** An element's content-box width in the page's px. */
function contentWidth(el: Element): number {
  const s = getComputedStyle(el);
  const n = (v: string) => parseFloat(v) || 0;
  const z = zoomOf(el);
  return Math.max(0, el.getBoundingClientRect().width - (n(s.borderLeftWidth) + n(s.paddingLeft) + n(s.borderRightWidth) + n(s.paddingRight)) * z);
}

function blockOf(el: Element): BlockFact | null {
  const own = [...el.childNodes].filter((n): n is Text => n.nodeType === Node.TEXT_NODE && /\S/.test((n as Text).data));
  if (own.length === 0) return null;
  /* The board's title bar's words (engine/ui/frame/TitleBar.tsx) are decorative text, `aria-hidden`, held to no ratio and no width (CLAUDE.md, "An accessible path costs what
     the obstacle costs"): they repeat the page's title, which the tab and a screen reader give, and the bar clips a long one with an ellipsis on purpose, as a window's caption does. */
  if (el.matches('.kb-titlebar-title')) return null;
  const s = getComputedStyle(el);
  if (s.display === 'inline' || s.display === 'contents') return null;
  if (!visible(el)) return null;
  const text = own.map((n) => n.data).join(' ').trim();
  /* Decorative art is exempt only when it truly is art: aria-hidden and holding no letter or digit. */
  if (el.closest('[aria-hidden="true"]') && !LETTER_OR_DIGIT.test(text)) return null;
  const z = zoomOf(el);
  const r = el.getBoundingClientRect();
  const n = (v: string) => parseFloat(v) || 0;
  const content: Box = {
    x: r.left + (n(s.borderLeftWidth) + n(s.paddingLeft)) * z,
    y: r.top + (n(s.borderTopWidth) + n(s.paddingTop)) * z,
    width: Math.max(0, r.width - (n(s.borderLeftWidth) + n(s.paddingLeft) + n(s.borderRightWidth) + n(s.paddingRight)) * z),
    height: Math.max(0, r.height - (n(s.borderTopWidth) + n(s.paddingTop) + n(s.borderBottomWidth) + n(s.paddingBottom)) * z),
  };
  const fontSize = parseFloat(s.fontSize) * z;
  const range = document.createRange();
  const spans: Span[] = [];
  let widest = 0;
  for (const t of own) {
    range.selectNodeContents(t);
    for (const q of range.getClientRects()) {
      if (q.width === 0) continue;
      widest = Math.max(widest, q.width);
      spans.push({ top: q.top, bottom: q.bottom });
    }
  }
  /* One word cannot wrap: a word wider than its block is the longest-word refusal's, not the squeeze's. */
  const wraps = lineCount(spans) > 1;
  /* A word the element may break anywhere is not wider than the element. */
  const breaks = s.overflowWrap === 'anywhere' || s.overflowWrap === 'break-word' || s.wordBreak === 'break-all' || s.wordBreak === 'break-word';
  const words = text.split(/[\s­‐-―/-]+/).filter(Boolean).sort((a, b) => b.length - a.length).slice(0, 3);
  const longestWord = breaks ? 0 : Math.max(0, ...words.map((w) => widthOf(w, s, z)));
  /* The room the column had to give: the parent's content width (a parent that is a flex or grid item has already been sized by its own track). */
  const column = el.parentElement ? contentWidth(el.parentElement) : content.width;
  /* Card-face art: text marked aria-hidden or data-kb-art inside a postcard (an aria-hidden ancestor above the card does not count). */
  const art = el.closest('.kb-postcard [data-kb-art], .kb-postcard [aria-hidden="true"]') !== null;
  return { path: pathOf(el), rect: content, fontSize, longestWord, wraps, textWidth: widest, column, ...(art ? { art } : {}), seen: seenOf(el, content) };
}

/* ---- controls, rows and panels ---- */

const isControl = (el: Element) => el.matches(CONTROL);

/** A small arithmetic evaluator for a resolved clip-path length: numbers, `+ - * /`, parentheses. */
function arithmetic(src: string): number {
  let i = 0;
  const ws = () => { while (src[i] === ' ') i++; };
  const num = (): number => {
    ws();
    if (src[i] === '(') { i++; const v = sum(); ws(); i++; return v; }
    const m = /^-?[\d.]+(?:e-?\d+)?/.exec(src.slice(i));
    if (!m) throw new Error(`cannot read ${src}`);
    i += m[0].length;
    return parseFloat(m[0]);
  };
  const prod = (): number => {
    let v = num();
    for (ws(); src[i] === '*' || src[i] === '/'; ws()) { const op = src[i++]; const w = num(); v = op === '*' ? v * w : v / w; }
    return v;
  };
  const sum = (): number => {
    let v = prod();
    for (ws(); src[i] === '+' || src[i] === '-'; ws()) { const op = src[i++]; const w = prod(); v = op === '+' ? v + w : v - w; }
    return v;
  };
  return sum();
}

/** One clip-path coordinate (`calc(100% - 24px)`, `0px`, `50%`) in px against `base`, lengths times `zoom`. */
function lengthOf(token: string, base: number, zoom: number): number {
  const src = token.trim().replace(/calc\(/g, '(').replace(/(-?[\d.]+)%/g, (_m, v: string) => `(${v}/100*${base})`).replace(/(-?[\d.]+)px/g, (_m, v: string) => `(${v}*${zoom})`);
  return arithmetic(src);
}

/** The element's own transform about the center of its drawn box, applied to points given relative to that center. */
function linearOf(el: Element): DOMMatrix | null {
  const t = getComputedStyle(el).transform;
  return t && t !== 'none' ? new DOMMatrix(t) : null;
}

function panelOf(control: Element): PanelFact | null {
  for (let a = control.parentElement; a && a !== document.body; a = a.parentElement) {
    const cp = getComputedStyle(a).clipPath;
    if (!cp || cp === 'none') continue;
    const m = /^polygon\((?:[a-z-]+,\s*)?(.*)\)$/.exec(cp);
    if (!m) return null;
    const r = a.getBoundingClientRect();
    const z = zoomOf(a);
    const mx = linearOf(a);
    const w = mx ? (a as HTMLElement).offsetWidth * z : r.width;
    const h = mx ? (a as HTMLElement).offsetHeight * z : r.height;
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    try {
      const polygon = m[1]!.split(/,(?![^(]*\))/).map((pair): [number, number] => {
        const parts = pair.trim().split(/\s+(?![^(]*\))/);
        const lx = lengthOf(parts[0]!, w / z, z) - w / 2;
        const ly = lengthOf(parts[1]!, h / z, z) - h / 2;
        const p = mx ? new DOMPoint(lx, ly).matrixTransform(new DOMMatrix([mx.a, mx.b, mx.c, mx.d, 0, 0])) : { x: lx, y: ly };
        return [cx + p.x, cy + p.y];
      });
      return { path: pathOf(a), rect: toBox(r), polygon };
    } catch {
      return null;
    }
  }
  return null;
}

function quadOf(el: Element): [number, number][] | undefined {
  const mx = linearOf(el);
  if (!mx) return undefined;
  const r = el.getBoundingClientRect();
  const z = zoomOf(el);
  const hw = ((el as HTMLElement).offsetWidth * z) / 2;
  const hh = ((el as HTMLElement).offsetHeight * z) / 2;
  const lin = new DOMMatrix([mx.a, mx.b, mx.c, mx.d, 0, 0]);
  return [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([x, y]) => {
    const p = new DOMPoint(x, y).matrixTransform(lin);
    return [r.left + r.width / 2 + p.x, r.top + r.height / 2 + p.y];
  });
}

const inRow = (el: Element): ControlInRow => ({
  path: pathOf(el), rect: toBox(el.getBoundingClientRect()), fontSize: parseFloat(getComputedStyle(el).fontSize) * zoomOf(el), glass: el.classList.contains('kb-glass-button'),
  ...(el.matches('.kb-button[data-kb-primary]') ? { primary: true } : {}),
});

function rowsOf(all: readonly Element[]): RowFact[] {
  const rows: RowFact[] = [];
  for (const el of all) {
    if (el.classList.contains('kb-button-row')) {
      const controls = [...el.children].filter((c) => isControl(c) && visible(c)).map(inRow);
      if (controls.length > 1) rows.push({ path: pathOf(el), kind: 'button-row', controls });
      continue;
    }
    const s = getComputedStyle(el);
    if (!/flex$/.test(s.display) || !s.flexDirection.startsWith('row')) continue;
    /* A run of consecutive controls on one line of the flex container. */
    let run: Element[] = [];
    const flush = () => {
      if (run.length > 1) rows.push({ path: pathOf(el), kind: 'flex-line', controls: run.map(inRow) });
      run = [];
    };
    for (const c of el.children) {
      if (!visible(c) || !c.matches('button, a[href], [role="button"], [role="tab"]')) { flush(); continue; }
      const prev = run.at(-1);
      if (prev && Math.abs(prev.getBoundingClientRect().top - c.getBoundingClientRect().top) > prev.getBoundingClientRect().height / 2) flush();
      run.push(c);
    }
    flush();
  }
  return rows;
}

/**
 * The transform the element is drawn at, which is not always its computed one: a transform on a plain inline box does not apply, yet
 * Chrome still computes it. So it is measured: the box is read with its transform and again with it set aside, and a transform that moves
 * nothing is not drawn. A transition on the transform is set aside with it, so the bare box is read at once; and the element's inline style
 * is left as it was found, with no empty `style` attribute added.
 */
function matrixOf(el: Element): DOMMatrix {
  const m = linearOf(el);
  if (!m || m.isIdentity || !(el instanceof HTMLElement || el instanceof SVGElement)) return new DOMMatrix();
  const drawn = el.getBoundingClientRect();
  const hadStyle = el.hasAttribute('style');
  const was = (['transition', 'transform'] as const).map((p) => [p, el.style.getPropertyValue(p), el.style.getPropertyPriority(p)] as const);
  el.style.setProperty('transition', 'none', 'important');
  el.style.setProperty('transform', 'none', 'important');
  const bare = el.getBoundingClientRect();
  for (const [p, v, priority] of was) el.style.setProperty(p, v, priority);
  if (!hadStyle && el.getAttribute('style') === '') el.removeAttribute('style');
  const moved = Math.abs(drawn.left - bare.left) + Math.abs(drawn.right - bare.right) + Math.abs(drawn.top - bare.top) + Math.abs(drawn.bottom - bare.bottom);
  return moved > 0.25 ? m : new DOMMatrix();
}

/** A static, visible, not-transparent element child: laid out in its parent's flow and drawn. */
const laidOut = (el: Element) => visible(el) && getComputedStyle(el).position === 'static' && parseFloat(getComputedStyle(el).opacity) !== 0;

/**
 * An upright inside its skewed face (refusal 6, e2e/glass-layout.ts): null unless it is visible, statically positioned and has a parent
 * element (its face). `lean` is the net horizontal skew it is drawn at: the face's transform times its own, entry `c`. A transform on a
 * plain `display: inline` box does not apply (`matrixOf` measures what is drawn), so a counter-skew that stops applying leans at the face's skew.
 */
function uprightOf(el: Element): UprightFact | null {
  const face = el.parentElement;
  if (!face || getComputedStyle(el).position !== 'static') return null;
  const s = getComputedStyle(face);
  const n = (v: string) => parseFloat(v) || 0;
  const z = zoomOf(face);
  const r = face.getBoundingClientRect();
  const content: Box = {
    x: r.left + (n(s.borderLeftWidth) + n(s.paddingLeft)) * z,
    y: r.top + (n(s.borderTopWidth) + n(s.paddingTop)) * z,
    width: Math.max(0, r.width - (n(s.borderLeftWidth) + n(s.paddingLeft) + n(s.borderRightWidth) + n(s.paddingRight)) * z),
    height: Math.max(0, r.height - (n(s.borderTopWidth) + n(s.paddingTop) + n(s.borderBottomWidth) + n(s.paddingBottom)) * z),
  };
  const lean = matrixOf(face).multiply(matrixOf(el)).c;
  const parts = el instanceof SVGElement ? [] : [...el.children].filter(laidOut).map((c): Located => ({ path: pathOf(c), rect: toBox(c.getBoundingClientRect()) }));
  return { path: pathOf(el), face: pathOf(face), content, rect: toBox(el.getBoundingClientRect()), lean, parts };
}

/**
 * The surface whose smoke a block stands on, when it is glass text: the nearest ancestor, inside a glass root, that holds a `.kb-smoke`
 * which does not hold the block (a page's `.kb-glass-page`, an overlay's dialog, the HUD), read from that smoke's `data-kb-surface`. The
 * menu bar's words stand on its own panel, and the board's text is under no smoke: neither is on the glass.
 */
function surfaceOf(el: Element): string | undefined {
  if (el.closest('.kb-glass-menu')) return undefined;
  for (let a: Element | null = el.parentElement; a; a = a.parentElement) {
    if (a.matches('.kb-glass-menu')) return undefined;
    const smoke = [...a.children].find((c) => c.matches('.kb-smoke') && !c.contains(el));
    if (smoke && a.closest('.kb-glass')) return smoke.getAttribute('data-kb-surface') ?? undefined;
  }
  return undefined;
}

/** Everything the judgment reads, from the page as it stands. */
export function gather(calmAll: readonly string[] = []): Omit<LayoutFacts, 'screen'> {
  const vw = document.documentElement.clientWidth;
  const all = [...document.body.querySelectorAll('*')].filter((e) => !['SCRIPT', 'STYLE', 'LINK', 'META', 'TEMPLATE'].includes(e.tagName) && !(e instanceof SVGElement && e.tagName !== 'svg'));
  const blocks: BlockFact[] = [];
  const extents: Located[] = [];
  const scrollers = new Map<string, Located>();
  const reached = new Set<Element>();
  const controls: ControlFact[] = [];
  const regions: Located[] = [];
  const uprights: UprightFact[] = [];
  const shown = all.filter(visible);
  for (const el of shown) {
    const { scroller } = containerOf(el);
    if (scrollsOnPurpose(el)) scrollers.set(pathOf(el), { path: pathOf(el), rect: toBox(el.getBoundingClientRect()) });
    const b = blockOf(el);
    if (b) { const surface = surfaceOf(el); blocks.push(surface === undefined ? b : { ...b, surface }); }
    const r = el.getBoundingClientRect();
    const out = r.left < -1 || r.right > vw + 1;
    if (out && !scroller && !el.closest('[aria-hidden="true"]') && !(el.parentElement && reached.has(el.parentElement))) {
      extents.push({ path: pathOf(el), rect: toBox(r) });
    }
    if (out) reached.add(el);
    if (isControl(el)) {
      const seen = inView(el);
      if (seen) { controls.push({ path: pathOf(el), rect: toBox(seen.rect), seen: seenOf(el, toBox(seen.rect)), quad: seen.clipped ? undefined : quadOf(el), panel: panelOf(el) }); }
    }
    if (el.classList.contains('kb-glass-upright')) { const u = uprightOf(el); if (u) uprights.push(u); }
    if (el.hasAttribute('data-kb-calm-region')) regions.push({ path: pathOf(el), rect: toBox(el.getBoundingClientRect()) });
  }
  return {
    viewport: { width: vw, height: innerHeight, scrollWidth: document.documentElement.scrollWidth },
    blocks, scrollers: [...scrollers.values()], extents, rows: rowsOf(shown), controls, regions, calmAll, uprights,
  };
}

/** Where a title stands on its slab (engine/ui/glass/PageHead.tsx): the slab's box and, for each line of the title, the band its glyphs ink, read as the glass-text guard reads a line (inkBand). */
export interface TitleInk {
  readonly slab: Box;
  readonly fontSize: number;
  readonly ink: readonly Box[];
}

/**
 * The slab and the ink of the title standing on it, or null where the page has none. The ink is the guard's own reading (glass-text-page.ts `inkBand`, over its INK_SAMPLE in the loaded
 * face), so a slab that holds this holds what the guard judges against the slab's pane.
 */
export async function titleInk(): Promise<TitleInk | null> {
  await document.fonts.ready;
  const slab = document.querySelector('.kb-page-head-slab');
  const h1 = slab?.querySelector('h1');
  if (!slab || !h1) return null;
  const s = getComputedStyle(h1);
  const fontSize = parseFloat(s.fontSize) * zoomOf(h1);
  const m = await metricsOf(s.fontStyle, s.fontWeight, s.fontFamily, fontSize, 'the title');
  const ink: Box[] = [];
  const walker = document.createTreeWalker(h1, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const range = document.createRange();
    range.selectNodeContents(n);
    for (const line of range.getClientRects()) if (line.width > 0 && line.height > 0) ink.push(inkBand(toBox(line), m));
  }
  return { slab: toBox(slab.getBoundingClientRect()), fontSize, ink };
}
