/**
 * The rendered glass measurement's gatherer: what e2e/glass-text.spec.ts reads in the page, one
 * line of one text node at a time, for the judgment in e2e/glass-text.ts. The spec bundles this
 * file for the browser (esbuild, as an IIFE named `kbGlassText`) and calls it through
 * `page.evaluate`; nothing here runs in Node.
 *
 * Which text is glass text: a text node is read where it stands on a surface's smoke, that is
 * where an ancestor of it, inside its glass root (`.kb-glass`), holds a `.kb-smoke` (Smoke.tsx
 * marks each with its `data-kb-surface`) that does not hold the text itself. That ancestor is the surface's element: a page's
 * `.kb-glass-page`, an overlay's dialog, the HUD. Text with no smoke under it is the board's, and
 * is not read. Under an open overlay only the overlay's text is read: the page behind it is dimmed
 * and inert (Overlay.tsx), the menu bar with it, and is not what the player is reading. The same holds
 * for the Main board's open hand, a modal (Hud.tsx: the HUD root carries data-kb-hand-open, the hand
 * drawer is aria-modal): the HUD's other parts (the plate, the aura, Alerts, Menu) are inert and fade
 * to 40% under it, and their text is passed over; the hand's own text, and any text in the HUD that is
 * not inert, is still read. Outside an open overlay or modal hand, a page's own inert text is read.
 *
 * Not read: the board's own post a preview shows (BOARD below); text that is not drawn (hidden,
 * fully transparent by an opacity, or clipped to under 2px either way, as a visually hidden label
 * is); a node of emoji alone (PICTURE); and an `<option>`, which the closed select draws as its own value.
 *
 * Each line is read as the browser lays it out (a Range's client rects), narrowed to the band its
 * glyphs ink (inkBand) and clipped by any ancestor that clips, with: its color as drawn (`-webkit-text-fill-color`, which is the color unless a
 * rule sets it) times every opacity above it; its face's ink at its size, measured by the canvas
 * over INK_SAMPLE in the loaded face; its nearest calm region and the rect the smoke draws for it
 * (its insets and its blur); the panels between it
 * and its surface's element; and the innermost pane it stands in (`[data-kb-pane]`: its kind and its box). A panel under the smoke (the dialog's own ground, under its smoke) is
 * not under the text, so the walk stops at the surface's element.
 */
import { clipInset, gradientFillOpacity, isSkipped, parseColor, pixelStats, type Backing, type Box, type Calm, type Rgba, type TextFact } from './glass-text.ts';

/**
 * What a face inks is read over a string with an ascender and a descender: the design's "ascender
 * to descender" (docs/plans/2026-10-29-two-worlds-design.md, section 4), the share of the em the
 * guard's ink ratios name (glass.json's `fonts`). Read in the browser, "Hg" inks 0.91 of the em in
 * Barlow Condensed and 0.99 in Anton, the ratios the guard holds the size tokens to; a string with
 * more letters in it reaches past them (an accented capital, a taller ascender) and would pass a
 * size the guard refuses.
 */
export const INK_SAMPLE = 'Hg';

/** A line as gathered, before its pixels are read: the judgment's fact less `brightest` and `smoke`. */
export interface Gathered extends Omit<TextFact, 'brightest' | 'smoke'> {
  /** The node and line, the same from one read of the page to the next. */
  readonly key: string;
  /** The line lies wholly in the window, so a screenshot of the window holds all of it. */
  readonly inView: boolean;
}

/**
 * A node of emoji alone is a picture, drawn in its own colors at the size its button gives it (the
 * React picker's kinds), not words: the design's rules for text on smoke exempt decoration
 * (docs/plans/2026-10-29-two-worlds-design.md, section 4, item 6). Each such picture is named in
 * words for a screen reader by an aria-label on its control (the picker's kind buttons).
 */
const PICTURE = /^[\s\p{Extended_Pictographic}\p{Emoji_Modifier}\u200d\ufe0f]+$/u;

const ids = new WeakMap<Node, number>();
let nextId = 0;
const idOf = (n: Node) => { let id = ids.get(n); if (id === undefined) ids.set(n, (id = nextId++)); return id; };

