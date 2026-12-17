/**
 * Whoops!'s suds (suds-mass plan Task 4; design section 5): what a wash throws up, drawn on each post's own canvas so it
 * scrolls with the post. Lather is cells (`lather.ts`) that join into one lit mass of bubbles, drawn by one pass a host
 * puts on a picture canvas of its own and then draws every frame; drips and beads are `water.ts`'s; bubbles, rings and
 * spray are particles. The look, rates, lives and motions are the suds bench's
 * (docs/research/2026-12-12-whoops-suds-bench/01-bench.html), with the owner's 2x running drips.
 *
 * One pool and one animation loop serve the whole page. The loop is made on the first wash and stopped when the pool and
 * every wet sheen are empty, so an idle page costs nothing. Lather is held to MAX_LATHER cells across the page after every
 * wash (only a wash lays it), and the other particles (bubbles, rings, spray, drips and beads) to MAX_PARTS after every
 * wash and every step, because `stepWater` and a bubble's pop add past the cap; the oldest go first. A frame that throws never stops the loop: the
 * next frame is asked for before this one runs. A host that unregisters takes its particles with it and its canvas is
 * never drawn again. Reduced motion spawns nothing; the wash itself is the Effect's and is untouched.
 *
 * The mass pass. `amountsOf`, `shadeMass` and `putImageData` run for one host at a time and in that order, because the
 * amounts' and the picture's buffers are shared by the whole page: nothing holds one past the next host's pass. The
 * pass runs on a host's first frame with lather and then every other frame, each host on its own turn, so two posts
 * never starve one another. The picture is only ever put, never read back (`getImageData` is what made the bench's
 * first pass slow). Its canvas grows to the largest box asked for and is let go when the host's lather is gone, on
 * unregister and when a re-register changes what the picture was made for (span, ink, density, canvas). The mass is
 * drawn at the host's density, at most MASS_DENSITY; the pass is timed around itself with `performance.now()` and, if
 * the first MASS_SAMPLES average over MASS_BUDGET_MS, every pass after is at density 1. Nothing else reads the clock
 * for it, and nothing divides by a pass's length.
 *
 * Coordinates: `from`, `to` and `at` are CSS px in the host's box (`box.w` by `box.h`, origin at its top left), the same
 * px the splat and the ink grid use. `density` is canvas px per CSS px. The canvas is the span of the box the host's
 * near bands cover (docs/plans/2026-11-12-whoops-followups-design.md, section 1; `register`'s `top` is where it
 * starts), so a particle is drawn at its box position less `top` and one outside the span is skipped. The module draws
 * on the canvas it is given and never sizes it. The wet sheen is held over the same span (its box width by the span's
 * height, at half a canvas px a CSS px, capped at `WET_PX`), so nothing here is sized to the post.
 */
import { motionReduced } from '../../../../engine/ui/appearance.ts';
import { rgbOf, type Box } from './splat.ts';
import { BRUSH_PX } from './scrub.ts';
import { bubbleTile } from './bubbles.ts';
import { LACE, REACH, RELIEF, amountsOf, layCells, moveCells, pushCells, shadeMass, type Cell, type Pt } from './lather.ts';
import { layWater, stepWater, type Bead, type Drip } from './water.ts';

/** The most lather cells the page holds, and the most other particles (bubbles, rings, spray, drips and beads together). */
export const MAX_LATHER = 2400;
export const MAX_PARTS = 900;
/** The mass is drawn at the host's density to the nearest quarter, at most MASS_DENSITY; at 1 once the first MASS_SAMPLES passes average over MASS_BUDGET_MS. */
export const MASS_DENSITY = 2;
export const MASS_BUDGET_MS = 6;
export const MASS_SAMPLES = 30;
const LATHER_S = 2.2;
const DRIPS = 2;
const BUBBLES = 1;
const WET_MS = 3500;
/** How long a drip's trail keeps the sheen wet, ms. */
const TRAIL_MS = 2500;
/**
 * The sheen's last DRY_MS before it is let go, over which it is drawn ever fainter to nothing. Its own decay cannot take it
 * there: a small per-frame `destination-out` rounds to no change on an 8-bit canvas once a pixel is faint, so a residue
 * stays until the sheen is let go, and without this it would vanish at once.
 */
