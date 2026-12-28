/**
 * Graffiti's spray painter: the one place a wall's Acts are turned into paint (the canvas API, so `paint` does not run in Node), tested against a
 * click and thinned by the sponge (docs/plans/2026-11-27-graffiti-everywhere-design.md, sections 4 and 5; plan Task 7). The bench it follows for the
 * look is docs/research/2026-11-27-graffiti-everywhere/01-scrub-bench.html.
 *
 * **A group is a field.** Each group of each live draw is a grid of 2 px cells over the group's own bounds on this screen (never the whole box, so
 * the cost follows the paint and not the post), in px as `placeGroups` (engine/ui/cards/place.ts) puts the group here: its origin, and how many px a
 * unit of its is (an em of this screen's text, or the width of the image it is attached to, shrunk by the group's scale). A cell holds
 * - `core`, in tenths of a coat: each stroke lays `COATS.line` once on the cells its core covers (the cell center within the brush radius of its path),
 *   held to `COATS.most`;
 * - `halo` and `dot`, the strength of the mist and of the speckle there, which round dots in the cell stand on: the mist is dots of mixed sizes within `MIST.reach`
 *   radii of the path, the speckle dots out to 3.1 radii, both seeded by the stroke's own points, so every screen draws the same ones. Both thin as the core
 *   beside them does (a press takes from `halo` and `dot` as from the core), and are seen only where the core is clean.
 *
 * **The wet paint** (docs/plans/2026-12-13-graffiti-wet-paint-design.md, section 2). The cells above are what a press, a count and a hit are judged on and do not change. What a
 * screen sees is drawn from them at `RASTER` px a cell: at lay time each raster px keeps how far inside a line's edge it is (the greatest over the field's lines), so an
 * untouched line's edge is feathered over `FEATHER` px and smooth at any density, where paint the sponge has thinned is the cell's alpha, smoothed between cells. The cells'
 * coats are a height, heavier along a line's middle, lit from the top left (`LIGHT`) in color and written as pixels: no composite operation or blend mode. A stock or fat
 * stroke has drips (drips.ts) that hang from the core: drawn in the core pass at the alpha of the core at their root cell and gone when it is clean, in no cell, no coat and no
 * count. A stroke still being drawn (`GroupSrc.live`, a draft's) has none.
 *
 * **The sponge.** A press is a disc of radius `R = 2r` (`r` is `SPONGE_EM / 2` of the group's own ems as this screen shows them, `spongeOf`: a tag shrunk to fit has a smaller
 * sponge, so a press takes the same paint of it on every screen and by the server's count) taking `10 * per * (1 - d^2/R^2)^3` tenths from
 * the cell it is over: presses every third of `r` along a straight line take one coat under the center, the rule `takesOf` (engine/rules/surface.ts)
 * counts for the server. A press goes to the top group of the wall with paint under its center (wall order: a later draw over an earlier, a later group
 * over an earlier), and takes from that group alone; a press with no paint under its center goes to the top group in that order with paint within
 * the sponge radius of its center (`r`; for a legacy group, its own radius), and takes from that group alone, so a pass that runs beside the last
 * scraps still finishes them. A cell under `CLEAN` tenths is clean and is kept as 0. A legacy group's sponge is the old one: a disc of `SPONGE / 2`
 * of the box's width (`r`), as the server counts a draw of the old shape, and its presses are spaced by that, so the screen replays and predicts
 * what the server computes.
 *
 * **What a screen replays.** The saved washes are `{ cuts: [{ draw, group, presses }] }`, presses in the group's own units, replayed at the group's
 * placed scale: that is what keeps the fine edge. This visit's own presses follow, as `chunks`. A legacy wash (`{ strokes }`) is an instant cut, as it
 * was stored, of the legacy draws before it.
 *
 * **Composited as the bench does:** the mist of every group, then the cores in wall order. Thinned paint (any cell a press touched) is drawn at
 * `CORE_ALPHA * min(1, 0.35 + 0.65 * (coats - 1.2) / 10)`, coats in tenths.
 *
 * **Cached.** A field keeps a bitmap of its halo pass and of its core pass, drawn again only after a press, a cut or a growth changed the field (`Field.rasters` counts the
 * draws), and then only the cells that changed and those around them (a cut: all), so a frame of a scrub or a Hold costs the cells it pressed and the compositing of the rest. A wall built over the one before it (`Wall.of`'s last
 * argument) keeps each field whose inputs, placement and washes are the same, bitmaps and all.
 *
 * **Sprayed on** (docs/plans/2026-12-23-graffiti-spray-on-plan.md, Task 1). `shown` gives the share of a draw's path that is on. A group part way on is the whole group's field (its grid, its
 * placement and its grain) with less laid in it, so nothing that is on ever moves or changes: the mist and the speckle are the whole strokes' dots, those past the path's end left out. It
 * has no drips until its draw is whole. A frame costs what it adds: the wall built over the one before grows that field (`Field.grow`), laying only the new length of path and drawing
 * only the cells it changed, until the drips that make it whole. A field with a wash or a press on it is laid again instead.
 *
 * **Legacy.** A draw of the old shape (`{ strokes }`, in shares of the box with an aspect) is one group at its shares, its strokes at their old widths
 * (`CAPS`), laid as a 2-coat group; its units are shares of the box.
 */
import type { Attachment } from '../../../../engine/rules/anchor.ts';
import { placeGroups, type Measured, type PlaceGroup } from '../../../../engine/ui/cards/place.ts';
import { CANS, CAPS, CAPS_EM, COATS, SPONGE, SPONGE_EM } from '../graffiti.ts';
import { sprayedTo } from './arrival.ts';
import { MAX_CANVAS_PX, MAX_DPR } from '../whoops/paint.ts';
import { ROW_PX } from '../whoops/scrub.ts';
import { mulberry32 } from '../whoops/splat.ts';
import { dripsOf, seedOf } from './drips.ts';

/** The least a wall needs of an Act: its kind, its payload and, for a draw, its id and where its groups are attached in the post as it is now. */
export interface WallAct {
  readonly kind: string;
  readonly payload: unknown;
  readonly id?: string;
  readonly places?: readonly { readonly grp: number; readonly place: Attachment | null }[];
}
export interface Box { readonly w: number; readonly h: number }
type Pt = readonly [number, number];

/**
 * The mist: round dots of mixed sizes around a line, most of them fine and within `reach` radii of the path. A dot is at most `alpha` and is scaled by the strength
 * of the cell it lies in (`near` of `COATS.line` beside the line, `far` at `reach`), so a pass of the sponge, which takes a coat or so a pass, thins it and two clear it.
 * `perPx2` dots to a px of the ring they lie in, at most `most` to a stroke; a dot's radius runs over `dot` px.
 */
const MIST = { reach: 1.9, alpha: 0.75, near: 0.8, far: 0.5, perPx2: 0.05, most: 1200, dot: [0.35, 1.85] } as const;
const CORE_ALPHA = 0.92, SPECKLE_ALPHA = 0.5, SPECKLE_RADIUS = 1;
/** The speckle's places: from 1.9 to 3.1 core radii out, along a direction within 45 degrees of the path's normal (so out to 3.1 / cos 45). */
const SPECKLE_FAR = { from: MIST.reach, span: 1.2, tilt: Math.PI / 4 } as const;
const SPECKLE_DENSITY = 4000;
const MOST_SPECKLES = 400;
/** The width in ems of the box a speckle's density was set in (988 px at 15 px), so a tag has the same count whatever the screen. */
const DENSITY_EMS = 65.9;
/** A cell's side in px. */
const CELL = 2;
/**
 * Raster px to a cell, across and down, for a field's two bitmaps: 2 is one CSS px. A field whose bitmap would pass `RASTER_AREA` raster px falls back to 1 (a cell, as
 * before). Memory to a cell, today: the cells' arrays (`core`, `halo`, `dot` at 4 bytes each, two colors and `touched`) are 15 bytes and two 1 px bitmaps 8, 23. At
 * `RASTER` they are the same 15, the `rim` byte, the `edge` (1 byte a raster px, 4), and two bitmaps at 4 px, 32: 52, which is 2.3 times today's. A wall of 120 groups is
 * then at most 2.3 times what it took, whatever the sizes of its fields, and past the threshold (a 512 by 512 px field, 3.4 MiB at `RASTER`) a field is today's plus the
 * edge: 1.2 times. The threshold is what bounds the memory in absolute terms: 120 groups of fields of that size hold 407 MiB, against today's 180 MiB.
 */
export const RASTER = 2;
export const RASTER_AREA = 262_144;
/** How far a line's edge is feathered, px: a raster px whose center is `FEATHER / 2` inside the edge is solid, the same outside is bare. */
const FEATHER = 1.5;
/** How far past its edge a line's depth is kept, px: where a raster px is bare, and so the cells beyond a line's cells that its edge still reaches (the rim). */
const FEATHER_OUT = 0.75;
/** The light on a line: at most this much toward white where its height faces the top left, away from it (toward black) where it faces away, and a sheen of white where it is highest. */
const LIGHT = { toward: 0.34, away: 0.3, sheen: 0.07 } as const;
/** A drip is this much heavier than the line it runs from, in coats of height. */
const DRIP_HEIGHT = 1;
/** An alpha at or below this is bare: 1/255 of a channel is the least a pixel can show, so nothing below it is drawn or counted as paint. */
const BARE = 0.004;
/** A line's height is its coats over `COATS.line` times `DOME_EDGE` at its edge, up to `DOME_EDGE + DOME_RISE` along its middle, so a line is heavier mid-stroke than at its rim. */
const DOME_EDGE = 0.75, DOME_RISE = 0.5;
/** A drip's run is `DRIP_ROOT` of its radius at the root, narrowing by `DRIP_TAPER` of it by the foot, so it thins as it falls. */
const DRIP_ROOT = 1.1, DRIP_TAPER = 0.3;
/** How much of the height's slope the light takes, before it is clamped to a full light: sets how clear a line's lit and shaded edges are. */
const LIGHT_GAIN = 0.9;
/** The height (in coats) above which paint takes the sheen: near the top of a single line's dome (DOME_EDGE + DOME_RISE at its middle), so a fat line's middle shines a little and the thicker paint of crossings and drips more. */
const SHEEN_FROM = 1.12;
/** A cell holding less than this many tenths of a coat is clean. */
export const CLEAN = 1.2;
/** How far past a core's radius paint can lie: the speckle's farthest dot, in core radii. */
const REACHES = (SPECKLE_FAR.from + SPECKLE_FAR.span) / Math.cos(SPECKLE_FAR.tilt);
/** What one press takes under its center, in tenths, once the profile is `(1 - d^2/R^2)^3`: `10 * (r / 3) / (2r * 32 / 35)`. */
const PRESS_TENTHS = (10 * 35) / (6 * 32);
/** How many presses to a sponge radius's travel. */
const PRESSES_PER_RADIUS = 3;
/** The least distance between two presses of a pass, px, whatever the sponge's size: a pass over a group shown at next to no size still ends, and soon. */
const LEAST_STEP = 1;
/** The old sponge's width, as a share of the box, which a legacy wash cut at. */
const OLD_SPONGE = 0.06;

const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const validBox = (box: Box) => box.w > 0 && box.h > 0 && finite(box.w) && finite(box.h);
const record = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const round = (digits: number) => (n: number) => Math.round(n * 10 ** digits) / 10 ** digits;