const zoomOf = (el: Element) => (el as Element & { currentCSSZoom?: number }).currentCSSZoom ?? 1;
const toBox = (r: { left: number; top: number; right: number; bottom: number }): Box => ({ x: r.left, y: r.top, width: r.right - r.left, height: r.bottom - r.top });

function intersect(a: Box, b: Box): Box | null {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const r = Math.min(a.x + a.width, b.x + b.width);
  const btm = Math.min(a.y + a.height, b.y + b.height);
  return r > x && btm > y ? { x, y, width: r - x, height: btm - y } : null;
}

/** The product of every opacity from `el` up. */
/** The box a sticky element sticks in, and a line scrolls in: its nearest ancestor that scrolls, or the document. */
function scrollerOf(el: Element): Element {
  for (let a = el.parentElement; a; a = a.parentElement) {
    const s = getComputedStyle(a);
    if (/auto|scroll|hidden/u.test(s.overflowY)) return a;
  }
  return document.documentElement;
}

function opacityOf(el: Element | null): number {
  let o = 1;
  for (let a = el; a; a = a.parentElement) o *= parseFloat(getComputedStyle(a).opacity);
  return o;
}

/**
 * The surface whose smoke `el` stands on, and the element that holds that smoke; null for the
 * board's text. The walk goes no higher than the glass's own root (`.kb-glass`: a page, an
 * overlay, the HUD, the hand), so the board's text beside the HUD is not read as the HUD's.
 */
function smokeUnder(el: Element): { holder: Element; surface: string } | null {
  const root = el.closest('.kb-glass');
  if (!root) return null;
  const mid = el.getBoundingClientRect();
  const cx = mid.left + mid.width / 2;
  const cy = mid.top + mid.height / 2;
  for (let a: Element | null = el; a && root.contains(a); a = a.parentElement) {
    const smokes = [...a.querySelectorAll<HTMLElement>('.kb-smoke')].filter((s) => !s.contains(el) && s.getClientRects().length > 0);
    if (smokes.length === 0) continue;
    const under = smokes.filter((s) => { const r = s.getBoundingClientRect(); return cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom; });
    const smoke = (under.length ? under : smokes).at(-1)!;
    return { holder: a, surface: smoke.dataset.kbSurface ?? '' };
  }
  return null;
}

/** The line's part that is drawn: clipped by every ancestor that clips. */
function visiblePart(line: Box, el: Element): Box | null {
  let box: Box | null = line;
  for (let a: Element | null = el; a && box; a = a.parentElement) {
    if (a === document.body || a === document.documentElement) break;
    const s = getComputedStyle(a);
    if (s.overflowX !== 'visible' || s.overflowY !== 'visible') {
      /* An overflow clip lies at the padding box: the border outside it is not under the clipped text, and is not what the line stands on. */
      const r = a.getBoundingClientRect();
      const z = zoomOf(a);
      const n = (v: string) => (parseFloat(v) || 0) * z;
      /*
       * A framed piece (`.kb-glass-cut-dialog`, `-panel`: base.css) draws its border as a ring inside its own box: the piece's background
       * (the border's color, --kb-border thick), with its panel (`::after`) one border in. It has no CSS border, so the padding box
       * includes the ring, and what the piece clips stands inside the ring and not on it.
       */
      const ring = a.matches('.kb-glass-cut-dialog, .kb-glass-cut-panel') ? n(s.getPropertyValue('--kb-border')) : 0;
      const bl = n(s.borderLeftWidth) + ring, bt = n(s.borderTopWidth) + ring, br = n(s.borderRightWidth) + ring, bb = n(s.borderBottomWidth) + ring;
      const inner = { x: r.left + bl, y: r.top + bt, width: r.width - bl - br, height: r.height - bt - bb };
      box = intersect(box, inner);
    }
    /* A fixed box stands in the window, not in what is above it: the clips above it (the glass page's `overflow-x: clip`, which holds no fixed box) are not on it. */
    if (s.position === 'fixed') break;
  }
  return box;
}