const DRY_MS = 1000;
/** The sheen is held at this many canvas px a CSS px, and to at most `WET_PX` canvas px; one wash call spawns for at most `MAX_DIST` of travel. */
const WET_SCALE = 0.5;
const WET_PX = 4_000_000;
const MAX_DIST = 400;
const TINTS = 16;
/** How far, in CSS px, a sprite reaches past its anchor: a particle this far outside the canvas's span is not drawn. */
const SPAN_PAD = 48;
const DEFAULT_INK = '#1a1a1a';
/** The largest cell `layCells` makes (its radius runs from 1.4 to 4.8), with a little to spare. */
const BIGGEST_CELL = 5;
/** The farthest a cell's lather reaches past its middle: the largest cell's radius, REACH times it, and the third more it spreads as it thins. */
const CELL_REACH = REACH * BIGGEST_CELL * 1.4;

export type Kind = 'bubble' | 'lather' | 'drip' | 'bead' | 'ring' | 'spray';
interface Part {
  kind: 'bubble' | 'ring' | 'spray'; host: object; x: number; y: number; born: number; life: number;
  vx?: number; vy?: number; r?: number; hue?: number; pop?: boolean; ph?: number; rnd?: () => number;
}
/** The sheen: its canvas, the edge canvas it is lit through (made when first drawn), its scale and the box the wet marks take (CSS px from the span's top). */
interface Wet { cv: HTMLCanvasElement; edge: HTMLCanvasElement | null; sc: number; box: { x0: number; y0: number; x1: number; y1: number } | null }
/** Where the picture canvas's last pass lies, in the picture's own px (at `md` px a CSS px, from the box's top left). */
interface Shown { x: number; y: number; w: number; h: number; md: number }
interface Reg {
  canvas: HTMLCanvasElement; box: Box; density: number; top: number; ink: string; tint: [number, number, number];
  wet: Wet | null; wetUntil: number; clear: boolean;
  cells: Cell[]; drips: Drip[]; beads: Bead[]; rnd: (() => number) | null;
  pic: HTMLCanvasElement | null; shown: Shown | null; turn: number;
  /** A pass is wanted on the next frame whatever the turn: the host's first lather, or a picture made stale by a re-register. */
  due: boolean;
}
interface Tinted { water: HTMLCanvasElement; rgb: [number, number, number] }

const parts: Part[] = [];
const hosts = new Map<object, Reg>();
let handle: number | null = null;
let last = 0;
let bubbleFrames: HTMLCanvasElement[] | null = null;
const tinted = new Map<string, Tinted>();
/** The cells near a host's span, gathered for one pass and let go at its end. */
const inSpan: Cell[] = [];
/** The passes timed so far, their total ms, whether the first MASS_SAMPLES are in, and whether they were slow. */
let samples = 0, spent = 0, judged = false, slowMass = false;

/** Canvas px per CSS px for a host's sheen over a span `w` by `h` CSS px: half, less where that would pass `WET_PX`. */
const wetScale = (w: number, h: number) => Math.min(WET_SCALE, Math.sqrt(WET_PX / Math.max(1, w * h)));
/** The span of the box a host's canvas holds, in CSS px: from `reg.top` for this tall. */
const spanH = (reg: { canvas: HTMLCanvasElement; density: number }) => reg.canvas.height / reg.density;
/** A sheen for a span `w` by `h` CSS px. */
const makeWet = (w: number, h: number): Wet => {
  const sc = wetScale(w, h);
  return { cv: make(Math.max(1, Math.floor(w * sc)), Math.max(1, Math.floor(h * sc))), edge: null, sc, box: null };
};

const now = () => performance.now();
const make = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const sstep = (v: number): number => { const t = v < 0 ? 0 : v > 1 ? 1 : v; return t * t * (3 - 2 * t); };

/** Dirty water: the ink a wash lifts, thinned into grey-blue. */
function dirty(ink: string, share = 0.35): [number, number, number] {
  const [r, g, b] = rgbOf(ink), w = [159, 180, 200] as const;
  const c = [r, g, b] as const;
  return [0, 1, 2].map((i) => Math.round(w[i]! * (1 - share) + c[i]! * share)) as [number, number, number];
}