/** The density a wall is drawn at: at most MAX_DPR and what `density` asks, and low enough that the canvas stays within MAX_CANVAS_PX. */
export function wallDensity(box: Box, density: number): number {
  const area = box.w * box.h;
  let q = Math.min(MAX_DPR, density, area > 0 ? Math.sqrt(MAX_CANVAS_PX / area) : MAX_DPR);
  while (q > 0 && Math.ceil(box.w * q) * Math.ceil(box.h * q) > MAX_CANVAS_PX) q *= 0.9999;
  return q;
}

/* ------------------------------------------------------------------- what a wall holds ---- */

interface SrcStroke { readonly can: string; readonly cap: string; readonly aspect?: number; readonly points: readonly Pt[] }
/** A group of a live draw, as its Act gives it: what it is attached to now, its strokes in its own units, and the box it was drawn in. */
export interface GroupSrc {
  /** The draw's Act id, '' for a drawing with none (a draft). */
  readonly draw: string;
  /** Which draw of the wall it is, in order: the drawing key placement nudges within. */
  readonly act: number;
  /** The group's place in its draw. */
  readonly index: number;
  readonly legacy: boolean;
  readonly at: Pt;
  /** Where the group is attached in the post as it is now: the Act's `places` when it has them, else what it was drawn on; a box where it has fallen. */
  readonly anchor: Attachment;
  readonly unit: 'em' | 'image';
  readonly em?: number;
  readonly strokes: readonly SrcStroke[];
  /** The drawer's box in ems (a legacy group: its shares). */
  readonly frame: Box;
  /** The group is the stroke the pointer is still drawing, in a draft (a draw with no id): it is laid with no drips. */
  readonly live?: boolean;
}

/** The name a group's mark carries, so a screen finds it again after layout. */
export const markKey = (g: { readonly act: number; readonly index: number }): string => `${g.act}.${g.index}`;

const isCan = (v: unknown): v is keyof typeof CANS => typeof v === 'string' && Object.hasOwn(CANS, v);
const isCap = (v: unknown): v is keyof typeof CAPS_EM => typeof v === 'string' && Object.hasOwn(CAPS_EM, v);
const pointsOf = (list: unknown): Pt[] | null => {
  if (!Array.isArray(list) || list.length < 1) return null;
  const out: Pt[] = [];
  for (const p of list) { if (!Array.isArray(p) || p.length !== 2 || !finite(p[0]) || !finite(p[1])) return null; out.push([p[0], p[1]]); }
  return out;
};

/** The groups of the live draws of `acts`, in wall order (the draws as they stand, each one's groups in order). A malformed group or stroke is left out. */
export function groupsOf(acts: readonly WallAct[]): GroupSrc[] {
  const out: GroupSrc[] = [];
  acts.forEach((a, act) => {
    if (a.kind !== 'draw' || !record(a.payload)) return;
    const p = a.payload;
    const draw = a.id ?? '';
    if (Array.isArray(p.groups) && record(p.box) && finite(p.box.w) && finite(p.box.h) && p.box.w > 0 && p.box.h > 0) {
      const frame = { w: p.box.w, h: p.box.h };
      (p.groups as unknown[]).forEach((raw, index) => {
        if (!record(raw) || !Array.isArray(raw.at) || raw.at.length !== 2 || !finite(raw.at[0]) || !finite(raw.at[1]) || !record(raw.anchor) || typeof raw.anchor.kind !== 'string') return;
        const unit = raw.unit === 'image' ? 'image' : 'em';
        const strokes: SrcStroke[] = [];
        for (const s of Array.isArray(raw.strokes) ? raw.strokes : []) {
          if (!record(s) || !isCan(s.can) || !isCap(s.cap)) continue;
          const points = pointsOf(s.points);
          if (points) strokes.push({ can: s.can, cap: s.cap, points });
        }
        if (strokes.length === 0) return;
        let anchor = raw.anchor as unknown as Attachment;
        if (a.places) anchor = a.places.find((e) => e.grp === index)?.place ?? { kind: 'box' };
        /* Only a draft says it is live: a draw that is on the wall is never one, whatever its payload holds. */
        const live = draw === '' && raw.live === true;
        out.push({ draw, act, index, legacy: false, at: [raw.at[0], raw.at[1]], anchor, unit, ...(unit === 'image' && finite(raw.em) ? { em: raw.em } : {}), strokes, frame, ...(live ? { live } : {}) });
      });
    } else if (Array.isArray(p.strokes)) {
      const strokes: SrcStroke[] = [];
      for (const s of p.strokes as unknown[]) {
        if (!record(s) || !isCan(s.can) || !isCap(s.cap) || !finite(s.aspect) || !(s.aspect > 0)) continue;
        const points = pointsOf(s.points);
        if (points) strokes.push({ can: s.can, cap: s.cap, aspect: s.aspect, points });
      }
      if (strokes.length > 0) out.push({ draw, act, index: 0, legacy: true, at: [0, 0], anchor: { kind: 'box' }, unit: 'em', strokes, frame: { w: 1, h: 1 } });
    }
  });
  return out;
}

/** A press as the wash keeps it: the draw it is on, its group, and its place in the group's own units (ems to a hundredth, image widths and shares to a ten-thousandth). */
export interface Press { readonly draw: string; readonly group: number; readonly u: number; readonly v: number }
/** This visit's presses on one group, in its units: replayed after the saved washes. */
export interface Chunk { readonly draw: string; readonly group: number; readonly presses: readonly (readonly [number, number])[] }
/** A sponge pass under way: where the last press went, and how far past it the next one is. */
export interface Walker { last: Pt | null; left: number }

/** What a wall is drawn against on this screen. `measured` finds where a group's attachment is: a text mark's left and line top, or an image's rect, in px of the box. */
export interface Layout {
  readonly box: Box;
  /** The size of the post's text, px. */
  readonly emPx: number;
  readonly measured?: (g: GroupSrc) => Measured | null;
}

/** A stroke in px of this screen: its points in real px, its brush radius across (down it is `r * k`, which is `r` but for a legacy draw's ellipse). */
interface PxStroke { readonly pts: readonly (readonly [number, number])[]; readonly r: number; readonly k: number; readonly ci: number; readonly seed: number; readonly lengthEms: number; readonly widthEms: number; readonly shares: boolean }

const rgbOf = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];

/** Where a group is on this screen: its origin, how much placement shrank it, and the px of one of its units before that. */
interface Spot { readonly x: number; readonly y: number; readonly scale: number; readonly unitPx: number }

/** A drip on this screen, in px: where it hangs from, how far it falls, its radius and its bulb's, the cell it hangs from (-1 outside the field) and its stroke's color. */
export interface PxDrip { readonly x: number; readonly y: number; readonly length: number; readonly r: number; readonly bulb: number; readonly ci: number; readonly root: number }

/** The bitmaps' working space, shared by every field (a raster is one at a time): grown to what a pass needs, and not kept for a field that is larger than `SCRATCH_KEEP` raster px. */
interface Scratch { readonly a: Float32Array; readonly h: Float32Array; readonly c: Uint8Array; readonly rgba: Uint8ClampedArray }
const SCRATCH_KEEP = 4 * RASTER_AREA;
let shared: Scratch | null = null;
const makeScratch = (n: number): Scratch => ({ a: new Float32Array(n), h: new Float32Array(n), c: new Uint8Array(n), rgba: new Uint8ClampedArray(n * 4) });
function scratch(n: number): Scratch {
  if (n > SCRATCH_KEEP) return makeScratch(n);
  if (!shared || shared.a.length < n) shared = makeScratch(n);
  return shared;
}
const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** A block of cells of a field: the first and last across, the first and last down. */
type Rect = [number, number, number, number];

/** How many numbers a dot takes in a field's list: its place (x, y), radius and alpha, whether it is speckle, its color and the cell it lies in. */
const DOT = 7;

/** How much of a group of a draw still going on is laid (`sprayedTo`'s strokes for it): the whole strokes are the group's own objects, and the one the path ends in is a shorter copy. */
type On = readonly SrcStroke[];

/** A dot waiting for its stroke's path to reach it: how far along the path (px), the strength it gives its cell, and its `DOT` numbers. */
const PENDING = 2 + DOT;

/** The stroke the path is in: how many points of it are laid and the last of them, how far along it that is, the cells it has coated, and its dots. */
interface Tip { n: number; last: readonly [number, number]; upto: number; readonly mask: Uint8Array; readonly cells: Rect; readonly pending: readonly number[] }

/** What a field still going on keeps to be grown: its strokes whole, in px, how many are wholly laid, the one the path is in, and the drips the group will have. */
interface Growing { readonly strokes: readonly PxStroke[]; readonly hung: readonly Omit<PxDrip, 'root'>[]; readonly pxOf: (p: Pt) => [number, number]; done: number; tip: Tip | null }

const lengthPx = (pts: readonly (readonly [number, number])[], k: number): number => pts.reduce((sum, p, i) => (i === 0 ? 0 : sum + Math.hypot(p[0] - pts[i - 1]![0], (p[1] - pts[i - 1]![1]) / k)), 0);