/**
 * How much the transforms on `el` and every element above it scale it, on each axis: the product
 * of their matrices, read as the lengths its x and y axes are drawn at. A skew leaves both near 1;
 * a `scale()` anywhere above shrinks the text and its calm alike.
 */
function scaleOf(el: Element): { x: number; y: number } {
  let m = new DOMMatrix();
  for (let a: Element | null = el; a; a = a.parentElement) {
    const t = getComputedStyle(a).transform;
    if (t && t !== 'none') m = new DOMMatrix(t).multiply(m);
  }
  return { x: Math.hypot(m.a, m.b), y: Math.hypot(m.c, m.d) };
}

/** A pseudo-element's own transform, about its origin: its `translate`, `rotate` and `scale` properties, then `transform`. */
function ownMatrix(ps: CSSStyleDeclaration, w: number, h: number): DOMMatrix {
  const origin = ps.transformOrigin.split(' ').map((v, i) => (v.endsWith('%') ? (parseFloat(v) / 100) * (i === 0 ? w : h) : parseFloat(v)));
  const [ox = w / 2, oy = h / 2] = origin;
  let m = new DOMMatrix().translate(ox, oy);
  const t = /^(-?[\d.]+)px(?:\s+(-?[\d.]+)px)?/.exec(ps.translate);
  if (t) m = m.translate(+t[1]!, +(t[2] ?? 0));
  const r = /^(-?[\d.]+)deg$/.exec(ps.rotate);
  if (r) m = m.rotate(+r[1]!);
  const sc = ps.scale && ps.scale !== 'none' ? ps.scale.split(' ').map(Number) : null;
  if (sc) m = m.scale(sc[0]!, sc[1] ?? sc[0]!);
  if (ps.transform && ps.transform !== 'none') m = m.multiply(new DOMMatrix(ps.transform));
  return m.translate(-ox, -oy);
}

/**
 * Where a positioned `::before` or `::after` of `el` is drawn: its insets from `el`'s padding box,
 * then its own transform (all of it, about its origin, so a scaled calm is measured at its drawn
 * size), the whole at the scale `el` is drawn at. `scale` is the pseudo's own: how much its
 * transform shrinks what it draws, its mask's feather with it.
 */
export function pseudoBox(el: Element, ps: CSSStyleDeclaration): Box & { readonly scale: number } {
  const r = el.getBoundingClientRect();
  const s = getComputedStyle(el);
  const z = zoomOf(el);
  const k = scaleOf(el);
  const kx = z * k.x;
  const ky = z * k.y;
  const n = (v: string) => parseFloat(v);
  /* The padding box, in the element's own px, from the drawn box's top-left. */
  const bl = n(s.borderLeftWidth);
  const bt = n(s.borderTopWidth);
  const pw = r.width / kx - bl - n(s.borderRightWidth);
  const ph = r.height / ky - bt - n(s.borderBottomWidth);
  let left = ps.left === 'auto' ? NaN : n(ps.left);
  let right = ps.right === 'auto' ? NaN : pw - n(ps.right);
  let top = ps.top === 'auto' ? NaN : n(ps.top);
  let bottom = ps.bottom === 'auto' ? NaN : ph - n(ps.bottom);
  const w = n(ps.width);
  const h = n(ps.height);
  if (Number.isNaN(left)) left = Number.isNaN(right) ? 0 : right - w;
  if (Number.isNaN(right)) right = left + w;
  if (Number.isNaN(top)) top = Number.isNaN(bottom) ? 0 : bottom - h;
  if (Number.isNaN(bottom)) bottom = top + h;
  const m = ownMatrix(ps, right - left, bottom - top);
  const corners = [[0, 0], [right - left, 0], [right - left, bottom - top], [0, bottom - top]].map(([x, y]) => m.transformPoint(new DOMPoint(x, y)));
  const xs = corners.map((c) => c.x + left);
  const ys = corners.map((c) => c.y + top);
  const x0 = r.left + (bl + Math.min(...xs)) * kx;
  const y0 = r.top + (bt + Math.min(...ys)) * ky;
  return {
    x: x0, y: y0, width: (Math.max(...xs) - Math.min(...xs)) * kx, height: (Math.max(...ys) - Math.min(...ys)) * ky,
    scale: Math.min(Math.hypot(m.a, m.b), Math.hypot(m.c, m.d)),
  };
}