function bubbleSprites(): HTMLCanvasElement[] {
  const out: HTMLCanvasElement[] = [], Z = 64;
  for (let k = 0; k < 12; k++) {
    const c = make(Z, Z), g = c.getContext('2d')!, m = Z / 2, R = Z / 2 - 2;
    const body = g.createRadialGradient(m - R * 0.25, m - R * 0.25, R * 0.1, m, m, R);
    body.addColorStop(0, 'rgba(255,255,255,0.03)'); body.addColorStop(0.72, 'rgba(220,236,255,0.10)'); body.addColorStop(1, 'rgba(255,255,255,0.42)');
    g.fillStyle = body; g.beginPath(); g.arc(m, m, R, 0, Math.PI * 2); g.fill();
    let rim: string | CanvasGradient = 'rgba(190,215,255,0.55)';
    if (g.createConicGradient) {
      const cg = g.createConicGradient((k / 12) * Math.PI * 2, m, m);
      const hs = [300, 195, 55, 330, 165, 40, 300];
      hs.forEach((hh, i) => cg.addColorStop(i / (hs.length - 1), `hsla(${hh},95%,60%,0.6)`));
      rim = cg;
    }
    g.strokeStyle = rim; g.lineWidth = Z * 0.075; g.beginPath(); g.arc(m, m, R - Z * 0.04, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = 'rgba(40,60,95,0.42)'; g.lineWidth = 1.3; g.beginPath(); g.arc(m, m, R, 0, Math.PI * 2); g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.95)'; g.beginPath(); g.ellipse(m - R * 0.38, m - R * 0.4, R * 0.27, R * 0.13, -Math.PI / 4, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.6)'; g.beginPath(); g.arc(m + R * 0.42, m + R * 0.38, R * 0.08, 0, Math.PI * 2); g.fill();
    out.push(c);
  }
  return out;
}

/**
 * The proposal's drop: clear in the middle, darker at its edge, a glint up and to the left and the light it gathers down and to the right.
 * The bench's `waterSprite`.
 */
function waterSprite(rgb: readonly number[]): HTMLCanvasElement {
  const Z = 64, c = make(Z, Z), g = c.getContext('2d')!, m = Z / 2, R = Z / 2 - 2, col = rgb.join(','), dark = rgb.map((v) => Math.round(v * 0.55)).join(',');
  g.save(); g.beginPath(); g.arc(m, m, R, 0, Math.PI * 2); g.clip();
  const body = g.createRadialGradient(m, m, R * 0.2, m, m, R);
  body.addColorStop(0, `rgba(${col},0.05)`); body.addColorStop(0.7, `rgba(${col},0.16)`); body.addColorStop(1, `rgba(${dark},0.5)`);
  g.fillStyle = body; g.fillRect(0, 0, Z, Z);
  const shade = g.createLinearGradient(m - R, m - R, m + R, m + R);
  shade.addColorStop(0, `rgba(${dark},0.3)`); shade.addColorStop(0.45, `rgba(${dark},0)`);
  g.fillStyle = shade; g.fillRect(0, 0, Z, Z);
  const glow = g.createRadialGradient(m + R * 0.42, m + R * 0.48, 0, m + R * 0.42, m + R * 0.48, R * 0.6);
  glow.addColorStop(0, 'rgba(255,255,255,0.6)'); glow.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = glow; g.fillRect(0, 0, Z, Z);
  g.restore();
  g.strokeStyle = 'rgba(25,45,75,0.4)'; g.lineWidth = 1.6; g.beginPath(); g.arc(m, m, R, 0, Math.PI * 2); g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.95)'; g.beginPath(); g.ellipse(m - R * 0.42, m - R * 0.45, R * 0.24, R * 0.13, -Math.PI / 4, 0, Math.PI * 2); g.fill();
  return c;
}

/** The sprites are made once: the bubble frames on first use, the water sprite once per ink. */
function sprites(ink: string): { bubbles: HTMLCanvasElement[]; tint: Tinted } {
  bubbleFrames ??= bubbleSprites();
  /* Keyed by the color, not its spelling, and held to `TINTS`: the oldest goes first. */
  const key = rgbOf(ink).join(',');
  let tint = tinted.get(key);
  if (!tint) {
    const rgb = dirty(ink);
    tint = { water: waterSprite(rgb), rgb };
    tinted.set(key, tint);
    if (tinted.size > TINTS) tinted.delete(tinted.keys().next().value!);
  }
  return { bubbles: bubbleFrames, tint };
}

/** The picture canvas is let go: its backing store is freed and the host holds none. */
function dropPic(reg: Reg): void {
  if (reg.pic) { reg.pic.width = 0; reg.pic.height = 0; reg.pic = null; }
  reg.shown = null;
}