/** The cells holding all of `a` and `b`; either may be none. */
const union = (a: Rect | null, b: Rect | null): Rect | null => (!a ? b : !b ? a : [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);

/** A bitmap is brought up to date by tiles this many cells square: what changed may be far apart (the drips of a finished drawing), and only where it changed is drawn. */
const TILE = 16;

/** One group's grid: coats, mist and speckle over the group's own bounds on this screen, and the edge of its lines at `rs` raster px to a cell. */
export class Field {
  /** Where the group's origin is on this screen, and how many px a unit of its is across and down. */
  readonly ox: number; readonly oy: number; readonly sx: number; readonly sy: number;
  /** How much placement shrank it (1 for a group that fits). */
  readonly scale: number;
  /** The sponge's radius on it, px (`spongeOf`). */
  readonly sponge: number;
  readonly draw: string; readonly group: number; readonly act: number; readonly legacy: boolean;
  /** The decimals a press in its units is kept to. */
  readonly keep: (n: number) => number;
  /** The cells' grid: the first cell's index across and down (a cell is `CELL` px), and its size. */
  readonly cx0: number; readonly cy0: number; readonly gw: number; readonly gh: number;
  readonly core: Float32Array; readonly halo: Float32Array; readonly dot: Float32Array;
  readonly coreColor: Uint8Array; readonly touched: Uint8Array;
  readonly palette: [number, number, number][] = [];
  /** Raster px to a cell, across and down, in both bitmaps: `RASTER`, or 1 for a field over `RASTER_AREA`. */
  readonly rs: number;
  /** How far inside a line's edge each raster px is (the greatest over the field's lines), as a byte: 0 is none, 1 `FEATHER_OUT` px outside the edge, 255 `depthMax` px inside it. */
  private readonly edge: Uint8Array;
  private readonly depthMax: number;
  /** A cell no line's core covers that a line's edge still reaches: the fringe, drawn as the strongest core beside it is. */
  private readonly rim: Uint8Array;
  /** The mist's and the speckle's dots, `DOT` numbers each: the used part of `store`, which grows ahead of them. */
  private dots = new Float32Array(0);
  private store = new Float32Array(0);
  private dotCount = 0;
  /** The drips of the field's stock and fat lines: decoration, in no cell and no count. None while the field's draw is going on. */
  drips: readonly PxDrip[] = [];
  /** What it takes to grow the field, while its draw is going on; null once it is whole. */
  private growing: Growing | null = null;
  /** How many times a pass of this field was drawn into its bitmap: a repaint with nothing pressed adds none. */
  rasters = 0;
  /** What was done to the field since it was laid, as `Wall.of` would replay it: a press is `[0, x, y, radius]`, a legacy cut `[1, k, rw, margin, n, ...x, y]`. */
  readonly log: number[] = [];
  private readonly sprites: (HTMLCanvasElement | null)[] = [null, null];
  private readonly stale = [true, true];
  private readonly drawn = [false, false];
  /** What each pass's bitmap is behind by: the tiles holding the cells changed since it was drawn, and those around them its smoothing reaches, or all of it. */
  private readonly behind: ('all' | Set<number>)[] = ['all', 'all'];

  /** Where a group's origin is on this screen, and how many px a unit of it is across and down. */
  static frameOf(src: GroupSrc, spot: Spot, box: Box): { ox: number; oy: number; sx: number; sy: number } {
    return src.legacy ? { ox: 0, oy: 0, sx: box.w, sy: box.h } : { ox: spot.x, oy: spot.y, sx: spot.unitPx * spot.scale, sy: spot.unitPx * spot.scale };
  }

  /** `on` is what of the group is laid, where its draw is still going on: everything else here (bounds, palette, grain) is the whole group's. */
  constructor(src: GroupSrc, spot: Spot, private readonly layout: Layout, on?: On, dry = on !== undefined, readonly base: string | null = null) {
    const { box } = layout;
    this.draw = src.draw; this.group = src.index; this.act = src.act; this.legacy = src.legacy; this.scale = spot.scale;
    ({ ox: this.ox, oy: this.oy, sx: this.sx, sy: this.sy } = Field.frameOf(src, spot, box));
    this.sponge = spongeOf(src, this.sx, box);
    this.keep = src.legacy || src.unit !== 'em' ? round(4) : round(2);
    const em = src.unit === 'image' ? src.em ?? 1 : 1;
    const strokes: PxStroke[] = [];
    const pxOf = ([x, y]: Pt): [number, number] => (src.legacy ? [x * box.w, y * box.h] : [this.ox + x * this.sx, this.oy + y * this.sy]);
    const hung: Omit<PxDrip, 'root'>[] = [];
    for (const s of src.strokes) {
      if (!isCan(s.can) || !isCap(s.cap)) continue;
      const rgb = rgbOf(CANS[s.can]);
      let ci = this.palette.findIndex((c) => c[0] === rgb[0] && c[1] === rgb[1] && c[2] === rgb[2]);
      if (ci < 0) { this.palette.push(rgb); ci = this.palette.length - 1; }
      if (src.legacy) {
        const k = (s.aspect! * box.h) / box.w;
        const pts = s.points.map(pxOf);
        strokes.push({ pts, r: (CAPS[s.cap] * box.w) / 2, k, ci, seed: seedOf(s.points, 10_000), lengthEms: 0, widthEms: 0, shares: true });
        /* A drip is drawn in the units of the box's width across and down, with the drawer's aspect, so the same ones fall on every screen; down it is then the brush's `k`. */
        const wide = s.points.map(([x, y]): Pt => [x, y / s.aspect!]);
        for (const d of dripsOf(wide, s.cap, CAPS[s.cap] / CAPS_EM[s.cap])) hung.push({ x: d.x * box.w, y: d.y * k * box.w, length: d.length * k * box.w, r: d.r * box.w, bulb: d.bulb * box.w, ci });
      } else {
        const pts = s.points.map(pxOf);
        let length = 0;
        for (let i = 1; i < s.points.length; i++) length += Math.hypot(s.points[i]![0] - s.points[i - 1]![0], s.points[i]![1] - s.points[i - 1]![1]);
        strokes.push({ pts, r: (CAPS_EM[s.cap] / 2 / em) * this.sx, k: 1, ci, seed: seedOf(s.points, 100), lengthEms: length * em, widthEms: CAPS_EM[s.cap], shares: false });
        /* The stroke still being drawn (a draft's `live`) runs when it is lifted, not before. */
        if (!src.live) for (const d of dripsOf(s.points, s.cap, 1 / em)) hung.push({ x: this.ox + d.x * this.sx, y: this.oy + d.y * this.sy, length: d.length * this.sy, r: d.r * this.sx, bulb: d.bulb * this.sx, ci });
      }
    }
    /* The cells the paint can reach, held to the box: the speckle's farthest dot, and the foot of each drip. */
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const s of strokes) {
      const reach = s.r * REACHES + 1;
      for (const [x, y] of s.pts) { x0 = Math.min(x0, x - reach); x1 = Math.max(x1, x + reach); y0 = Math.min(y0, y - reach * s.k); y1 = Math.max(y1, y + reach * s.k); }
    }
    for (const d of hung) { x0 = Math.min(x0, d.x - d.bulb - 2); x1 = Math.max(x1, d.x + d.bulb + 2); y0 = Math.min(y0, d.y - d.r - 2); y1 = Math.max(y1, d.y + d.length + 2); }
    if (x0 === Infinity) [x0, y0, x1, y1] = [0, 0, -1, -1];
    this.cx0 = Math.max(0, Math.floor(x0 / CELL)); this.cy0 = Math.max(0, Math.floor(y0 / CELL));
    const cx1 = Math.min(Math.ceil(box.w / CELL) - 1, Math.ceil(x1 / CELL)), cy1 = Math.min(Math.ceil(box.h / CELL) - 1, Math.ceil(y1 / CELL));
    this.gw = Math.max(0, cx1 - this.cx0 + 1); this.gh = Math.max(0, cy1 - this.cy0 + 1);
    const n = this.gw * this.gh;
    this.rs = n * RASTER * RASTER > RASTER_AREA ? 1 : RASTER;
    this.core = new Float32Array(n); this.halo = new Float32Array(n); this.dot = new Float32Array(n);
    this.coreColor = new Uint8Array(n); this.touched = new Uint8Array(n); this.rim = new Uint8Array(n);
    this.edge = new Uint8Array(n * this.rs * this.rs);
    this.depthMax = Math.max(0.5, ...strokes.map((s) => s.r));
    this.growing = { strokes, hung, pxOf, done: 0, tip: null };
    this.grow(src, on, dry);
  }

  /**
   * Whether `on` is a later place on the path than the field is at, so that it can be grown to it: the field is still going on, nothing was pressed or washed on it,
   * and every stroke, or part of one, that it has is in `on`.
   */
  canGrow(src: GroupSrc, on: On | undefined): boolean {
    const g = this.growing;
    if (!g || this.log.length > 0) return false;
    const upTo = on ? on.length : src.strokes.length;
    const part = on !== undefined && upTo > 0 && on[upTo - 1] !== src.strokes[upTo - 1];
    if (upTo < g.done || (part && upTo === g.done)) return false;
    if (!g.tip) return true;
    if (upTo === g.done) return false;
    return !(part && upTo === g.done + 1 && lengthPx(on![g.done]!.points.map(g.pxOf), g.strokes[g.done]!.k) < g.tip.upto - 1e-6);
  }

  /** Lays what `on` has past what the field holds (all of it for none), and, where the draw is whole (`dry` false), the drips; only the cells that changed are drawn again. */
  grow(src: GroupSrc, on: On | undefined, dry: boolean): void {
    const g = this.growing!;
    let changed: Rect | null = null;
    const upTo = on ? on.length : src.strokes.length;
    while (this.gw * this.gh > 0 && g.done < upTo) {
      const i = g.done, whole = g.strokes[i]!;
      const part = on !== undefined && on[i] !== src.strokes[i];
      const pts = part ? on[i]!.points.map(g.pxOf) : whole.pts;
      const tip = (g.tip ??= this.start(whole));
      /* The path already laid ends at the tip, which lies on the segment to the next point: from there on. */
      const run = tip.n === 0 ? pts : [tip.last, ...pts.slice(tip.n - 1)];
      changed = union(changed, this.lay(whole, run, tip));
      const upto = part ? lengthPx(pts, whole.k) : Infinity;
      changed = union(changed, this.sprinkle(tip, upto));
      if (part) { tip.n = pts.length; tip.last = pts.at(-1)!; tip.upto = upto; break; }
      g.tip = null;
      g.done += 1;
    }
    this.dots = this.store.subarray(0, this.dotCount);
    /* The fringe: a cell with no core that some line's edge still reaches. */
    if (changed) {
      const per = this.rs * this.rs, row = this.gw * this.rs;
      for (let cy = changed[1]; cy <= changed[3]; cy++) for (let cx = changed[0]; cx <= changed[2]; cx++) {
        const i = cy * this.gw + cx;
        this.rim[i] = 0;
        if (this.core[i]! >= CLEAN) continue;
        const gx = cx * this.rs, gy = cy * this.rs;
        for (let k = 0; k < per; k++) if (this.edge[(gy + Math.floor(k / this.rs)) * row + gx + (k % this.rs)]! > 0) { this.rim[i] = 1; break; }
      }
    }
    if (!dry) {
      /* A drip hangs from the inked cell nearest its root point (a group placement shrank to a few px may have none under it); one with no paint near is dropped. */
      this.drips = g.hung.flatMap((d) => { const root = this.rootOf(d.x, d.y); return root < 0 ? [] : [{ ...d, root }]; });
      /* One by one: drips are far apart. */
      for (const d of this.drips) { const hung = this.cellsOf(d.x - d.bulb - 2, d.y - d.r - 2, d.x + d.bulb + 2, d.y + d.length + 2); if (hung) this.behindBy(hung, CORES); }
      this.growing = null;
      this.store = this.store.slice(0, this.dotCount);
      this.dots = this.store;
    }
    if (changed) this.behindBy(changed);
  }

  /** The cells of the field under a px box, or none. */
  private cellsOf(x0: number, y0: number, x1: number, y1: number): Rect | null {
    const r: Rect = [Math.max(0, Math.floor(x0 / CELL) - this.cx0), Math.max(0, Math.floor(y0 / CELL) - this.cy0), Math.min(this.gw - 1, Math.floor(x1 / CELL) - this.cx0), Math.min(this.gh - 1, Math.floor(y1 / CELL) - this.cy0)];
    return r[0] <= r[2] && r[1] <= r[3] ? r : null;
  }

  /** Whether its draw is still going on. */
  get isGrowing(): boolean { return this.growing !== null; }

  /** How many cells the field holds. */
  get cells(): number { return this.gw * this.gh; }

  /** The index of the cell holding the px point, or -1 outside the field. */
  private at(x: number, y: number): number {
    const cx = Math.floor(x / CELL) - this.cx0, cy = Math.floor(y / CELL) - this.cy0;
    return cx < 0 || cy < 0 || cx >= this.gw || cy >= this.gh ? -1 : cy * this.gw + cx;
  }

  /** The inked cell nearest the px point among the 3 by 3 cells around its own, else among the 5 by 5, or -1 for none. */
  private rootOf(x: number, y: number): number {
    const cx = Math.floor(x / CELL) - this.cx0, cy = Math.floor(y / CELL) - this.cy0;
    for (const reach of [1, 2]) {
      let best = -1, nearest = Infinity;
      for (let ny = cy - reach; ny <= cy + reach; ny++) for (let nx = cx - reach; nx <= cx + reach; nx++) {
        if (nx < 0 || ny < 0 || nx >= this.gw || ny >= this.gh) continue;
        const i = ny * this.gw + nx, d = Math.hypot((nx + this.cx0 + 0.5) * CELL - x, (ny + this.cy0 + 0.5) * CELL - y);
        if (this.core[i]! >= CLEAN && d < nearest) { nearest = d; best = i; }
      }
      if (best >= 0) return best;
    }
    return -1;
  }

  /** The tenths of a coat the core holds at a px point (0 where clean or outside). */
  coatsAt(x: number, y: number): number { const i = this.at(x, y); return i < 0 ? 0 : Math.round(this.core[i]! * 100) / 100; }
  /** Whether the point is inked: the core holds `CLEAN` tenths or more there. */
  inked(x: number, y: number): boolean { const i = this.at(x, y); return i >= 0 && this.core[i]! >= CLEAN; }
  /** Whether any cell is inked. */
  inkedAny(): boolean { for (const v of this.core) if (v >= CLEAN) return true; return false; }
  /** Whether an inked cell lies within `r` px of the point. */
  inkedNear(x: number, y: number, r: number): boolean {
    const x0 = Math.max(this.cx0, Math.floor((x - r) / CELL)), x1 = Math.min(this.cx0 + this.gw - 1, Math.floor((x + r) / CELL));
    const y0 = Math.max(this.cy0, Math.floor((y - r) / CELL)), y1 = Math.min(this.cy0 + this.gh - 1, Math.floor((y + r) / CELL));
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
      if (this.core[(cy - this.cy0) * this.gw + cx - this.cx0]! < CLEAN) continue;
      if (Math.hypot((cx + 0.5) * CELL - x, (cy + 0.5) * CELL - y) <= r) return true;
    }
    return false;
  }
  /** The px extent across of the inked cells in a band of rows (px, top to bottom), or null. */
  spanOf(top: number, bottom: number): [number, number] | null {
    const y0 = Math.max(this.cy0, Math.floor(top / CELL)), y1 = Math.min(this.cy0 + this.gh - 1, Math.floor(bottom / CELL));
    let lo = Infinity, hi = -Infinity;
    for (let cy = y0; cy <= y1; cy++) for (let cx = 0; cx < this.gw; cx++) {
      if (this.core[(cy - this.cy0) * this.gw + cx]! < CLEAN) continue;
      lo = Math.min(lo, (cx + this.cx0) * CELL); hi = Math.max(hi, (cx + this.cx0 + 1) * CELL);
    }
    return lo <= hi ? [lo, hi] : null;
  }

  /** Takes up a stroke: the cells its core can cover, and the dots of its whole path, each waiting for the path to reach it. */
  private start(s: PxStroke): Tip {
    const { pts, r, k } = s;
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const cells: Rect = [Math.max(this.cx0, Math.floor((Math.min(...xs) - r) / CELL)), Math.max(this.cy0, Math.floor((Math.min(...ys) - r * k) / CELL)),
      Math.min(this.cx0 + this.gw - 1, Math.ceil((Math.max(...xs) + r) / CELL)), Math.min(this.cy0 + this.gh - 1, Math.ceil((Math.max(...ys) + r * k) / CELL))];
    /* The dots are from the stroke's own seed and whole length, so a dot never moves as the line goes on. */
    const pending: number[] = [];
    this.mist(s, pending);
    this.speckle(s, pending);
    return { n: 0, last: pts[0]!, upto: -Infinity, mask: new Uint8Array(Math.max(0, cells[2] - cells[0] + 1) * Math.max(0, cells[3] - cells[1] + 1)), cells, pending };
  }

  /** Lays a length of a stroke: the cells its core newly covers take `COATS.line` tenths, once for the stroke, and its edge is kept at the raster's px. Says which cells it reached. */
  private lay(s: PxStroke, pts: PxStroke['pts'], tip: Tip): Rect | null {
    const { r, k, ci } = s;
    const [sx0, sy0, sx1, sy1] = tip.cells;
    if (sx1 < sx0 || sy1 < sy0) return null;
    const w = sx1 - sx0 + 1, { mask } = tip;
    let reached: Rect | null = null;
    for (let i = 0; i < pts.length; i++) {
      const [ax, ay] = pts[Math.max(0, i - 1)]!, [bx, by] = pts[i]!;
      const x0 = Math.max(sx0, Math.floor((Math.min(ax, bx) - r) / CELL)), x1 = Math.min(sx1, Math.ceil((Math.max(ax, bx) + r) / CELL));
      const y0 = Math.max(sy0, Math.floor((Math.min(ay, by) - r * k) / CELL)), y1 = Math.min(sy1, Math.ceil((Math.max(ay, by) + r * k) / CELL));
      const dx = bx - ax, dy = (by - ay) / k, l2 = dx * dx + dy * dy;
      for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
        const j = (cy - sy0) * w + cx - sx0;
        if (mask[j]) continue;
        const px = (cx + 0.5) * CELL, py = ((cy + 0.5) * CELL) / k;
        let t = l2 === 0 ? 0 : ((px - ax) * dx + (py - ay / k) * dy) / l2;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        if (Math.hypot(ax + t * dx - px, ay / k + t * dy - py) > r) continue;
        mask[j] = 1;
        const cell = (cy - this.cy0) * this.gw + cx - this.cx0;
        this.core[cell] = Math.min(COATS.most, this.core[cell]! + COATS.line); this.coreColor[cell] = ci;
      }
      const wide = r + FEATHER_OUT + CELL;
      reached = union(reached, this.cellsOf(Math.min(ax, bx) - wide, Math.min(ay, by) - wide * k, Math.max(ax, bx) + wide, Math.max(ay, by) + wide * k));
    }
    this.laySkin(s, pts);
    return reached;
  }

  /** Puts on the dots of the stroke going on that its path has newly reached, up to `upto` px along it. Says which cells they touch. */
  private sprinkle(tip: Tip, upto: number): Rect | null {
    const { pending, upto: from } = tip;
    /* A dot is drawn past its own cell: its radius and a px of smoothing. */
    const wide = MIST.dot[1] + CELL;
    let reached: Rect | null = null;
    for (let at = 0; at < pending.length; at += PENDING) {
      const t = pending[at]!;
      if (t <= from || t > upto) continue;
      const x = pending[at + 2]!, y = pending[at + 3]!, cell = pending[at + 8]!;
      const grid = pending[at + 6] === 0 ? this.halo : this.dot;
      if (pending[at + 1]! > grid[cell]!) grid[cell] = pending[at + 1]!;
      if (this.dotCount + DOT > this.store.length) {
        const more = new Float32Array(Math.max(2 * this.store.length, this.dotCount + pending.length));
        more.set(this.store);
        this.store = more;
      }
      for (let n = 0; n < DOT; n++) this.store[this.dotCount++] = pending[at + 2 + n]!;
      reached = union(reached, this.cellsOf(x - wide, y - wide, x + wide, y + wide));
    }
    return reached;
  }

  /** The depth of the line's edge at each raster px it reaches, kept as the greatest of the field's lines (a byte, `FEATHER_OUT` px outside the edge to `depthMax` inside). */
  private laySkin(s: PxStroke, pts: PxStroke['pts']): void {
    const { r, k } = s;
    const { rs, gw, gh } = this, rpx = CELL / rs, W = gw * rs, H = gh * rs, X0 = this.cx0 * CELL, Y0 = this.cy0 * CELL;
    const scale = 255 / (this.depthMax + FEATHER_OUT), reach = r + FEATHER_OUT;
    for (let i = 0; i < pts.length; i++) {
      const [ax, ay] = pts[Math.max(0, i - 1)]!, [bx, by] = pts[i]!;
      const gx0 = Math.max(0, Math.floor((Math.min(ax, bx) - reach - X0) / rpx)), gx1 = Math.min(W - 1, Math.ceil((Math.max(ax, bx) + reach - X0) / rpx));
      const gy0 = Math.max(0, Math.floor((Math.min(ay, by) - reach * k - Y0) / rpx)), gy1 = Math.min(H - 1, Math.ceil((Math.max(ay, by) + reach * k - Y0) / rpx));
      const dx = bx - ax, dy = (by - ay) / k, l2 = dx * dx + dy * dy;
      for (let gy = gy0; gy <= gy1; gy++) for (let gx = gx0; gx <= gx1; gx++) {
        const px = X0 + (gx + 0.5) * rpx, py = (Y0 + (gy + 0.5) * rpx) / k;
        let t = l2 === 0 ? 0 : ((px - ax) * dx + (py - ay / k) * dy) / l2;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const depth = r - Math.hypot(ax + t * dx - px, ay / k + t * dy - py);
        if (depth <= -FEATHER_OUT) continue;
        const byte = Math.min(255, Math.max(1, Math.round((depth + FEATHER_OUT) * scale))), at = gy * W + gx;
        if (byte > this.edge[at]!) this.edge[at] = byte;
      }
    }
  }

  /** The place on the stroke's path `t` px along it (its brush space, down divided by `k`), and whether the path is flat there (a point, or a stop). */
  private onPath(s: PxStroke, along: readonly number[], t: number): { x: number; y: number; angle: number; flat: boolean } {
    const { pts, k } = s;
    let lo = 1, hi = pts.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (along[mid]! < t) lo = mid + 1; else hi = mid; }
    const i = Math.min(lo, pts.length - 1);
    const p0 = pts[Math.max(0, i - 1)]!, p1 = pts[i]!;
    const span = i > 0 ? along[i]! - along[i - 1]! : 0;
    const f = span > 0 ? Math.min(1, Math.max(0, (t - along[i - 1]!) / span)) : 0;
    const flat = along[along.length - 1] === 0 || (p0[0] === p1[0] && p0[1] === p1[1]);
    return { x: p0[0] + (p1[0] - p0[0]) * f, y: (p0[1] + (p1[1] - p0[1]) * f) / k, angle: Math.atan2((p1[1] - p0[1]) / k, p1[0] - p0[0]), flat };
  }

  private alongOf(s: PxStroke): number[] {
    const { pts, k } = s;
    const along: number[] = [0];
    for (let i = 1; i < pts.length; i++) along.push(along[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], (pts[i]![1] - pts[i - 1]![1]) / k));
    return along;
  }

  /** The mist: round dots of mixed sizes, most of them fine and near the line, from the stroke's own seed so every screen has the same ones. Each makes its cell's strength (what the sponge takes from). */
  private mist(s: PxStroke, list: number[]): void {
    const { r, k, ci } = s;
    const along = this.alongOf(s), length = along.at(-1)!;
    const ring = length * 2 * (MIST.reach - 1) * r + Math.PI * (MIST.reach * MIST.reach - 1) * r * r;
    const count = Math.min(MIST.most, Math.round(ring * MIST.perPx2));
    const rng = mulberry32((s.seed ^ 0x2545f491) >>> 0);
    for (let n = 0; n < count; n++) {
      const t = rng() * length;
      const here = this.onPath(s, along, t);
      const far = 1 + rng() ** 2.2 * (MIST.reach - 1), angle = rng() * Math.PI * 2;
      const dr = MIST.dot[0] + rng() ** 3 * (MIST.dot[1] - MIST.dot[0]), alpha = 0.25 + rng() * (MIST.alpha - 0.25);
      const x = here.x + Math.cos(angle) * r * far, y = (here.y + Math.sin(angle) * r * far) * k;
      const cell = this.at(x, y);
      if (cell < 0) continue;
      const strength = COATS.line * (MIST.near - ((MIST.near - MIST.far) * (far - 1)) / (MIST.reach - 1));
      list.push(t, strength, x, y, dr, alpha, 0, ci, cell);
    }
  }

  /** The speckle: round dots past the mist, from the stroke's own seed, so every screen has the same ones. */
  private speckle(s: PxStroke, list: number[]): void {
    const { r, k, ci } = s;
    const along = this.alongOf(s), length = along.at(-1)!;
    const { w } = this.layout.box;
    const count = s.shares
      ? Math.min(MOST_SPECKLES, Math.round((length / w + (2 * r) / w) * ((2 * r) / w) * SPECKLE_DENSITY))
      : Math.min(MOST_SPECKLES, Math.round((s.lengthEms / DENSITY_EMS + s.widthEms / DENSITY_EMS) * (s.widthEms / DENSITY_EMS) * SPECKLE_DENSITY));
    const rng = mulberry32(s.seed);
    for (let n = 0; n < count; n++) {
      const t = rng() * length, side = rng() < 0.5 ? 0 : Math.PI, jitter = (rng() - 0.5) * SPECKLE_FAR.tilt * 2, far = SPECKLE_FAR.from + rng() * SPECKLE_FAR.span;
      rng();
      const free = rng() * Math.PI * 2;
      const here = this.onPath(s, along, t);
      const angle = here.flat ? free : here.angle + Math.PI / 2 + side + jitter;
      const dist = (r * far) / (here.flat ? 1 : Math.cos(jitter));
      const x = here.x + Math.cos(angle) * dist, y = (here.y + Math.sin(angle) * dist) * k;
      const cell = this.at(x, y);
      if (cell < 0) continue;
      list.push(t, COATS.line, x, y, SPECKLE_RADIUS, SPECKLE_ALPHA, 1, ci, cell);
    }
  }

  /** One press: a disc of the sponge over the field, at a px point. */
  disc(x: number, y: number, radius: number): void {
    this.log.push(0, x, y, radius);
    const R = 2 * radius;
    const x0 = Math.max(this.cx0, Math.floor((x - R) / CELL)), x1 = Math.min(this.cx0 + this.gw - 1, Math.floor((x + R) / CELL));
    const y0 = Math.max(this.cy0, Math.floor((y - R) / CELL)), y1 = Math.min(this.cy0 + this.gh - 1, Math.floor((y + R) / CELL));
    /* The cells this press changed, for the bitmaps to redraw only those. */
    let [lx0, ly0, lx1, ly1] = [Infinity, Infinity, -Infinity, -Infinity];
    const changes = (cx: number, cy: number) => { lx0 = Math.min(lx0, cx); lx1 = Math.max(lx1, cx); ly0 = Math.min(ly0, cy); ly1 = Math.max(ly1, cy); };
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
      const dx = (cx + 0.5) * CELL - x, dy = (cy + 0.5) * CELL - y, q = 1 - (dx * dx + dy * dy) / (R * R);
      if (q <= 0) continue;
      const i = (cy - this.cy0) * this.gw + cx - this.cx0, amount = PRESS_TENTHS * q * q * q;
      if (this.halo[i]! > 0) { this.halo[i] = Math.max(0, this.halo[i]! - amount); changes(cx - this.cx0, cy - this.cy0); }
      if (this.dot[i]! > 0) { this.dot[i] = Math.max(0, this.dot[i]! - amount); changes(cx - this.cx0, cy - this.cy0); }
      const v = this.core[i]!;
      if (v <= 0) continue;
      this.core[i] = v - amount < CLEAN ? 0 : v - amount;
      this.touched[i] = 1;
      changes(cx - this.cx0, cy - this.cy0);
    }
    if (lx0 === Infinity) return;
    /* A drip hangs from its root cell: it is redrawn where its root changed. */
    const rect: Rect = [lx0, ly0, lx1, ly1];
    for (const d of this.drips) {
      if (d.root < 0) continue;
      const rx = d.root % this.gw, ry = (d.root - rx) / this.gw;
      if (rx < lx0 || rx > lx1 || ry < ly0 || ry > ly1) continue;
      rect[0] = Math.min(rect[0], Math.floor((d.x - d.bulb - 2) / CELL) - this.cx0); rect[2] = Math.max(rect[2], Math.ceil((d.x + d.bulb + 2) / CELL) - this.cx0);
      rect[1] = Math.min(rect[1], Math.floor((d.y - d.r - 2) / CELL) - this.cy0); rect[3] = Math.max(rect[3], Math.ceil((d.y + d.length + 2) / CELL) - this.cy0);
    }
    this.behindBy(rect);
  }

  /** Notes that the cells of `rect` (the whole field for none) changed, in both passes' bitmaps, or from `from` on: the drips are in the cores' alone. */
  private behindBy(rect: Rect | null, from = 0): void {
    for (let p = from; p < 2; p++) {
      this.stale[p] = true;
      if (rect === null) this.behind[p] = 'all';
      const was = this.behind[p]!;
      if (was === 'all') continue;
      /* Smoothing reaches two cells from the one changed in the core (a fringe cell takes from its neighbors, a px from the cells around it). */
      const across = Math.ceil(this.gw / TILE);
      const x1 = Math.floor(Math.min(this.gw - 1, rect![2] + 2) / TILE), y1 = Math.floor(Math.min(this.gh - 1, rect![3] + 2) / TILE);
      for (let y = Math.floor(Math.max(0, rect![1] - 2) / TILE); y <= y1; y++) for (let x = Math.floor(Math.max(0, rect![0] - 2) / TILE); x <= x1; x++) was.add(y * across + x);
    }
  }

  /** Replays what `log` holds, in order: the presses and cuts a wall is built from. */
  apply(ops: readonly number[]): void {
    for (let i = 0; i < ops.length;) {
      if (ops[i] === 0) { this.disc(ops[i + 1]!, ops[i + 2]!, ops[i + 3]!); i += 4; continue; }
      const n = ops[i + 4]!, pts: [number, number][] = [];
      for (let j = 0; j < n; j++) pts.push([ops[i + 5 + 2 * j]!, ops[i + 6 + 2 * j]!]);
      this.cut(pts, ops[i + 1]!, ops[i + 2]!, ops[i + 3]!);
      i += 5 + 2 * n;
    }
  }

  /** An instant cut (a legacy wash), along a polyline in real px whose y is divided by `k` in the brush's space: the core within `rw`, the halo and speckle within `rw + margin`. */
  cut(pts: readonly (readonly [number, number])[], k: number, rw: number, margin: number): void {
    this.log.push(1, k, rw, margin, pts.length);
    for (const [x, y] of pts) this.log.push(x, y);
    this.behindBy(null);
    const reach = rw + margin;
    for (let i = 0; i < pts.length; i++) {
      const [ax, ay] = pts[Math.max(0, i - 1)]!, [bx, by] = pts[i]!;
      const x0 = Math.max(this.cx0, Math.floor((Math.min(ax, bx) - reach) / CELL)), x1 = Math.min(this.cx0 + this.gw - 1, Math.ceil((Math.max(ax, bx) + reach) / CELL));
      const y0 = Math.max(this.cy0, Math.floor((Math.min(ay, by) - reach * k) / CELL)), y1 = Math.min(this.cy0 + this.gh - 1, Math.ceil((Math.max(ay, by) + reach * k) / CELL));
      const dx = bx - ax, dy = (by - ay) / k, l2 = dx * dx + dy * dy;
      for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
        const px = (cx + 0.5) * CELL, py = ((cy + 0.5) * CELL) / k;
        let t = l2 === 0 ? 0 : ((px - ax) * dx + (py - ay / k) * dy) / l2;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const d = Math.hypot(ax + t * dx - px, ay / k + t * dy - py), j = (cy - this.cy0) * this.gw + cx - this.cx0;
        if (d <= rw) { this.core[j] = 0; this.halo[j] = 0; this.dot[j] = 0; this.rim[j] = 0; } else if (d <= reach && this.core[j]! < CLEAN) { this.halo[j] = 0; this.dot[j] = 0; this.rim[j] = 0; }
      }
    }
  }

  /** The core's alpha at a cell: the can's coat, thinned once a press has touched it. */
  coreAlpha(i: number): number {
    const v = this.core[i]!;
    if (v < CLEAN) return 0;
    return this.touched[i] ? CORE_ALPHA * Math.min(1, 0.35 + (0.65 * (v - CLEAN)) / 10) : CORE_ALPHA;
  }

  /** Draws a pass of the field (its mist, or its cores) onto `ctx` at the field's own bounds: from its bitmap, which is drawn again only if the field changed since. Says how many ms that drawing again took. */
  drawTo(ctx: CanvasRenderingContext2D, halos: boolean): number {
    const p = halos ? 0 : 1;
    let spent = 0;
    if (this.stale[p]) { const from = performance.now(); this.drawn[p] = this.raster(halos, p); this.stale[p] = false; spent = performance.now() - from; }
    const sprite = this.sprites[p];
    if (this.drawn[p] && sprite) ctx.drawImage(sprite, this.cx0 * CELL, this.cy0 * CELL, this.gw * CELL, this.gh * CELL);
    return spent;
  }

  /** Gives back the bitmap of pass `p`, if it holds one: its canvas is zero-sized, so the browser can free the pixels. */
  private free(p: number): void {
    const cv = this.sprites[p];
    if (cv) { cv.width = 0; cv.height = 0; }
    this.sprites[p] = null;
    this.stale[p] = true; this.drawn[p] = false; this.behind[p] = 'all';
  }
  /** Gives back both bitmaps, for a field that is dropped (a later paint would draw it again). */
  release(): void { this.free(0); this.free(1); }

  /** Draws pass `p` into its bitmap, at `rs` raster px to a cell, and says whether it holds any paint: the whole bitmap, or only the tiles changed since it was drawn. */
  private raster(halos: boolean, p: number): boolean {
    this.rasters += 1;
    if (this.gw === 0 || this.gh === 0) return false;
    const { gw, gh, rs } = this, behind = this.behind[p]!;
    this.behind[p] = new Set();
    /* A pass with no paint in it draws nothing, and holds no bitmap (one it had is given back). */
    if (!(halos ? this.anyMist() : this.anyCore())) { this.free(p); return false; }
    const across = Math.ceil(gw / TILE);
    /* Most of the tiles are quicker drawn as one. */
    const part = behind !== 'all' && this.drawn[p] && this.sprites[p] !== null && behind.size * TILE * TILE < 0.6 * gw * gh ? [...behind].sort((a, b) => a - b) : null;
    const cv = (this.sprites[p] ??= document.createElement('canvas'));
    if (cv.width !== gw * rs) cv.width = gw * rs;
    if (cv.height !== gh * rs) cv.height = gh * rs;
    const g = cv.getContext('2d');
    if (!g) return false;
    const block = (x: number, y: number, x1: number, y1: number): void => {
      const x0 = x * rs, y0 = y * rs, w = Math.min(gw, x1) * rs - x0, h = Math.min(gh, y1) * rs - y0;
      const work = scratch((w + 2) * (h + 2));
      if (halos) this.mistPass(work, x0, y0, w, h); else this.corePass(work, x0, y0, w, h);
      const img = g.createImageData(w, h);
      img.data.set(work.rgba.subarray(0, w * h * 4));
      g.putImageData(img, x0, y0);
    };
    if (!part) block(0, 0, gw, gh);
    /* Tiles side by side in a row are one block. */
    else for (let i = 0; i < part.length;) {
      const first = part[i]!;
      let n = 1;
      while (part[i + n] === first + n && (first + n) % across !== 0) n++;
      const x = first % across, y = (first - x) / across;
      block(x * TILE, y * TILE, (x + n) * TILE, (y + 1) * TILE);
      i += n;
    }
    return true;
  }

  /** Whether any dot shows: its cell holds mist or speckle and the core there is clean. A line all washed away takes the last of its mist with it: the sweep goes where the core is, so the specks past a press's reach would stay on a finished wash (issue #2649). */
  private anyMist(): boolean {
    if (this.log.length > 0 && !this.inkedAny()) return false;
    for (let d = 0; d < this.dots.length; d += DOT) if (this.dotAlpha(d) > BARE) return true;
    return false;
  }
  /** Whether any core paint, or any drip that still hangs from some, is left. */
  private anyCore(): boolean {
    return this.inkedAny() || this.drips.some((d) => d.root >= 0 && this.coreAlpha(d.root) > 0);
  }
  /** A dot's alpha as it shows: its own, scaled by the strength its cell has left, and none where the core is clean (it is seen only there). */
  private dotAlpha(d: number): number {
    const cell = this.dots[d + 6]!;
    if (this.core[cell]! >= CLEAN) return 0;
    return this.dots[d + 3]! * Math.min(1, (this.dots[d + 4] === 0 ? this.halo[cell]! : this.dot[cell]!) / COATS.line);
  }

  /** Writes the working alpha and color of a block of `n` raster px into the pixels. */
  private write(work: Scratch, n: number): void {
    const { a, c, rgba } = work;
    for (let i = 0; i < n; i++) {
      const v = a[i]!, o = i * 4;
      if (v <= BARE) { rgba[o] = 0; rgba[o + 1] = 0; rgba[o + 2] = 0; rgba[o + 3] = 0; continue; }
      const [r, g, b] = this.palette[c[i]!] ?? [0, 0, 0];
      rgba[o] = r; rgba[o + 1] = g; rgba[o + 2] = b; rgba[o + 3] = Math.round(v * 255);
    }
  }

  /** The mist and the speckle in the block of raster px at (`x0`, `y0`), `w` by `h`: each dot a disc, the strongest over a px showing. */
  private mistPass(work: Scratch, x0: number, y0: number, w: number, h: number): void {
    const { a, c } = work, { dots, rs } = this, rpx = CELL / rs, X0 = this.cx0 * CELL + x0 * rpx, Y0 = this.cy0 * CELL + y0 * rpx;
    a.fill(0, 0, w * h);
    for (let d = 0; d < dots.length; d += DOT) {
      const cx = (dots[d]! - X0) / rpx, cy = (dots[d + 1]! - Y0) / rpx, dr = dots[d + 2]! / rpx;
      if (cx + dr + 1 < 0 || cy + dr + 1 < 0 || cx - dr - 1 > w || cy - dr - 1 > h) continue;
      const alpha = this.dotAlpha(d);
      if (alpha <= BARE) continue;
      const ci = dots[d + 5]!;
      for (let y = Math.max(0, Math.floor(cy - dr - 1)); y <= Math.min(h - 1, Math.ceil(cy + dr + 1)); y++) for (let x = Math.max(0, Math.floor(cx - dr - 1)); x <= Math.min(w - 1, Math.ceil(cx + dr + 1)); x++) {
        const v = clamp01(dr - Math.hypot(x + 0.5 - cx, y + 0.5 - cy) + 0.5) * alpha, i = y * w + x;
        if (v > a[i]!) { a[i] = v; c[i] = ci; }
      }
    }
    this.write(work, w * h);
  }

  /**
   * The core pass over the block of raster px at (`x0`, `y0`), `w` by `h`: each raster px of a cell the core holds is the can's color at the alpha of the edge there (the
   * line's depth, feathered over `FEATHER` px), times how much of the coat the sponge has left, smoothed between the cells around it; its height is the cell's coats times
   * the line's dome (heavier along the middle), lit from the top left in color; then the drips, where there is no paint of the line's. The height is worked out one px
   * past the block, for the light at its edge.
   */
  private corePass(work: Scratch, x0: number, y0: number, w: number, h: number): void {
    const { a, h: height, c } = work, { gw, gh, rs, edge } = this, W = gw * rs, H = gh * rs;
    const ex0 = Math.max(0, x0 - 1), ey0 = Math.max(0, y0 - 1), ex1 = Math.min(W, x0 + w + 1), ey1 = Math.min(H, y0 + h + 1), ew = ex1 - ex0, eh = ey1 - ey0;
    /* The cells the block's px smooth between: those under it and one more all round. */
    const bx0 = Math.max(0, Math.floor(ex0 / rs) - 1), by0 = Math.max(0, Math.floor(ey0 / rs) - 1), bx1 = Math.min(gw - 1, Math.floor((ex1 - 1) / rs) + 1), by1 = Math.min(gh - 1, Math.floor((ey1 - 1) / rs) + 1);
    const bw = bx1 - bx0 + 1, cA = new Float32Array(bw * (by1 - by0 + 1)), cL = new Float32Array(cA.length), cC = new Uint8Array(cA.length);
    for (let cy = by0; cy <= by1; cy++) for (let cx = bx0; cx <= bx1; cx++) {
      const i = cy * gw + cx, o = (cy - by0) * bw + cx - bx0;
      let from = i;
      if (this.core[i]! < CLEAN) {
        /* A fringe cell takes what the strongest core beside it holds, so it thins and goes with that core. */
        if (!this.rim[i]) continue;
        let best = -1;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = cx + dx, ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
          const j = ny * gw + nx;
          if (this.core[j]! >= CLEAN && (best < 0 || this.coreAlpha(j) > this.coreAlpha(best))) best = j;
        }
        if (best < 0) continue;
        from = best;
      }
      cA[o] = this.coreAlpha(from); cL[o] = this.core[from]!; cC[o] = this.coreColor[from]!;
    }
    /* A cell with eight cells like it around it needs no smoothing. */
    const even = new Uint8Array(cA.length);
    for (let cy = by0 + 1; cy < by1; cy++) for (let cx = bx0 + 1; cx < bx1; cx++) {
      const o = (cy - by0) * bw + cx - bx0, a0 = cA[o]!, l0 = cL[o]!;
      if (a0 <= 0) continue;
      let same = true;
      for (let dy = -1; dy <= 1 && same; dy++) for (let dx = -1; dx <= 1; dx++) { const n = o + dy * bw + dx; if (cA[n] !== a0 || cL[n] !== l0) { same = false; break; } }
      even[o] = same ? 1 : 0;
    }
    const inv = 1 / rs, scale = 255 / (this.depthMax + FEATHER_OUT), step = this.depthMax;
    for (let gy = ey0; gy < ey1; gy++) {
      const cy = Math.floor(gy * inv), vy = (gy + 0.5) * inv - 0.5, ya = Math.floor(vy), ty = vy - ya;
      for (let gx = ex0; gx < ex1; gx++) {
        const i = (gy - ey0) * ew + gx - ex0, cx = Math.floor(gx * inv), cell = (cy - by0) * bw + cx - bx0, own = cA[cell]!, byte = edge[gy * W + gx]!;
        if (own <= 0 || byte === 0) { a[i] = 0; height[i] = 0; continue; }
        const depth = byte / scale - FEATHER_OUT, cover = clamp01(depth / FEATHER + 0.5);
        /* The cells' alpha and coats at this raster px, smoothed between the four cells around it; one with no paint is as this cell. */
        let al = own, lv = cL[cell]!;
        if (!even[cell]) {
          const vx = (gx + 0.5) * inv - 0.5, xa = Math.floor(vx), tx = vx - xa;
          al = 0; lv = 0;
          for (let dy = 0; dy <= 1; dy++) for (let dx = 0; dx <= 1; dx++) {
            const nx = xa + dx, ny = ya + dy, wt = (dx ? tx : 1 - tx) * (dy ? ty : 1 - ty);
            const j = nx < 0 || ny < 0 || nx >= gw || ny >= gh ? cell : (ny - by0) * bw + nx - bx0, use = cA[j]! > 0 ? j : cell;
            al += wt * cA[use]!; lv += wt * cL[use]!;
          }
        }
        const rel = clamp01(depth / step), dome = Math.sqrt(rel * (2 - rel));
        a[i] = al * cover; height[i] = (lv / COATS.line) * (DOME_EDGE + DOME_RISE * dome) * cover; c[i] = cC[cell]!;
      }
    }
    /* The drips: where the line's own paint is not, at the alpha of the core at the root, lit as the line is. */
    const rpx = CELL / rs, X0 = this.cx0 * CELL, Y0 = this.cy0 * CELL;
    for (const d of this.drips) {
      const alpha = d.root >= 0 ? this.coreAlpha(d.root) : 0;
      if (alpha <= 0) continue;
      const thin = alpha / CORE_ALPHA, run = Math.max(1e-6, d.length - d.bulb), footY = d.y + run, wide = d.bulb + 2;
      const gx0 = Math.max(ex0, Math.floor((d.x - wide - X0) / rpx)), gx1 = Math.min(ex1 - 1, Math.ceil((d.x + wide - X0) / rpx));
      const gy0 = Math.max(ey0, Math.floor((d.y - d.r * DRIP_ROOT - 2 - Y0) / rpx)), gy1 = Math.min(ey1 - 1, Math.ceil((d.y + d.length + 2 - Y0) / rpx));
      for (let gy = gy0; gy <= gy1; gy++) for (let gx = gx0; gx <= gx1; gx++) {
        const px = X0 + (gx + 0.5) * rpx, py = Y0 + (gy + 0.5) * rpx;
        const t = clamp01((py - d.y) / run), radius = d.r * (DRIP_ROOT - DRIP_TAPER * t);
        const runDepth = radius - Math.hypot(px - d.x, py - (d.y + t * run)), bulbDepth = d.bulb - Math.hypot(px - d.x, py - footY);
        const depth = Math.max(runDepth, bulbDepth), cover = clamp01(depth / FEATHER + 0.5);
        if (cover <= 0) continue;
        const i = (gy - ey0) * ew + gx - ex0, v = alpha * cover;
        if (a[i]! >= v) continue;
        const rel = clamp01(depth / (bulbDepth >= runDepth ? d.bulb : radius)), dome = Math.sqrt(rel * (2 - rel));
        a[i] = v; c[i] = d.ci; height[i] = Math.max(height[i]!, (DRIP_HEIGHT + 0.5 * dome) * cover * thin);
      }
    }
    /* The light: the height's slope toward the top left brightens, away from it darkens, and the thickest paint takes a sheen. Computed in color, written as pixels. */
    const per = rs / 2, { rgba } = work;
    for (let gy = y0; gy < y0 + h; gy++) for (let gx = x0; gx < x0 + w; gx++) {
      const i = (gy - ey0) * ew + gx - ex0, o = ((gy - y0) * w + gx - x0) * 4, v = a[i]!;
      if (v <= BARE) { rgba[o] = 0; rgba[o + 1] = 0; rgba[o + 2] = 0; rgba[o + 3] = 0; continue; }
      const xl = Math.max(ex0, gx - 1), xr = Math.min(ex1 - 1, gx + 1), yu = Math.max(ey0, gy - 1), yd = Math.min(ey1 - 1, gy + 1);
      const hx = height[(gy - ey0) * ew + xr - ex0]! - height[(gy - ey0) * ew + xl - ex0]!, hy = height[(yd - ey0) * ew + gx - ex0]! - height[(yu - ey0) * ew + gx - ex0]!;
      const slope = Math.max(-1, Math.min(1, (hx + hy) * LIGHT_GAIN * per));
      const lit = slope > 0 ? slope * LIGHT.toward : slope * LIGHT.away;
      const up = Math.max(0, lit) + clamp01((height[i]! - SHEEN_FROM) * 5) * LIGHT.sheen, down = Math.max(0, -lit);
      const [r, g, b] = this.palette[c[i]!] ?? [0, 0, 0];
      rgba[o] = (r + (255 - r) * up) * (1 - down); rgba[o + 1] = (g + (255 - g) * up) * (1 - down); rgba[o + 2] = (b + (255 - b) * up) * (1 - down);
      rgba[o + 3] = Math.round(v * 255);
    }
  }
}