const drawn = (ps: CSSStyleDeclaration) => ps.content !== 'none' && ps.content !== 'normal' && ps.display !== 'none';

/**
 * The nearest calm region around `el`, inside the surface's element, as its rect in the smoke draws it (engine/ui/glass/Calm.tsx):
 * the region's border box is the calm's interior, since the rect is drawn out past it by the blur's reach so the falloff lies outside;
 * the backing is that rect as laid out (its `::before`'s insets), the feather the blur its `filter` names, and the opacity the rect's own.
 * A region whose rect is not drawn (the smoke is off, or the region is not on a smoke) is passed over.
 */
function calmOf(el: Element, holder: Element, rects: ReadonlyMap<Element, Element>): Calm | null {
  let c = el.closest('[data-kb-calm-region]');
  let rect: Element | undefined;
  for (; c && c !== holder && holder.contains(c); c = c.parentElement?.closest('[data-kb-calm-region]') ?? null) {
    rect = rects.get(c);
    if (rect) break;
  }
  if (!c || !rect || c === holder || !holder.contains(c)) return null;
  const ps = getComputedStyle(rect, '::before');
  if (!drawn(ps)) return null;
  /* The backing is where the rect's `::before` is drawn: from the rect's box (the place Calm.tsx gave it), by its insets and its own transform. */
  const { scale, ...backing } = pseudoBox(rect, ps);
  const k = scaleOf(rect);
  /* Lengths the rect names (its blur, the reach it is drawn out by) shrink with the backing and with the rect, and grow with a zoomed window (the HUD below 1440px). */
  const unit = zoomOf(rect) * scale * Math.min(k.x, k.y);
  /* A rect drawn with no blur (high contrast) says `none`; any other filter must be a blur in px, or the feather would silently be read as nothing and the interior as the whole backing. */
  const named = /^blur\(([\d.]+)px\)$/u.exec(ps.filter);
  if (!named && ps.filter !== 'none') throw new Error(`The calm of ${c.localName}.${String((c as HTMLElement).className).trim().split(/\s+/u).join('.')} cannot be read: its filter is ${ps.filter}, not a blur in px`);
  const blur = parseFloat(named?.[1] ?? '0') * unit;
  /*
   * The interior is what the falloff leaves at the calm in full: the backing less the reach, in blurs, that the rect is meant to be
   * drawn out by (calm.css), so a backing pulled in, shrunk or moved leaves the words outside it. That reach is the "feather" the
   * judgment names: how far inside its backing a line must stand.
   */
  const feather = (parseFloat(getComputedStyle(rect).getPropertyValue('--kb-glass-calm-reach')) || 0) * blur;
  const box = { x: backing.x + feather, y: backing.y + feather, width: Math.max(0, backing.width - 2 * feather), height: Math.max(0, backing.height - 2 * feather) };
  return { backing, feather, box, opacity: parseFloat(ps.opacity), element: toBox(c.getBoundingClientRect()) };
}

/**
 * The panels between `el` and the surface's element. On each element the topmost drawn background
 * is the one the text stands on: a positioned `::after` or `::before` with a background (a cut
 * panel's, base.css) is drawn over the element's own (the cut panel's border color), so it is read
 * in its place; a lit control's fill (parts.css) is the `::before` over its bloom. The element's own resting face (a control's gradient fill, parts.css) is not
 * read here: it is the `control` pane's, whose contrast the guard holds (tools/check-glass-contrast.mjs holds a control's body text at 4.5:1 against the pane's
 * worst pixel, blurred and solid), so a resting control's line is judged against that pane (`pane`, above) and not as a panel.
 */