/** Lather over MAX_LATHER cells drops the oldest first, from whichever host holds it. */
function trimLather(): void {
  let n = 0;
  for (const r of hosts.values()) n += r.cells.length;
  while (n > MAX_LATHER) {
    let from: Reg | null = null;
    for (const r of hosts.values()) if (r.cells.length > 0 && (from === null || r.cells[0]!.born < from.cells[0]!.born)) from = r;
    if (!from) return;
    from.cells.shift();
    n--;
  }
}

/** Bubbles, rings, spray, drips and beads together over MAX_PARTS drop the oldest first. */
function trimParts(): void {
  let n = parts.length;
  for (const r of hosts.values()) n += r.drips.length + r.beads.length;
  if (n <= MAX_PARTS) return;
  const all: Array<{ born: number }> = [...parts];
  for (const r of hosts.values()) { all.push(...r.drips); all.push(...r.beads); }
  all.sort((a, b) => a.born - b.born);
  const gone = new Set<object>(all.slice(0, n - MAX_PARTS));
  const keep = <T extends object>(list: T[]) => { let k = 0; for (const x of list) if (!gone.has(x)) list[k++] = x; list.length = k; };
  keep(parts);
  for (const r of hosts.values()) { keep(r.drips); keep(r.beads); }
}

/**
 * Registers (or re-registers) a host's suds canvas. `density` is canvas px per CSS px; `ink` tints the lather and the dirty water.
 * The canvas holds the span of the box from `top` CSS px down for `canvas.height / density` px (the whole box when `top` is 0 and the
 * canvas is the box's size): a particle is drawn at its box position less `top`, and one outside the span is not drawn. A re-register,
 * for a new box, span or ink, keeps the particles in the air; the mass picture made for the old span, ink or density is let go and
 * made again on the next frame, so it is never drawn at the old offset or in the old tint.
 */
export function register(host: object, canvas: HTMLCanvasElement, box: Box, density: number, ink: string = DEFAULT_INK, top = 0): void {
  let tone = ink;
  try { rgbOf(ink); } catch { tone = DEFAULT_INK; }
  const old = hosts.get(host);
  /* A sheen drawn for another box width or density would be clipped or stretched on this one. */
  const same = old !== undefined && old.box.w === box.w && old.box.h === box.h && old.density === density;
  let wet = same ? old.wet : null;
  const h = canvas.height / density;
  if (same && wet && (old.top !== top || spanH(old) !== h)) {
    /* The span moved or changed size under a held sheen: it is made again for the new span and the old pixels are carried across at
       their page position (the old span's offset less the new one's), at the ratio of the two scales, so it neither jumps nor stretches. */
    const fresh = makeWet(box.w, h), sc = fresh.sc;
    fresh.cv.getContext('2d')!.drawImage(wet.cv, 0, (old.top - top) * sc, (wet.cv.width / wet.sc) * sc, (wet.cv.height / wet.sc) * sc);
    fresh.box = { x0: 0, y0: 0, x1: box.w, y1: h };
    wet = fresh;
  }
  const [r, g, b] = rgbOf(tone);
  /* Lather laid over ink takes a little of it: white with 18% of the ink. */
  const tint: [number, number, number] = [Math.round(255 * 0.82 + r * 0.18), Math.round(255 * 0.82 + g * 0.18), Math.round(255 * 0.82 + b * 0.18)];
  const picSame = old !== undefined && old.canvas === canvas && old.top === top && old.ink === tone && old.density === density && old.box.w === box.w && spanH(old) === h;
  if (old && !picSame) dropPic(old);
  hosts.set(host, {
    canvas, box, density, top, ink: tone, tint, wet, wetUntil: old?.wetUntil ?? 0, clear: old ? old.clear && old.canvas === canvas : false,
    cells: old?.cells ?? [], drips: old?.drips ?? [], beads: old?.beads ?? [], rnd: old?.rnd ?? null,
    pic: picSame ? old.pic : null, shown: picSame ? old.shown : null, turn: old?.turn ?? 0, due: !picSame || old.due,
  });
}

/** Drops the host's particles and never draws its canvas again. */
export function unregister(host: object): void {
  const reg = hosts.get(host);
  if (reg) dropPic(reg);
  hosts.delete(host);
  for (let i = parts.length - 1; i >= 0; i--) if (parts[i]!.host === host) parts.splice(i, 1);
}

/**
 * Strokes a line `width` wide into the host's wet sheen and keeps it wet `ms` more, unless it lies wholly outside the span (past the pad).
 * The sheen is the span's: a mark is made at its box position less `top`.
 */
