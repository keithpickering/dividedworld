/**
 * The page's one confetti canvas (docs/plans/2026-12-13-paper-confetti-plan.md, Task 2; it was its-curtains/confetti.ts, which is gone). The throw itself is paper.ts: a pure model that moves
 * only when told how long has passed. This file is everything that touches the page: it draws what a throw says it is, a frame at a time.
 *
 * ONE canvas for the page, fixed over the window with `pointer-events: none`, and one frame loop with a list of live throws: a second throw (another curtain, a gift's
 * fountain) made while the first still falls joins the list and does not wipe it. The canvas is the window's size, not a post's (tools/check-effect-canvas.mjs), is sized
 * before it is attached, and is removed with its loop when the last throw is `over`. A throw is placed against its box's padding box (the border box's corner plus `clientLeft`/`clientTop`, as the engine's `bodyBox` measures a post's body), so the model's (0, 0) is the content area's own top-left and its floor is the bottom border's inner edge, as the box stands each frame, so the
 * confetti keeps the post's place while the page scrolls; a box that has left the page (the last curtain's cover, taken off the row the moment it is open) is where it last was.
 *
 * Each frame advances every live throw by the frame's time, at most 0.05 s: a tab left hidden for a minute comes back to one slow frame, not to a minute of ticks run at once.
 *
 * What is drawn. A sheet is placed at its middle, turned by `spin` in the screen's plane, and squashed across its height by `max(0.07, |cos(tilt)|)` (a sheet edge-on is a hairline, never
 * nothing), filled with `shade`, which the model says for the moment. A ribbon is drawn as the bench drew it (docs/research/2026-12-13-confetti/mock/confetti2.ts): each stretch is its
 * face or its paler back by the twist it was wound with, wide where it faces the reader and thin edge on. The model gives a ribbon's points along it, the roll's end first, and not its twist,
 * so the twist is worked out here from where a point is along the ribbon: the point paid out nth keeps its twist for good, as the point stays the nth out whatever else is paid after it. The roll
 * is a small disc at the paying end for as long as fewer than all the points are out, and shrinks as it pays out. Everything is drawn at its `alpha`.
 */
import { CONFETTI, shade, type Ribbon, type Sheet, type Throw } from './paper.ts';

/** A throw's box: the padding box's corner against the window as it last stood, and the scroll then. */
interface Anchor { readonly el: Element | null; left: number; top: number; sx: number; sy: number }
interface Live { readonly thrown: Throw; readonly anchor: Anchor }

let canvas: HTMLCanvasElement | null = null;
let g: CanvasRenderingContext2D | null = null;
let list: Live[] = [];
let frame = 0;
let last = 0;
/** The ribbons' look, worked out once: per face and ribbon index, the stroke and width of the stretch paid out mth, and the roll's fill. Let go with the canvas. */
interface Look { readonly style: string; readonly width: number }
interface RibbonLook { readonly stretch: Look[]; readonly roll: string }
const looks = new Map<string, RibbonLook>();
/** The last sheet's shade and the fill built from it, so a run of sheets in one shade builds one string. */
let shadeR = -1, shadeG = -1, shadeB = -1;
let shadeFill = '';
const TAU = Math.PI * 2;

function stop(): void {
  if (frame) cancelAnimationFrame(frame);
  frame = 0;
  list = [];
  looks.clear();
  shadeR = shadeG = shadeB = -1; shadeFill = '';
  canvas?.remove();
  canvas = null; g = null;
}

function fit(): void {
  if (!canvas || !g) return;
  const dpr = window.devicePixelRatio || 1;
  const w = Math.round(window.innerWidth * dpr), h = Math.round(window.innerHeight * dpr);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; canvas.style.width = `${window.innerWidth}px`; canvas.style.height = `${window.innerHeight}px`; }
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
}

const rgbOf = (face: string): readonly [number, number, number] => {
  const at = (i: number): number => { const v = parseInt(face.slice(i, i + 2), 16); return Number.isNaN(v) ? 0 : v; };
  return [at(1), at(3), at(5)];
};

function drawSheet(c: CanvasRenderingContext2D, s: Sheet): void {
  const [r, gr, b] = shade(s.face, s.foil, s.tilt, s.spin);
  c.globalAlpha = s.alpha;
  c.save();
  c.translate(s.x, s.y);
  c.rotate(s.spin);
  c.scale(1, Math.max(0.07, Math.abs(Math.cos(s.tilt))));
  if (r !== shadeR || gr !== shadeG || b !== shadeB) { shadeR = r; shadeG = gr; shadeB = b; shadeFill = `rgb(${r},${gr},${b})`; }
  c.fillStyle = shadeFill;
  if (s.kind === 'disc') { c.beginPath(); c.arc(0, 0, s.w / 2, 0, TAU); c.fill(); } else c.fillRect(-s.w / 2, -s.h / 2, s.w, s.h);
  c.restore();
}