/** The px a unit of a group is on this screen before its scale: an em, or the width of the image it is attached to (an image group fallen to the box keeps the ems a width was). */
const unitPx = (src: GroupSrc, m: Measured | null, emPx: number): number =>
  src.unit === 'image' && src.anchor.kind === 'image' && m?.kind === 'rect' && finite(m.w) ? m.w : src.unit === 'em' ? emPx : (src.em ?? 1) * emPx;

/**
 * The sponge's radius on a group, px, where a unit of the group is `sx` px: `SPONGE_EM / 2` ems at the size the group is shown at, as the server takes a press in the drawer's ems (graffiti.ts,
 * `frameOf`). So it shrinks with a group shrunk to fit, and follows an image group's image, whose width was `em` ems for its drawer. A legacy group's is `SPONGE / 2` of the box's width.
 */
const spongeOf = (src: GroupSrc, sx: number, box: Box): number =>
  src.legacy ? (SPONGE / 2) * box.w : ((SPONGE_EM / 2) * sx) / (src.unit === 'image' ? src.em ?? 1 : 1);

/** The brush radius of a stroke in its group's units: half its cap in ems, over an image group's ems to a unit. */
const rOf = (src: GroupSrc, cap: string): number => (isCap(cap) ? CAPS_EM[cap] / 2 / (src.unit === 'image' ? src.em ?? 1 : 1) : 0);