function markWet(reg: Reg, from: Pt, to: Pt, width: number, t: number, ms: number): void {
  const sh = spanH(reg), lo = reg.top - SPAN_PAD, hi = reg.top + sh + SPAN_PAD;
  if ((from.y < lo && to.y < lo) || (from.y > hi && to.y > hi)) return;
  const [dr, dg, db] = sprites(reg.ink).tint.rgb;
  const left = reg.wet ? drying(reg, t) : 1;
  const wet = reg.wet ??= makeWet(reg.box.w, sh);
  const w = wet.cv.getContext('2d')!, sc = wet.sc;
  /* A sheen already drying keeps what has faded: the fade is laid into its pixels before the mark puts it back to full. */
  if (left < 1) {
    w.setTransform(1, 0, 0, 1, 0, 0);
    w.globalCompositeOperation = 'destination-out';
    w.fillStyle = `rgba(0,0,0,${1 - left})`;
    w.fillRect(0, 0, wet.cv.width, wet.cv.height);
    w.globalCompositeOperation = 'source-over';
  }
  w.setTransform(sc, 0, 0, sc, 0, -reg.top * sc);
  w.strokeStyle = `rgb(${dr},${dg},${db})`; w.lineCap = 'round'; w.lineWidth = width;
  w.beginPath(); w.moveTo(from.x, from.y); w.lineTo(to.x + 0.01, to.y); w.stroke();
  const m = width / 2 + 1, x0 = Math.min(from.x, to.x) - m, x1 = Math.max(from.x, to.x) + m, y0 = Math.min(from.y, to.y) - m - reg.top, y1 = Math.max(from.y, to.y) + m - reg.top;
  const b = wet.box;
  wet.box = b ? { x0: Math.min(b.x0, x0), y0: Math.min(b.y0, y0), x1: Math.max(b.x1, x1), y1: Math.max(b.y1, y1) } : { x0, y0, x1, y1 };
  reg.wetUntil = Math.max(reg.wetUntil, t + ms);
}

/**
 * What a wash throws up where the brush moved from `from` to `to`, in CSS px of the host's box. `rnd` is the generator the
 * effect hands over (its context's chance): the lather, bubbles and drips are placed by it and by nothing else.
 */
export function wash(host: object, from: Pt, to: Pt, overInk: boolean, rnd: () => number): void {
  const reg = hosts.get(host);
  if (!reg || motionReduced()) return;
  reg.rnd = rnd;
  /* Spawning follows the travel, but one call's is capped: a 20,000px jump is no more lather than a 400px one. */
  const t = now(), dist = Math.min(MAX_DIST, Math.hypot(to.x - from.x, to.y - from.y) || 4), r = BRUSH_PX / 2;
  const nb = Math.floor((BUBBLES * dist) / 16 + rnd());
  for (let i = 0; i < nb; i++) {
    const br = 2 + rnd() ** 2 * 9;
    parts.push({ kind: 'bubble', host, x: to.x + (rnd() - 0.5) * r * 1.4, y: to.y + (rnd() - 0.5) * r * 1.2, vx: (rnd() - 0.5) * 50, vy: -(14 + rnd() * 46), r: br, born: t, life: 0.9 + rnd() * 1.8, hue: (rnd() * 12) | 0, pop: rnd() < 0.65, ph: rnd() * 6, rnd });
  }
  /* The lather already there is pushed aside first, so the new lather is laid on the brush's edges and not pushed itself. */
  pushCells(reg.cells, from, to, BRUSH_PX, rnd);
  for (const c of layCells(from, to, BRUSH_PX, overInk, t, LATHER_S, rnd)) reg.cells.push(c);
  const water = layWater(from, to, BRUSH_PX, overInk, t, DRIPS, rnd);
  for (const d of water.drips) reg.drips.push(d);
  for (const b of water.beads) reg.beads.push(b);
  trimLather();
  trimParts();
  /* The wet sheen: the path just washed holds a film of dirty water that dries. */
  markWet(reg, from, to, BRUSH_PX * 0.92, t, WET_MS);
  start();
}

/** A small puff of suds at `at`, where ink is grabbed. */
export function puff(host: object, at: Pt, rnd: () => number): void {
  wash(host, { x: at.x - 6, y: at.y }, { x: at.x + 6, y: at.y }, true, rnd);
}