function panelsOf(el: Element, holder: Element): Backing[] {
  const out: Backing[] = [];
  for (let a: Element | null = el; a && a !== holder; a = a.parentElement) {
    const o = opacityOf(a);
    const pseudo = (['::after', '::before'] as const)
      .map((p) => getComputedStyle(a!, p))
      .filter((ps) => drawn(ps) && (ps.position === 'absolute' || ps.position === 'fixed'))
      /* Fail closed: a pseudo-element cut by a mask or a clip is not a full-box opaque panel (what the cut takes away shows what is under it), so it is not ground; except a slanted row's polygon (rankings.css), which is ground over the rectangle between its slants (below). */
      .filter((ps) => (ps.maskImage || 'none') === 'none' && (ps.webkitMaskImage || 'none') === 'none' && (ps.clipPath === 'none' || clipInset(ps.clipPath) !== null))
      /* A lit control's fill is a gradient (parts.css), read at the opacity of the layer under the light's highlight. */
      .map((ps) => ({ ps, alpha: Math.max(parseColor(ps.backgroundColor)?.[3] ?? 0, gradientFillOpacity(ps.backgroundImage)) }))
      .filter(({ alpha }) => alpha > 0)
      /* The topmost is the one the text stands on: the higher z-index, and the `::after` over the `::before` where they tie (a lit control's bloom is behind its fill). */
      .sort((x, y) => (parseInt(y.ps.zIndex, 10) || 0) - (parseInt(x.ps.zIndex, 10) || 0))[0];
    if (pseudo) {
      const { scale: _scale, ...whole } = pseudoBox(a, pseudo.ps);
      /* A clipped fill stands under a line only where the clip leaves it: the rectangle between the slants, so a line that reaches into a slant is not on it. */
      const cut = pseudo.ps.clipPath === 'none' ? null : clipInset(pseudo.ps.clipPath);
      const drawn = zoomOf(a) * scaleOf(a).x;
      const box = cut ? { ...whole, x: whole.x + cut.left * drawn, width: whole.width - (cut.left + cut.right) * drawn } : whole;
      out.push({ box, opacity: pseudo.alpha * o });
      continue;
    }
    const bg = parseColor(getComputedStyle(a).backgroundColor);
    if (bg && bg[3] > 0) out.push({ box: toBox(a.getBoundingClientRect()), opacity: bg[3] * o });
  }
  return out;
}

const canvas = document.createElement('canvas');
const ctx = canvas.getContext('2d')!;

/** A face's metrics at a size: what INK_SAMPLE inks above and below the baseline, and the face's own ascent and descent. */
export interface Metrics { readonly inkUp: number; readonly inkDown: number; readonly fontUp: number; readonly fontDown: number }
const metrics = new Map<string, Metrics>();

/**
 * The em the canvas measures at: the canvas reports a glyph's bounds to whole pixels, which at a
 * label's size is a twentieth of the ink, so a face is measured large and its metrics scaled to the
 * size, as a face's outlines scale.
 */
const MEASURED_AT = 1000;

/**
 * The line's own face is loaded: a face in the document's font set for its first family, weight
 * and style, its status `loaded`. Otherwise the canvas would measure the fallback the browser
 * draws in its place, and a size could pass or fail on a face the player never sees, so it throws,
 * naming the face.
 */