/** Where each group lands on this screen: `placeGroups` over the draws' groups, each draw a drawing of its own. A legacy group is in its shares and is not placed. */
function placements(srcs: readonly GroupSrc[], layout: Layout): Spot[] {
  const real = srcs.filter((s) => !s.legacy);
  const ms = real.map((s) => layout.measured?.(s) ?? null);
  const groups: PlaceGroup[] = real.map((s) => ({
    drawing: `${s.act}`, at: s.at, anchor: s.anchor, unit: s.unit, ...(s.em !== undefined ? { em: s.em } : {}),
    strokes: s.strokes.map((st) => ({ points: st.points, r: rOf(s, st.cap) })), frame: s.frame,
  }));
  const put = layout.emPx > 0 && validBox(layout.box) ? placeGroups(groups, ms, layout.box, layout.emPx) : real.map(() => ({ x: 0, y: 0, scale: 1 }));
  let at = 0;
  return srcs.map((s): Spot => {
    if (s.legacy) return { x: 0, y: 0, scale: 1, unitPx: 1 };
    const p = put[at]!, m = ms[at]!;
    at++;
    return { ...p, unitPx: unitPx(s, m, layout.emPx) };
  });
}

/* --------------------------------------------------------------------------- the wall ---- */

/** A number mixed into two 32-bit hashes, which are a field's fingerprint (a draw's strokes are fixed by its id, but a test or a draft may reuse an id). */
function fingerprint(src: GroupSrc): string {
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  const mix = (n: number) => { h1 = Math.imul(h1 ^ (n & 0xffff), 0x01000193); h1 = Math.imul(h1 ^ ((n >> 16) & 0xffff), 0x01000193); h2 = Math.imul(h2 + n | 0, 0x85ebca6b) ^ (h2 >>> 13); };
  for (const s of src.strokes) {
    for (const ch of `${s.can}/${s.cap}`) mix(ch.charCodeAt(0));
    mix(s.aspect === undefined ? -1 : Math.round(s.aspect * 10_000));
    for (const [x, y] of s.points) { mix(Math.round(x * 10_000)); mix(Math.round(y * 10_000)); }
    mix(-2);
  }
  for (const n of [src.at[0], src.at[1], src.em ?? 0, src.frame.w, src.frame.h]) mix(Math.round(n * 10_000));
  return `${h1 >>> 0}.${h2 >>> 0}`;
}