function popAt(host: object, x: number, y: number, r: number, t: number, rnd: () => number): void {
  parts.push({ kind: 'ring', host, x, y, r, born: t, life: 0.16 });
  const n = 4 + ((rnd() * 3) | 0);
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2, sp = 50 + rnd() * 90;
    parts.push({ kind: 'spray', host, x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, born: t, life: 0.22 + rnd() * 0.12 });
  }
}

/** One pass of the mass for a host: amounts, shading and the put, in that order and nothing held after (the buffers are the page's). */
function pass(reg: Reg, t: number): void {
  /* The mass's density in quarter steps: each density is a bubble tile made once and kept (bubbles.ts), and a host's
     density moves by a little with its span, so taken as it comes it would make a tile for every span a reader scrubs. */
  const md = slowMass ? 1 : Math.max(0.25, Math.round(Math.min(reg.density, MASS_DENSITY) * 4) / 4);
  /* The tile is made on first use, which is not the pass's cost to be judged. */
  const tile = bubbleTile(md);
  const timed = !judged, t0 = timed ? now() : 0;
  const clip = { x: 0, y: reg.top - SPAN_PAD, w: reg.box.w, h: spanH(reg) + 2 * SPAN_PAD };
  /* Only the cells that can reach the clip: lather far above and below it must not stretch the box it is shaded over. */
  const near = inSpan;
  near.length = 0;
  for (const c of reg.cells) if (c.y > clip.y - CELL_REACH && c.y < clip.y + clip.h + CELL_REACH) near.push(c);
  const am = amountsOf(near, t, clip);
  near.length = 0;
  const pic = am ? shadeMass(am, md, tile, { relief: RELIEF, lace: LACE, tint: reg.tint }) : null;
  /* Nothing the span can show: the picture is let go, and the turn goes on as it was. */
  if (!pic) { dropPic(reg); return; }
  const { width, height } = pic;
  if (!reg.pic) reg.pic = make(width, height);
  else if (reg.pic.width < width || reg.pic.height < height) { reg.pic.width = Math.max(reg.pic.width, width); reg.pic.height = Math.max(reg.pic.height, height); }
  const pg = reg.pic.getContext('2d')!, n = width * height * 4;
  const bytes = pic.data.length === n ? pic.data : pic.data.subarray(0, n);
  if (typeof ImageData === 'function') pg.putImageData(new ImageData(bytes as Uint8ClampedArray<ArrayBuffer>, width, height), 0, 0);
  else { const img = pg.createImageData(width, height); img.data.set(bytes); pg.putImageData(img, 0, 0); }
  reg.shown = { x: pic.x, y: pic.y, w: width, h: height, md };
  if (timed) {
    spent += now() - t0; samples++;
    if (samples >= MASS_SAMPLES) { judged = true; slowMass = spent / samples > MASS_BUDGET_MS; }
  }
}

/** How much of the sheen is left to draw at `t`: all of it until its last DRY_MS, then less, to none when it is let go. */
const drying = (reg: Reg, t: number) => Math.min(1, Math.max(0, (reg.wetUntil - t) / DRY_MS));