function assertLoaded(style: string, weight: string, family: string, name: string): void {
  const first = family.split(',')[0]!.replace(/["']/g, '').trim();
  const italic = style !== 'normal';
  const faces = [...document.fonts].filter((f) => f.family.replace(/["']/g, '').trim() === first);
  const face = faces.find((f) => Number(f.weight) === Number(weight) && (f.style !== 'normal') === italic);
  if (!face || face.status !== 'loaded') {
    throw new Error(`The face ${first} ${weight}${italic ? ' italic' : ''} is not loaded (${face ? face.status : faces.length ? 'no face at that weight and style' : 'no such face in the document'}), so ${name} would be measured in a fallback`);
  }
}

/** A face's metrics at a size, in the loaded face. */
export async function metricsOf(style: string, weight: string, family: string, size: number, name: string): Promise<Metrics> {
  const key = `${style} ${weight} ${family}`;
  let m = metrics.get(key);
  if (!m) {
    const font = `${style} ${weight} ${MEASURED_AT}px ${family}`;
    await document.fonts.load(font, INK_SAMPLE);
    assertLoaded(style, weight, family, name);
    ctx.font = font;
    const t = ctx.measureText(INK_SAMPLE);
    metrics.set(key, (m = { inkUp: t.actualBoundingBoxAscent, inkDown: t.actualBoundingBoxDescent, fontUp: t.fontBoundingBoxAscent, fontDown: t.fontBoundingBoxDescent }));
  }
  const k = size / MEASURED_AT;
  return { inkUp: m.inkUp * k, inkDown: m.inkDown * k, fontUp: m.fontUp * k, fontDown: m.fontDown * k };
}

/**
 * The band of a line its glyphs can ink: from INK_SAMPLE's ascender to its descender about the
 * line's baseline. A line's client rect is its face's content area, which runs past the glyphs and,
 * where the line height is under it, past the element's own box into its border (Menu's key cap);
 * what stands under the text is what stands under its ink.
 */
export function inkBand(line: Box, m: Metrics): Box {
  const k = line.height / (m.fontUp + m.fontDown || line.height);
  const baseline = line.y + m.fontUp * k;
  const top = Math.max(line.y, baseline - m.inkUp);
  const bottom = Math.min(line.y + line.height, baseline + m.inkDown);
  return { x: line.x, y: top, width: line.width, height: Math.max(0, bottom - top) };
}

function nameOf(text: string, el: Element): string {
  const words = text.replace(/\s+/g, ' ').trim();
  const cls = [...el.classList].slice(0, 2).map((c) => `.${c}`).join('');
  const parent = el.parentElement;
  const up = parent ? `${parent.tagName.toLowerCase()}${[...parent.classList].slice(0, 1).map((c) => `.${c}`).join('')} > ` : '';
  return `"${words.length > 40 ? `${words.slice(0, 39)}…` : words}" in ${up}${el.tagName.toLowerCase()}${cls}`;
}

/**
 * Every line of glass text in the page now, with where each stands. With `panel` (a selector), the text read is the one overlay panel's
 * and nothing else's: the spotlight's panel (engine/ui/tips/tips.css) stands on a sheet over a scrim and not on smoke, so it has no
 * `.kb-smoke` to find, and its surface is named `tips` (an overlay sheet in the ceilings file, not one of the smoke surfaces).
 * With `near`, a text node none of whose client rects meets the viewport is passed over before any of its styles are read: every node
 * a window can hold, wholly or in part, is still returned, and the spec asserts that the windows together reach every node a full read finds.
 */
export async function gather(panel?: string, near = false): Promise<Gathered[]> {
  await document.fonts.ready;
  const panelEl = panel ? document.querySelector(panel) : null;
  if (panel && !panelEl) throw new Error(`There is no ${panel} on the page to read`);
  const overlays = [...document.querySelectorAll('.kb-glass-overlay')];
  const overlay = panelEl ?? overlays.at(-1) ?? null;
  const view: Box = { x: 0, y: 0, width: innerWidth, height: innerHeight };
  const menuEl = document.querySelector('nav.kb-glass-menu');
  /* The bar covers the window's head only while it sticks there: a bar that is not sticky scrolls away with the page and covers nothing. */
  const menuFoot = menuEl && getComputedStyle(menuEl).position === 'sticky' ? Math.max(0, menuEl.getBoundingClientRect().bottom) : 0;
  const hudEl = document.querySelector('[aria-label="Game HUD"]');
  /* An open modal hand: the HUD's inert parts are the page behind it, dimmed (frame.css), and are passed over. */
  const handModal = !!hudEl && (hudEl.hasAttribute('data-kb-hand-open') || document.querySelector('.kb-hand-drawer[aria-modal="true"]:not([hidden])') !== null);
  const hud = hudEl && getComputedStyle(hudEl).position === 'fixed' ? Object.assign(hudEl.getBoundingClientRect(), { contains: (n: Node) => hudEl.contains(n) }) : null;
  /*
   * What else sticks (a dialog's title row at its scroll's top, the Lens's top fade: shell.css, lens.css) stays put while what is behind it scrolls under it, on its own
   * ground: a line that lies under one is hidden by it there, and is read in a window where it is clear. The menu bar is read as the window's head, below. It
   * covers only what scrolls under it, in the box it sticks in: a board's sticky toolbar behind a dialog covers nothing in the dialog.
   */
  const covers = [...document.querySelectorAll<HTMLElement>('body *')].filter((c) => { const cs = getComputedStyle(c); return cs.position === 'sticky' && cs.visibility === 'visible' && parseFloat(cs.opacity) > 0; }).map((c) => ({ el: c, box: toBox(c.getBoundingClientRect()), scroller: scrollerOf(c) }));
  /* Each region's rect in its smoke, found once for the page as it stands (Calm.tsx gives the rect a pointer back to its region). */
  const rects = new Map<Element, Element>();
  for (const r of document.querySelectorAll('.kb-smoke-calm')) { const region = (r as Element & { kbRegion?: Element }).kbRegion; if (region) rects.set(region, r); }
  const out: Gathered[] = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
    if (!/\S/.test(n.data) || PICTURE.test(n.data)) continue;
    const el = n.parentElement;
    if (!el) continue;
    if (near) {
      const probe = document.createRange();
      probe.selectNodeContents(n);
      if (![...probe.getClientRects()].some((r) => r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth)) continue;
    }
    if (isSkipped(el)) continue;
    if (overlay && !overlay.contains(el)) continue;
    if (handModal) { const dim = el.closest('[inert]'); if (dim && hudEl!.contains(dim) && dim !== hudEl) continue; }
    const s = getComputedStyle(el);
    if (s.visibility !== 'visible') continue;
    const opacity = opacityOf(el);
    if (opacity === 0) continue;
    const ground = panelEl ? { holder: panelEl, surface: 'tips' } : smokeUnder(el);
    if (!ground) continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    const lines = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
    if (lines.length === 0) continue;
    /*
     * A node none of whose lines is drawn (each clipped to under 2px either way, as a visually hidden label is) is not read, so its
     * face is not asked for: a face only text the player never sees would use need not be loaded. The ink band below narrows a drawn line further.
     */
    if (lines.every((line) => { const b = visiblePart(toBox(line), el); return !b || b.width < 2 || b.height < 2; })) continue;
    const fill = parseColor(s.getPropertyValue('-webkit-text-fill-color')) ?? parseColor(s.color);
    if (!fill) throw new Error(`The color of ${nameOf(n.data, el)} cannot be read: ${s.color}`);
    const color: Rgba = [fill[0], fill[1], fill[2], fill[3] * opacity];
    /* The size the line is drawn at: its computed size, its zoom, and any transform above it that scales it. */
    const size = parseFloat(s.fontSize) * zoomOf(el) * scaleOf(el).y;
    const m = await metricsOf(s.fontStyle, s.fontWeight, s.fontFamily, size, nameOf(n.data, el));
    const ink = m.inkUp + m.inkDown;
    const calm = calmOf(el, ground.holder, rects);
    const panels = panelsOf(el, ground.holder);
    /* The innermost pane the element stands in (engine/ui/glass/Pane.tsx marks it `data-kb-pane`, its kind), inside the surface's element: the judgment reads a line that lies wholly in its box against the kind's worst. */
    const paneEl = el.closest<HTMLElement>('[data-kb-pane]');
    const pane = paneEl && ground.holder.contains(paneEl) ? { kind: paneEl.dataset.kbPane ?? '', box: toBox(paneEl.getBoundingClientRect()), solid: paneEl.hasAttribute('data-kb-solid') } : null;
    const calmOpacity = parseFloat(s.getPropertyValue('--kb-glass-calm-opacity')) || 1;
    lines.forEach((line, i) => {
      const full = inkBand(toBox(line), m);
      const box = visiblePart(full, el);
      if (!box || box.width < 2 || box.height < 2) return;
      /*
       * A line the dialog's own scroll cuts (a dialog capped to the room an anchored popover has) is read where the dialog has scrolled it whole: it is not in view until then.
       * A dialog that scrolls itself ends its scroll edge in a band while more lies below (engine/ui/glass/shell.css, the body's `::after`, stuck one border up from its
       * foot, fading what stands under it to the ground): a line reaching into that band is at the edge, under the band and over the bottom left cut, and is read once
       * scrolled clear of it.
       */
      const scroller = el.closest<HTMLElement>('.kb-glass-dialog[data-kb-place] > .kb-glass-dialog-scroll');
      const bandTop = (() => {
        if (!scroller || scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 0.5) return Infinity;
        const band = scroller.querySelector(':scope > .kb-glass-dialog-body');
        const h = band ? parseFloat(getComputedStyle(band, '::after').height) * zoomOf(scroller) : 0;
        return scroller.getBoundingClientRect().bottom - (Number.isFinite(h) ? h : 0);
      })();
      /* The phone hand's sheet scrolls itself as a dialog does (frame.css), and a line its scroll or its clip cuts is read where it stands whole, never as the part it shows. */
      const cutByDialog = (box.height < full.height - 0.5 && el.closest('.kb-glass-dialog, .kb-hand-drawer') !== null) || box.y + box.height > bandTop + 0.5;
      /* The HUD is docked over the window's foot: a line of the page lying behind it is read in a later window, where it is clear. An open overlay stands above the HUD, so its lines are not behind it. */
      const seenFoot = hud && hud.top > 0 && hud.top < view.height && !hud.contains(el) && !overlay?.contains(el) ? hud.top : view.height;
      /* The sticky menu bar lies over the window's head (Page.tsx's bar, with its strip on a group's pages): a line of the page behind it is read in a later window, where it is clear. */
      const seenHead = menuFoot > 0 && !menuEl!.contains(el) && !overlay?.contains(el) ? menuFoot : 0;
      const seen = { ...view, y: seenHead, height: seenFoot - seenHead };
      /* Anything else that sticks over a line and does not hold it (a dialog's title row, the Lens's top fade) hides it too: never read against the cover's own ground and controls. */
      const covered = covers.some((c) => !c.el.contains(el) && scrollerOf(el) === c.scroller && (intersect(box, c.box)?.height ?? 0) > 0.5 && (intersect(box, c.box)?.width ?? 0) > 0.5);
      const inView = !cutByDialog && !covered && intersect(box, seen)?.width === box.width && intersect(box, seen)?.height === box.height;
      out.push({
        key: `${idOf(n)}:${i}`, inView, name: nameOf(n.data, el), surface: ground.surface, box, color,
        family: s.fontFamily.split(',')[0]!.replace(/["']/g, '').trim(), size, weight: parseFloat(s.fontWeight), ink, calm, calmOpacity, panels, pane,
      });
    });
  }
  return out;
}

const HIDE_ID = 'kb-glass-text-hidden';

/**
 * Makes all text transparent, or shows it again. The fill is cleared rather than the color,
 * because it is the fill and not the color that hides a line; the color is left as it is. Shadows, strokes, decorations and focus rings go with the text, since none is
 * the ground the text stands on. With `smoke` false the smoke's layers go too, leaving its ground:
 * the window without the smoke, which high contrast's solid ground must not differ from.
 */
export function hideText(hidden: boolean, smoke = true): void {
  document.getElementById(HIDE_ID)?.remove();
  if (!hidden) return;
  const style = document.createElement('style');
  style.id = HIDE_ID;
  style.textContent = `*, *::before, *::after { -webkit-text-fill-color: transparent !important; -webkit-text-stroke-color: transparent !important;
    text-shadow: none !important; text-decoration-color: transparent !important; caret-color: transparent !important; outline-color: transparent !important; }
    ${smoke ? '' : '.kb-smoke-layers { display: none !important; }'}`;
  document.head.append(style);
}

/** A PNG's pixels, decoded in the page. */
async function decode(png: string): Promise<ImageData> {
  const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
  const g = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d', { willReadFrequently: true })!;
  g.drawImage(bitmap, 0, 0);
  return g.getImageData(0, 0, bitmap.width, bitmap.height);
}

/** The brightest pixel under each box in a PNG screenshot of the window, and what the smoke changes there against `bare`, the window with no smoke. */
export async function pixels(png: string, boxes: readonly Box[], bare?: string): Promise<{ brightest: number; smoke: number }[]> {
  const shot = await decode(png);
  const without = bare ? (await decode(bare)).data : undefined;
  return boxes.map((b) => pixelStats(shot.data, shot.width, shot.height, b, without));
}