/** What a field is laid from: the group, where it is placed, the box it is clipped to and the text size. A field with the same key and the same washes is the same field. */
function keyOf(src: GroupSrc, spot: Spot, layout: Layout): string | null {
  if (src.draw === '') return null;
  return [src.draw, src.index, src.act, src.legacy ? 1 : 0, spot.x, spot.y, spot.scale, spot.unitPx, src.unit, layout.box.w, layout.box.h, layout.emPx, fingerprint(src)].join('|');
}

/** The farthest a press reaches to find paint to take from, past its sponge's radius, in px: a band of the sweep and a cell it reports (`bandHalf`). */
const BAND_REACH = ROW_PX / 2 + 2 * CELL;

/** The core pass's place among a field's two bitmaps (`drawTo`). */
const CORES = 1;

const sameLog = (a: readonly number[], b: readonly number[]): boolean => a.length === b.length && a.every((v, i) => v === b[i]);

/** Where the can is, in px of the box, and its color. */
export interface Nib { readonly x: number; readonly y: number; readonly can: string }

const NONE_SHOWN: ReadonlyMap<string, number> = new Map();

/** A group a wall lays: which of its draws' groups (`at`, in wall order), what of it where it is part way on, and whether its draw is still going on (no drips fall while the can is at work). */
interface Laid { readonly at: number; readonly on?: On; readonly dry: boolean }