function drawHost(reg: Reg, mine: Part[], t: number, dt: number): void {
  const { canvas } = reg, g = canvas.getContext('2d')!;
  /* A dried sheen is let go: the canvas is not held, and the decay's 8-bit residue goes with it. */
  if (reg.wet && reg.wetUntil <= t) reg.wet = null;
  const wet = reg.wetUntil > t && reg.wet !== null;
  if (!reg.cells.length) { dropPic(reg); reg.due = true; }
  if (!mine.length && !wet && !reg.cells.length && !reg.drips.length && !reg.beads.length) {
    if (!reg.clear) { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, canvas.width, canvas.height); reg.clear = true; }
    return;
  }
  reg.clear = false;
  const s = sprites(reg.ink);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, canvas.width, canvas.height);
  g.setTransform(reg.density, 0, 0, reg.density, 0, -reg.top * reg.density);
  /* The span in box px, and a margin for what a sprite reaches past its anchor. */
  const lo = reg.top - SPAN_PAD, hi = reg.top + spanH(reg) + SPAN_PAD;
  if (wet) {
    const sh = reg.wet!, w = sh.cv.getContext('2d')!, sc = sh.sc, left = drying(reg, t);
    w.setTransform(1, 0, 0, 1, 0, 0);
    w.globalCompositeOperation = 'destination-out';
    /* The bench's fade for a sheen that drips also wet: slower than the old 0.6, so a drip's trail is seen before it dries. */
    w.fillStyle = `rgba(0,0,0,${1 - Math.exp(-dt / 0.9)})`;
    w.fillRect(0, 0, sh.cv.width, sh.cv.height);
    w.globalCompositeOperation = 'source-over';
    /* The film, thin, with a lit edge up and to the left and a shaded one down and to the right: the film less itself moved a px and a half. Only the box the wet marks take is worked on. */
    g.globalAlpha = 0.2 * left; g.drawImage(sh.cv, 0, reg.top, reg.box.w, spanH(reg));
    const wb = sh.box;
    if (wb) {
      const bx = Math.max(0, Math.floor(wb.x0 * sc) - 2), by = Math.max(0, Math.floor(wb.y0 * sc) - 2);
      const bw = Math.min(sh.cv.width, Math.ceil(wb.x1 * sc) + 2) - bx, bh = Math.min(sh.cv.height, Math.ceil(wb.y1 * sc) + 2) - by;
      if (bw > 0 && bh > 0) {
        sh.edge ??= make(sh.cv.width, sh.cv.height);
        const e = sh.edge.getContext('2d')!, off = 1.5 * sc;
        for (const [sx, col, al] of [[1, '#ffffff', 0.5], [-1, 'rgb(40,60,95)', 0.22]] as const) {
          e.setTransform(1, 0, 0, 1, 0, 0); e.globalCompositeOperation = 'source-over'; e.clearRect(bx, by, bw, bh); e.drawImage(sh.cv, bx, by, bw, bh, bx, by, bw, bh);
          e.globalCompositeOperation = 'destination-out'; e.drawImage(sh.cv, bx, by, bw, bh, bx + sx * off, by + sx * off, bw, bh);
          e.globalCompositeOperation = 'source-atop'; e.fillStyle = col; e.fillRect(bx, by, bw, bh);
          g.globalAlpha = al * left; g.drawImage(sh.edge, bx, by, bw, bh, bx / sc, by / sc + reg.top, bw / sc, bh / sc);
        }
      }
    }
    g.globalAlpha = 1;
  }
  /* The mass: on this host's own turn (its first frame, then every other), the rest of the frames the last picture is drawn again. */
  if (reg.cells.length) {
    if (reg.due) { reg.due = false; reg.turn = 0; }
    if ((reg.turn++ & 1) === 0) pass(reg, t);
  }
  if (reg.pic && reg.shown) {
    const { x, y, w, h, md } = reg.shown;
    g.drawImage(reg.pic, 0, 0, w, h, x / md, y / md, w / md, h / md);
  }
  for (const b of reg.beads) {
    if (b.y < lo || b.y > hi) continue;
    const k = (t - b.born) / 1000 / b.life, sz = 1 - sstep((k - 0.6) / 0.4) * 0.7;
    g.globalAlpha = Math.min(1, Math.max(0, (t - b.born) / 120)) * (1 - sstep((k - 0.8) / 0.2));
    g.drawImage(s.tint.water, b.x - b.r * sz, b.y - b.r * sz * 0.94, b.r * 2 * sz, b.r * 1.88 * sz);
  }
  for (const d of reg.drips) {
    if (d.y + d.r * 2 < lo || d.y - d.r * 2 > hi) continue;
    const k = (t - d.born) / 1000 / d.life, long = 1 + Math.min(0.5, d.v / 90);
    g.globalAlpha = 1 - sstep((k - 0.8) / 0.2);
    g.drawImage(s.tint.water, d.x - d.r / Math.sqrt(long), d.y - d.r * long, (d.r * 2) / Math.sqrt(long), d.r * 2 * long);
  }
  g.globalAlpha = 1;
  for (const p of mine) {
    if (p.y < lo || p.y > hi) continue;
    const age = Math.max(0, (t - p.born) / 1000), k = age / p.life;
    if (p.kind === 'bubble') {
      const a = Math.min(1, age * 10) * (p.pop ? 1 : 1 - Math.max(0, (k - 0.75) / 0.25));
      const spr = s.bubbles[(p.hue! + Math.floor(age * 7)) % 12]!;
      const rr = p.r! * (1 + 0.05 * Math.sin(age * 11 + p.ph!));
      g.globalAlpha = a;
      g.drawImage(spr, p.x - rr, p.y - rr * (1 - 0.04 * Math.sin(age * 9)), rr * 2, rr * 2);
      g.globalAlpha = 1;
    } else if (p.kind === 'ring') {
      const rr = p.r! * (1 + Math.min(1, k) * 0.7);
      g.strokeStyle = `rgba(40,60,95,${0.45 * (1 - Math.min(1, k))})`; g.lineWidth = 1;
      g.beginPath(); g.arc(p.x, p.y, rr, 0, Math.PI * 2); g.stroke();
    } else {
      g.fillStyle = `rgba(110,145,185,${0.75 * (1 - Math.min(1, k))})`;
      g.beginPath(); g.arc(p.x, p.y, 0.9, 0, Math.PI * 2); g.fill();
    }
  }
}