/** The look of the stretch paid out mth (m = n - k) of ribbon number `index`, and of its roll, built once per face and index. */
function lookOf(face: string, index: number, m: number): { stretch: Look; roll: string } {
  const key = `${face}|${index}`;
  let made = looks.get(key);
  if (!made) { made = { stretch: [], roll: `rgb(${rgbOf(face).join(',')})` }; looks.set(key, made); }
  let stretch = made.stretch[m];
  if (!stretch) {
    const [fr, fg, fb] = rgbOf(face);
    const tw = Math.sin(m * 0.62 + index * 1.7), shine = 0.72 + 0.28 * Math.abs(tw), back = tw < 0 ? 0.38 : 0;
    stretch = { style: `rgb(${((fr + (255 - fr) * back) * shine) | 0},${((fg + (255 - fg) * back) * shine) | 0},${((fb + (255 - fb) * back) * shine) | 0})`, width: 1.3 + 3.4 * Math.abs(tw) };
    made.stretch[m] = stretch;
  }
  return { stretch, roll: made.roll };
}

/** `index` is the ribbon's place in the list, which gives each its own wind of the twist. */
function drawRibbon(c: CanvasRenderingContext2D, r: Ribbon, index: number): void {
  const pts = r.points, n = pts.length;
  c.globalAlpha = r.alpha;
  c.lineCap = 'butt';
  c.lineJoin = 'round';
  /* Point k along the ribbon (k = 0 is the roll) is the (n - k)th paid out. */
  for (let k = 1; k < n; k++) {
    const { stretch } = lookOf(r.face, index, n - k);
    c.strokeStyle = stretch.style;
    c.lineWidth = stretch.width;
    c.beginPath(); c.moveTo(pts[k - 1]!.x, pts[k - 1]!.y); c.lineTo(pts[k]!.x, pts[k]!.y); c.stroke();
  }
  if (n > 0 && n < CONFETTI.nodes) {
    c.fillStyle = lookOf(r.face, index, 1).roll;
    c.beginPath(); c.arc(pts[0]!.x, pts[0]!.y, 1.5 + 3 * (1 - n / CONFETTI.nodes), 0, TAU); c.fill();
  }
}

/** The corner of `el`'s padding box against the window: inside its border, where its content area begins. */
function cornerOf(el: Element): { left: number; top: number } {
  const rect = el.getBoundingClientRect();
  return { left: rect.left + el.clientLeft, top: rect.top + el.clientTop };
}

function tick(now: number): void {
  frame = 0;
  if (!g || !canvas) return;
  fit();
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  g.clearRect(0, 0, window.innerWidth, window.innerHeight);
  list = list.filter(({ thrown, anchor: a }) => {
    try {
      thrown.advance(dt);
      if (thrown.over) return false;
      if (a.el?.isConnected) { const at = cornerOf(a.el); a.left = at.left; a.top = at.top; a.sx = window.scrollX; a.sy = window.scrollY; }
      g!.save();
      g!.translate(a.left - (window.scrollX - a.sx), a.top - (window.scrollY - a.sy));
      thrown.ribbons().forEach((r, i) => { if (r.alpha > 0) drawRibbon(g!, r, i); });
      for (const s of thrown.sheets()) if (s.alpha > 0) drawSheet(g!, s);
      g!.restore();
      return true;
    } catch (e) {
      /* A throw that cannot be drawn is let go, so one bad throw never leaves a canvas stuck over the page; the others go on. */
      console.error('confetti: a throw could not be drawn and was dropped', e);
      g!.restore();
      return false;
    }
  });
  g.globalAlpha = 1;
  if (list.length > 0) frame = requestAnimationFrame(tick);
  else stop();
}

/**
 * Adds `thrown`, a throw made against `box`'s own pixels, to the page's list: it is drawn until it is over, and the canvas goes with the last. A page that cannot draw (no 2d canvas) throws nothing.
 */
export function throwConfetti(box: Element | null, thrown: Throw): void {
  if (typeof document === 'undefined') return;
  if (!canvas) {
    const made = document.createElement('canvas');
    made.className = 'dw-confetti';
    made.setAttribute('aria-hidden', 'true');
    /* Placed by its own style, not a card's stylesheet: a card that throws confetti on a page no curtain has drawn (Present For You) loads no curtains.css, and the canvas would sit at the page's foot. */
    Object.assign(made.style, { position: 'fixed', top: '0px', left: '0px', zIndex: '70', pointerEvents: 'none' });
    const ctx = made.getContext('2d');
    if (!ctx) return;
    canvas = made; g = ctx;
    /* Sized before it is attached, so no reader (a player's frame, a test's measure) ever sees the 300 by 150 a canvas has until it is told otherwise. */
    fit();
    document.body.appendChild(made);
  }
  const at = box ? cornerOf(box) : null;
  list.push({ thrown, anchor: { el: box, left: at?.left ?? 0, top: at?.top ?? 0, sx: window.scrollX, sy: window.scrollY } });
  if (!frame) { last = performance.now(); frame = requestAnimationFrame(tick); }
}

/** For tests: lets everything go and removes the canvas. */
export const __stopConfetti = stop;