/** What of each group is on, and where the can is on each draw part way on: a group of which nothing is on is left out. */
function goingOn(srcs: readonly GroupSrc[], spots: readonly Spot[], layout: Layout, shown: ReadonlyMap<string, number>): { readonly laid: readonly Laid[]; readonly nibs: ReadonlyMap<string, Nib> } {
  const laid: Laid[] = [], nibs = new Map<string, Nib>();
  for (let from = 0; from < srcs.length;) {
    /* A draw's groups are one run. */
    let to = from + 1;
    while (to < srcs.length && srcs[to]!.act === srcs[from]!.act) to++;
    const share = shown.get(srcs[from]!.draw);
    if (share === undefined || share >= 1 || !finite(share)) for (let at = from; at < to; at++) laid.push({ at, dry: false });
    else {
      const sprayed = sprayedTo(srcs.slice(from, to), share);
      sprayed.groups.forEach((g, i) => {
        if (g.state === 'none') return;
        laid.push({ at: from + i, dry: true, ...(g.state === 'part' ? { on: g.strokes as On } : {}) });
      });
      const nib = sprayed.nib;
      if (nib) {
        const f = Field.frameOf(srcs[from + nib.group]!, spots[from + nib.group]!, layout.box);
        nibs.set(srcs[from]!.draw, { x: f.ox + nib.at[0] * f.sx, y: f.oy + nib.at[1] * f.sy, can: nib.can });
      }
    }
    from = to;
  }
  return { laid, nibs };
}

/** What `Wall.of` reads from a wall's Acts on one layout, kept for the next wall built from the same two: every draw's groups, where each lands, its key and the presses saved on it. */
interface Read { readonly acts: readonly WallAct[]; readonly layout: Layout; readonly all: readonly GroupSrc[]; readonly spots: readonly Spot[]; readonly bases: readonly (string | null)[]; readonly washed: readonly (readonly number[])[] }

/** Adds presses at points of a group's units to its log, as `Field.apply` replays them. */
function pressLog(log: number[], src: GroupSrc, spot: Spot, layout: Layout, list: readonly (readonly [number, number])[]): void {
  const f = Field.frameOf(src, spot, layout.box), r = spongeOf(src, f.sx, layout.box);
  for (const [u, v] of list) log.push(0, f.ox + u * f.sx, f.oy + v * f.sy, r);
}

/** Where a group is among `all`, by its draw and its number. */
const groupAt = (all: readonly GroupSrc[]): ReadonlyMap<string, number> => new Map(all.map((s, i) => [`${s.draw}/${s.index}`, i]));

function readActs(acts: readonly WallAct[], layout: Layout): Read {
  const all = groupsOf(acts);
  /* Placement is run on the whole drawings, so a group stands where it will stand. */
  const spots = placements(all, layout);
  const bases = all.map((s, i) => keyOf(s, spots[i]!, layout));
  const washed = all.map(() => [] as number[]);
  const index = groupAt(all);
  acts.forEach((a, at) => {
    if (a.kind !== 'wash' || !record(a.payload)) return;
    const p = a.payload;
    if (Array.isArray(p.cuts)) {
      for (const c of p.cuts as unknown[]) {
        if (!record(c) || typeof c.draw !== 'string' || !finite(c.group)) continue;
        const list = pointsOf(c.presses), i = index.get(`${c.draw}/${c.group}`);
        if (list && i !== undefined) pressLog(washed[i]!, all[i]!, spots[i]!, layout, list);
      }
    } else if (Array.isArray(p.strokes)) {
      /* A wash from before groups: an instant cut, at its old width, of the older draws that were drawn in shares. */
      const { box } = layout;
      for (const s of p.strokes as unknown[]) {
        if (!record(s) || !finite(s.aspect) || !(s.aspect > 0)) continue;
        const points = pointsOf(s.points);
        if (!points) continue;
        const k = (s.aspect * box.h) / box.w, rw = (OLD_SPONGE * box.w) / 2;
        const margin = ((CAPS.fat * box.w) / 2) * REACHES + 1;
        all.forEach((g, i) => {
          if (!g.legacy || g.act >= at) return;
          washed[i]!.push(1, k, rw, margin, points.length);
          for (const [x, y] of points) washed[i]!.push(x * box.w, y * box.h);
        });
      }
    }
  });
  return { acts, layout, all, spots, bases, washed };
}

/** The wall as one screen holds it: a field for each group of each live draw, in wall order, with the saved washes and this visit's presses replayed. */
export class Wall {
  readonly groups: readonly Field[];
  /** The full sponge's radius, px: `SPONGE_EM / 2` ems of this screen's text, a text or post group's at its full size (`radiusOf` is any group's own). */
  readonly spongePx: number;
  /** A group's sponge radius, px (`spongeOf`). */
  radiusOf(f: Field): number { return f.sponge; }
  /** How far from its center a press looks for paint to take from when there is none under it, px: the sponge's radius, or a little more where that is less than a sweep's band is deep (a legacy group on a narrow box), so every band the sweep reports has a press that reaches it. */
  reachOf(f: Field): number {
    const r = this.radiusOf(f);
    /* Never less than a press needs to reach the deepest cell of the shallowest band (`CELL` deep), so the floor in `bandHalf` is a band a press reaches. */
    return Math.max(r, Math.min(BAND_REACH, 1.5 * r), Math.hypot(1.5 * CELL, r / (2 * PRESSES_PER_RADIUS) + CELL / 2));
  }
  /** Half the depth of a sweep's band, px: `ROW_PX / 2`, or less where a press cannot reach the farthest cell `spanOf` reports in a band that deep. */
  bandHalf(): number {
    let half = ROW_PX / 2;
    for (const f of this.groups) {
      const r = this.radiusOf(f), reach = this.reachOf(f);
      /* A cell is reported when its extent touches the band: its center is up to half a cell past it, and a press is up to a sixth of a radius, and half a cell, from the cell's center along the band. */
      const along = r / (2 * PRESSES_PER_RADIUS) + CELL / 2;
      half = Math.min(half, Math.sqrt(Math.max(0, reach * reach - along * along)) - CELL / 2);
    }
    return Math.max(CELL, half);
  }
  /** The sweep's bands for a box `h` px tall: their centers, in shares of its height, top to bottom. Each is `2 * bandHalf()` deep or less (`ROW_PX` at most), and together they tile the box, so no paint lies between two. */
  bands(h: number): number[] {
    if (!(h > 0)) return [0.5];
    const step = Math.min(ROW_PX, 2 * this.bandHalf());
    if (h <= step) return [0.5];
    const n = Math.ceil(h / step);
    /* The last band is held inside the box (it overlaps the one before it) rather than reaching past the bottom. */
    return Array.from({ length: n }, (_, k) => Math.min((k + 0.5) * step, h - step / 2) / h);
  }
  private readonly byKey = new Map<string, Field>();
  private draft: { readonly act: WallAct; readonly fields: Field[] } | null = null;