function step(t: number): void {
  const dt = Math.min(0.05, Math.max(0, (t - last) / 1000));
  last = t;
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i]!, age = (t - p.born) / 1000;
    if (age >= p.life) {
      parts.splice(i, 1);
      if (p.kind === 'bubble' && p.pop) popAt(p.host, p.x, p.y, p.r!, t, p.rnd!);
      continue;
    }
    if (p.kind === 'bubble') {
      p.vy! -= 9 * dt; p.vx! *= Math.exp(-dt * 1.5);
      p.x += (p.vx! + Math.sin(age * 5 + p.ph!) * 8) * dt; p.y += p.vy! * dt;
    } else if (p.kind === 'spray') {
      p.vy! += 260 * dt; p.x += p.vx! * dt; p.y += p.vy! * dt;
    }
  }
  for (const reg of hosts.values()) {
    moveCells(reg.cells, dt);
    let k = 0;
    for (const c of reg.cells) if ((t - c.born) / 1000 < c.life) reg.cells[k++] = c;
    reg.cells.length = k;
    /* A drip's run is wet: its trail goes into the sheen and keeps it wet 2.5s more. */
    for (const tr of stepWater(reg.drips, reg.beads, t, dt, reg.box.h, reg.rnd ?? (() => 0.5))) markWet(reg, tr.from, tr.to, tr.width, t, TRAIL_MS);
  }
  /* A pop adds a ring and spray and a stalled drip leaves a bead, so the cap is held again here. */
  trimParts();
  const by = new Map<object, Part[]>();
  for (const p of parts) { const l = by.get(p.host); if (l) l.push(p); else by.set(p.host, [p]); }
  /* One post's canvas that throws costs only that post its frame. */
  for (const [host, reg] of hosts) {
    try { drawHost(reg, by.get(host) ?? [], t, dt); } catch (err) { console.error(err); }
  }
}

const busy = (t: number) => parts.length > 0 || [...hosts.values()].some((r) => r.wetUntil > t || r.cells.length > 0 || r.drips.length > 0 || r.beads.length > 0);

/** A frame that throws never stops the loop: the next one is asked for first. The loop stops itself when nothing is left to draw. */
function frame(t: number): void {
  handle = requestAnimationFrame(frame);
  try { step(t); } catch (err) { console.error(err); }
  if (!busy(t)) { cancelAnimationFrame(handle); handle = null; }
}

function start(): void {
  if (handle !== null) return;
  last = now();
  handle = requestAnimationFrame(frame);
}

const total = (f: (r: Reg) => number) => { let n = 0; for (const r of hosts.values()) n += f(r); return n; };
/** For tests only: what the pool holds and whether the loop runs, and a way back to a fresh page. */
export const probe = {
  /** Everything the page holds: lather cells, drips, beads, bubbles, rings and spray. */
  size: () => parts.length + total((r) => r.cells.length + r.drips.length + r.beads.length),
  count: (kind: Kind): number => {
    if (kind === 'lather') return total((r) => r.cells.length);
    if (kind === 'drip') return total((r) => r.drips.length);
    if (kind === 'bead') return total((r) => r.beads.length);
    return parts.filter((p) => p.kind === kind).length;
  },
  running: () => handle !== null,
  /** How many hosts hold a sheen canvas, and how many tinted sprite sets are cached. */
  sheens: () => [...hosts.values()].filter((r) => r.wet !== null).length,
  tints: () => tinted.size,
  /** How many hosts hold a mass picture. */
  masses: () => [...hosts.values()].filter((r) => r.pic !== null).length,
  /** Whether the page has dropped the mass to density 1. */
  slow: () => slowMass,
  reset(): void {
    if (handle !== null) cancelAnimationFrame(handle);
    handle = null; parts.length = 0; tinted.clear();
    for (const r of hosts.values()) dropPic(r);
    hosts.clear();
    samples = 0; spent = 0; judged = false; slowMass = false;
  },
};