  private readonly at = new Map<string, number>();
  /** How long the last paint spent drawing bitmaps again, ms: with `of`, what laying a frame of a drawing going on costs. */
  rasterMs = 0;
  /** The fields still going on, by their group's key: the next wall may grow one. */
  private readonly growable = new Map<string, Field>();

  private constructor(readonly layout: Layout, groups: Field[], keys: readonly (string | null)[], private readonly nibs: ReadonlyMap<string, Nib>, private readonly read: Read) {
    this.groups = groups;
    keys.forEach((k, i) => { if (k !== null && !this.at.has(k)) this.at.set(k, i); });
    for (const f of groups) if (f.base !== null && f.isGrowing) this.growable.set(f.base, f);
    this.spongePx = (SPONGE_EM / 2) * layout.emPx;
    for (const f of groups) this.byKey.set(`${f.draw}/${f.group}`, f);
  }

  /** Where the can is on a draw part way on, in px of the box, with the color of the line going on; null where the draw is whole, not started or not there. */
  nibOf(id: string): Nib | null { return this.nibs.get(id) ?? null; }

  /**
   * The fields of `acts` against a layout, with the saved washes among them and then `chunks` replayed. Built over `prev` (the wall of the same post before), each of
   * its fields whose group, placement, box, text size and washes are the same is kept as it is, with its bitmaps; a field of a drawing going on, with nothing pressed on it,
   * is grown to where the path now is; the others are laid again. `prev` is used up by this: its dropped fields give their bitmaps back and its grown ones are changed, so
   * nothing is read from it after. Built from the same `acts` array on the same `layout` object, the groups are not read or placed again.
   */
  static of(acts: readonly WallAct[], layout: Layout, chunks: readonly Chunk[] = [], prev: Wall | null = null, shown: ReadonlyMap<string, number> = NONE_SHOWN): Wall {
    const read = prev && prev.read.acts === acts && prev.read.layout === layout ? prev.read : readActs(acts, layout);
    const { all, spots, bases, washed } = read;
    const { laid, nibs } = goingOn(all, spots, layout, shown);
    const logs = laid.map((l) => washed[l.at]!.slice());
    /* A press on a drawing part way on takes from all of its group, the paint still to come too: a wash names a group and its presses and nothing of when, so a
       rebuild or the saved wash would take that later paint off again. Clear from the start is the one reading that never jumps. */
    if (chunks.length > 0) {
      const index = new Map(laid.map((l, i) => [`${all[l.at]!.draw}/${all[l.at]!.index}`, i]));
      for (const c of chunks) {
        const i = index.get(`${c.draw}/${c.group}`);
        if (i !== undefined) pressLog(logs[i]!, all[laid[i]!.at]!, spots[laid[i]!.at]!, layout, c.presses);
      }
    }
    const keys = laid.map(({ at, on, dry }) => {
      const key = bases[at]!;
      /* How much of the group is laid is part of what its field is: the whole strokes' count and where the last one ends. A dry one (its draw not whole) has no drips. */
      return key === null || !dry ? key : `${key}|dry${on ? `|${on.length}:${on.at(-1)!.points.at(-1)!.join(',')}` : ''}`;
    });
    const fields = laid.map(({ at, on, dry }, i) => {
      const was = keys[i] === null ? undefined : prev?.fieldOf(keys[i]!);
      if (was && sameLog(was.log, logs[i]!)) return was;
      const src = all[at]!, base = bases[at]!;
      const grown = base === null || logs[i]!.length > 0 ? undefined : prev?.growable.get(base);
      if (grown?.canGrow(src, on)) { grown.grow(src, on, dry); return grown; }
      const f = new Field(src, spots[at]!, layout, on, dry, base);
      f.apply(logs[i]!);
      return f;
    });
    /* What the wall before had that this one does not keep gives its bitmaps back. */
    if (prev) {
      const kept = new Set<Field>(fields);
      for (const f of prev.groups) if (!kept.has(f)) f.release();
      prev.dropDraft();
    }
    return new Wall(layout, fields, keys, nibs, read);
  }

  /** Gives back the bitmaps of the draft's fields, and forgets the draft. */
  private dropDraft(): void {
    if (this.draft) for (const f of this.draft.fields) f.release();
    this.draft = null;
  }

  /** The field laid from a key, if this wall has one. */
  private fieldOf(key: string): Field | undefined {
    const at = this.at.get(key);
    return at === undefined ? undefined : this.groups[at];
  }

  /** The fields of a drawing painted but not part of the wall (a draft): placed like any, never hit and never pressed. */
  fieldsOf(acts: readonly WallAct[]): Field[] {
    const srcs = groupsOf(acts);
    const spots = placements(srcs, this.layout);
    return srcs.map((s, i) => new Field(s, spots[i]!, this.layout));
  }

  /** Whether the wall has paint under the point: some group's core holds `CLEAN` tenths there. */
  hitAt(x: number, y: number): boolean {
    for (let i = this.groups.length - 1; i >= 0; i--) if (this.groups[i]!.inked(x, y)) return true;
    return false;
  }
  /** Whether any group still has paint. */
  anyPaint(): boolean { return this.groups.some((f) => f.inkedAny()); }
  /** Where, across, the wall still has paint in a band of rows (px): the union of the groups', or null. */
  spanOf(top: number, bottom: number): [number, number] | null {
    let lo = Infinity, hi = -Infinity;
    for (const f of this.groups) { const s = f.spanOf(top, bottom); if (s) { lo = Math.min(lo, s[0]); hi = Math.max(hi, s[1]); } }
    return lo <= hi ? [lo, hi] : null;
  }

  /** The top group a press at a px point goes to: the topmost with paint under the point, else the topmost with paint within the press's reach (`reachOf`). A group shown at no size (its image has none) takes no press. */
  topAt(x: number, y: number): Field | null {
    for (let i = this.groups.length - 1; i >= 0; i--) if (this.groups[i]!.sponge > 0 && this.groups[i]!.inked(x, y)) return this.groups[i]!;
    for (let i = this.groups.length - 1; i >= 0; i--) if (this.groups[i]!.sponge > 0 && this.groups[i]!.inkedNear(x, y, this.reachOf(this.groups[i]!))) return this.groups[i]!;
    return null;
  }

  /** One press of the sponge at a px point: it thins the top group with paint there, and says what it took in that group's units; null when there was none. */
  press(x: number, y: number): Press | null { return this.pressed(x, y)?.press ?? null; }

  private pressed(x: number, y: number): { press: Press; r: number } | null {
    const f = this.topAt(x, y);
    if (!f) return null;
    const r = this.radiusOf(f);
    const u = f.keep((x - f.ox) / f.sx), v = f.keep((y - f.oy) / f.sy);
    /* The disc stands where a replay of the kept press will put it (`pressLog`, the same sum), so the field's log is the one the next build would give it, and it is kept. */
    f.disc(f.ox + u * f.sx, f.oy + v * f.sy, r);
    return { press: { draw: f.draw, group: f.group, u, v }, r };
  }

  /** A sponge pass: presses along the way from the last point to `to` (the first press at the first point). After a press on a group the next is a third of that group's radius on, and never less than `LEAST_STEP`; until one lands, a third of a full sponge's.
   *  `travel` is how far the hand went since the last point, px, where that is known: a sweep goes on at a hand's pace, and one that turns round within a strip of paint narrower than a frame's travel ends the frame
   *  nearer its last point than it went, or on it. What the way there leaves of the travel is pressed at `to`, so the strip is rubbed away at that pace instead of never (issue #2649). */
  walk(w: Walker, to: Pt, travel = 0): Press[] {
    const out: Press[] = [];
    let step = this.spongePx / PRESSES_PER_RADIUS;
    const take = (p: Pt) => { const made = this.pressed(p[0], p[1]); if (made) { out.push(made.press); step = Math.max(LEAST_STEP, made.r / PRESSES_PER_RADIUS); } return step; };
    if (!w.last) { w.left = take(to); w.last = to; return out; }
    const [ax, ay] = w.last, len = Math.hypot(to[0] - ax, to[1] - ay);
    let d = w.left;
    while (d <= len) { const t = d / len; d += take([ax + t * (to[0] - ax), ay + t * (to[1] - ay)]); }
    const went = Math.max(len, travel);
    while (d <= went) d += take(to);
    w.left = d - went; w.last = to;
    return out;
  }

  /** Paints the wall's fields, and a draft's after them, onto `ctx` (density `q`, set by the caller): the halos of all, then the cores in wall order. Each field is drawn from its bitmap, laid again only if it changed. */
  paint(ctx: CanvasRenderingContext2D, q: number, draft: WallAct | null = null): void {
    const { box } = this.layout;
    if (this.draft && this.draft.act !== draft) this.dropDraft();
    this.rasterMs = 0;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    if (!validBox(box) || !(ctx.canvas.width > 0 && ctx.canvas.height > 0) || !(q > 0)) return;
    if (draft && !this.draft) this.draft = { act: draft, fields: this.fieldsOf([draft]) };
    const fields = draft ? [...this.groups, ...this.draft!.fields] : this.groups;
    ctx.setTransform(q, 0, 0, q, 0, 0);
    ctx.imageSmoothingEnabled = true;
    for (const halos of [true, false]) for (const f of fields) this.rasterMs += f.drawTo(ctx, halos);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
}

/** Walls kept by the acts array they were built for, for a caller (a draft's painter, a test) with acts and no wall of its own. */
const made = new WeakMap<object, { key: string; wall: Wall }>();
function wallFor(acts: readonly WallAct[], box: Box, emPx: number): Wall {
  const key = `${box.w}x${box.h}@${emPx}`, had = made.get(acts);
  if (had && had.key === key) return had.wall;
  const wall = Wall.of(acts, { box, emPx });
  made.set(acts, { key, wall });
  return wall;
}

/** The size of the post's text a caller with no measure of its own assumes, px: the board's. */
export const DEFAULT_EM_PX = 15;

/**
 * Paints a wall on `ctx`'s canvas, whose pixels are ceil(box.w * q) by ceil(box.h * q) for q = `wallDensity` (set by the caller), in CSS px of the box:
 * a `Wall` the caller keeps, or the acts of one (built here at the board's text size, each group at its spot). A draft is drawn after it, as no ink of
 * the wall's. A box with no area draws nothing, and what was drawn before is cleared.
 */
export function paintWall(ctx: CanvasRenderingContext2D, box: Box, density: number, wall: Wall | readonly WallAct[], draft: WallAct | null = null): void {
  const w = wall instanceof Wall ? wall : validBox(box) ? wallFor(wall, box, DEFAULT_EM_PX) : null;
  if (!w || !validBox(box)) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height); return; }
  w.paint(ctx, wallDensity(box, density), draft);
}

/** Whether any ink lies under the point (CSS px of the box): in some group's core. Overspray and speckle are not ink. */
export function hitAt(wall: Wall | readonly WallAct[], box: Box, x: number, y: number): boolean {
  if (wall instanceof Wall) return wall.hitAt(x, y);
  return validBox(box) ? wallFor(wall, box, DEFAULT_EM_PX).hitAt(x, y) : false;
}
