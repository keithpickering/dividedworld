/**
 * The throw of the paper confetti (docs/plans/2026-12-13-paper-confetti-plan.md, Task 1; the owner's approved bench, 2026-12-13, is
 * docs/research/2026-12-13-confetti/mock/confetti2.ts). A pure module: no DOM, no clock of its own, no import. A throw is a pure function of
 * its seed, its box, its colors and where it comes from, and it moves only when `advance` is told how long has passed, in whole ticks of
 * 1/120 s, so two half-second advances leave what one whole second does and a test can pin any moment.
 *
 * What a piece is. A sheet is a thin slip or punched disc with a face and a paler back, tumbling about an axis in its own plane; `shade` says what
 * it is filled with, lit by one light, so it darkens as it turns from it. Some are foil: dark until the face passes the light, then a flash. A ribbon
 * is a roll thrown with the rest that pays out a chain of 30 points behind it; ribbon that has left the roll is paper (braked hard, falling slowly,
 * wavering), no two neighbors are farther apart than the ribbon between them, so the roll drags its tail after it, and every point comes down and lies
 * on the floor before the ribbon fades.
 *
 * The air. A sheet face-on to its fall is braked hard and edge-on barely; edge-on it also slips sideways along its own plane. That is the flutter,
 * and it comes of the sheet's angle, not of a sine. The throw is a cannon's: fast out, braked, then a slow fall that never passes `mostFall`.
 *
 * What the throw promises whatever the seed. The counts (170 pieces, 3 to 6 ribbons, the shares of foil and discs) are drawn, not left to chance, and
 * the speeds are dealt out in strata (one piece in each 1/n of the range), so "a quarter are above the middle by half a second" is a count the throw
 * makes and not a hope. The ceiling, the sides and the floor are hard walls behind the physics: the throw is worked out so that they are rarely
 * touched, but a law that says "never" is held by a wall and not by tuning. A chain's length is held last, by a pass from the roll outward, for the
 * same reason. Time is counted in whole ticks; each piece's fade is read off the tick number, which makes it a straight line to the last digit.
 *
 * The views `sheets()` and `ribbons()` return are the throw's own, updated in place once at the end of each `advance`: a caller that keeps what
 * it read across an advance keeps a copy.
 */

export const CONFETTI: {
  readonly tick: number;
  readonly count: 170;
  readonly streamers: readonly [3, 6];
  readonly nodes: 30;
  readonly ribbonPx: readonly [110, 220];
  readonly lieSeconds: 1.6;
  readonly fadeSeconds: 0.5;
  readonly mostSeconds: 9;
  readonly boxMaxPx: 900;
  readonly bleedPx: 160;
  readonly sidePx: 120;
  readonly mostFall: 240;
  readonly white: '#ffffff';
  readonly cream: '#f4e9c8';
  readonly gold: '#e2ba00';
  readonly paleGold: '#f3d24a';
  readonly silver: '#d9dde6';
} = {
  tick: 1 / 120,
  count: 170,
  streamers: [3, 6],
  nodes: 30,
  ribbonPx: [110, 220],
  lieSeconds: 1.6,
  fadeSeconds: 0.5,
  mostSeconds: 9,
  boxMaxPx: 900,
  bleedPx: 160,
  sidePx: 120,
  mostFall: 240,
  white: '#ffffff',
  cream: '#f4e9c8',
  gold: '#e2ba00',
  paleGold: '#f3d24a',
  silver: '#d9dde6',
};

export interface Colors { readonly paper: readonly string[]; readonly foil: readonly string[] }
export type From = { readonly kind: 'corners' } | { readonly kind: 'mouth'; readonly x: number; readonly y: number };
export interface Sheet {
  readonly kind: 'slip' | 'disc';
  readonly foil: boolean;
  readonly face: string;
  /** Its middle. */
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  /** Radians, its turn in the screen's plane. */
  readonly spin: number;
  /** Radians, its turn about an axis in its own plane; its face shows while cos(tilt) >= 0. */
  readonly tilt: number;
  readonly alpha: number;
  readonly landed: boolean;
}
export interface Ribbon {
  readonly face: string;
  /** The ribbon paid out so far, in order along it, the roll's end first. */
  readonly points: readonly { readonly x: number; readonly y: number }[];
  /** The ribbon's length between two neighbors, px. */
  readonly seg: number;
  readonly alpha: number;
  readonly landed: boolean;
}
export interface Throw {
  advance(seconds: number): void;
  readonly seconds: number;
  sheets(): readonly Sheet[];
  ribbons(): readonly Ribbon[];
  readonly over: boolean;
}

type Mut<T> = { -readonly [K in keyof T]: T[K] };

const TICK = CONFETTI.tick;
const PER_SECOND = 1 / TICK;
const NODES = CONFETTI.nodes;
/** The ticks a landed piece lies at full alpha, the ticks it takes to fade, and the tick at which everything not yet fading begins to. */
const LIE_TICKS = Math.round(CONFETTI.lieSeconds * PER_SECOND);
const FADE_TICKS = Math.round(CONFETTI.fadeSeconds * PER_SECOND);
const MOST_TICKS = Math.round(CONFETTI.mostSeconds * PER_SECOND);

/** How far short of the top bleed a throw is aimed, so the wall is the exception. */
const AIM_SHORT_PX = 30;
/** A sheet is landed once it is this close to the floor and falling; it lies a little above it, by a piece's own amount. */
const LAND_PX = 2;
const LIE_PX = 2;
/** A ribbon lies half a pixel above the floor, which keeps every lying point inside the 2 px law 14 asks of it. */
const RIBBON_FLOOR_PX = 0.5;
const RIBBON_LYING_PX = 2;

/** How fast a throw leaves: pixels a second for each pixel it is to rise or travel across (the air takes most of it back), tuned by eye on the bench. */
const KY = 3.3;
const KX = 2.4;
const KY_ROLL = 3.0;
const KX_ROLL = 2.2;
const GRAVITY = 900;
/** A ribbon that has left its roll is paper: braked hard and falling slowly. */
const TAIL_DRAG = 3.2;
const TAIL_GRAVITY = 300;
/** The roll's own gravity, heavier than paper's (px/s^2). */
const ROLL_GRAVITY = 480;
/** A sheet's gravity as a share of GRAVITY: what the air leaves of the pull, tuned by eye. */
const SHEET_GRAVITY_SHARE = 0.36;
/** The sideways push an edge-on sheet gets along its own plane (px/s^2), and how fast its fall must be (px/s) for the push to be whole. */
const SLIDE = 330;
const SLIDE_FALL = 120;
/** A ribbon point's sideways waver: its size (px/s^2) and how fast it turns (rad/s). */
const WAVER = 70;
const WAVER_RATE = 3.1;
/** The sideways braking of a ribbon point lying on the floor, so it stops sliding. */
const FLOOR_DRAG = 9;
/** How fast the roll is taken to move (px/s) while the first point is paid out, before there is a point to measure from. */
const ROLL_PAYOUT_SPEED = 400;
/** The seconds after which what is left of a ribbon is paid out together. */
const PAYOUT_SECONDS = 2.5;
/** A point paid out leaves with this share of the roll's velocity. */
const LEFT_BEHIND = 0.25;
/** In the chain's passes, how much of a correction the roll takes (it is heavy) and how much any other point does. */
const ROLL_SHARE = 0.12;
const PEER_SHARE = 0.5;
/** A piece is born, at random, within this many seconds of the start, so the throw is not one instant. */
const BORN_SPREAD_S = 0.14;
/** A mouth's pieces start within this many px of it (a spread), and may travel this far past the box's side. */
const MOUTH_SPREAD_PX = 30;
const MOUTH_ROOM_PX = 90;

/** A small seeded generator (mulberry32). */
function rng(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A number from a play's id (FNV-1a), the same each time. */
export function seedOf(id: string): number {
  let h = 0x811C9DC5;
  for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

/** The colors a throw is made of: each of the card's own colors twice, then white, cream and gold; foil is gold, pale gold and silver. */
export function colorsOf(main: readonly string[]): Colors {
  const kept = main.filter((c) => /^#[0-9a-fA-F]{6}$/.test(c));
  return {
    paper: [...kept.flatMap((c) => [c, c]), CONFETTI.white, CONFETTI.cream, CONFETTI.gold],
    foil: [CONFETTI.gold, CONFETTI.paleGold, CONFETTI.silver],
  };
}

/** A face's three channels, parsed once for each face a throw uses (a handful), because the canvas shades every sheet every frame. */
const faceRgb = new Map<string, readonly [number, number, number]>();
const rgbOf = (face: string): readonly [number, number, number] => {
  let rgb = faceRgb.get(face);
  if (!rgb) {
    const at = (i: number): number => { const v = parseInt(face.slice(i, i + 2), 16); return Number.isNaN(v) ? 0 : v; };
    rgb = [at(1), at(3), at(5)];
    faceRgb.set(face, rgb);
  }
  return rgb;
};

/** The one light, up and to the left and toward the reader. */
const LIGHT = (() => {
  const v = [-0.45, -0.6, 0.66] as const;
  const l = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / l, v[1] / l, v[2] / l] as const;
})();

/** The gray a foil's back is mixed toward: the owner-approved bench's own, a warm gray. */
const FOIL_BACK = [150, 155, 165] as const;

const whole = (v: number): number => Math.min(255, Math.max(0, Math.round(v)));

/**
 * What a sheet is filled with: three whole numbers, 0 to 255. The sheet's normal is tilted about the axis its spin points along; the light's angle
 * to it is `d`, the same for a face and for its back (the back's normal is the face's, turned over), so a back is only ever the same lighting on paler
 * paper. Paper never goes darker than 78% of its face nor lighter than 55% of the way to white. Foil is the bench's: dark (62% to 100% of its face)
 * until `d` is nearly 1, and then it flashes toward white; its back is the same, mixed 40% of the way to a gray, so it never flashes to white.
 * Laws 18 to 20 of the plan hold for the bench's own numbers (law 20 on the three foil faces, checked), so none of them moves a value from it.
 */
export function shade(face: string, foil: boolean, tilt: number, spin: number): readonly [number, number, number] {
  const c = Math.cos(tilt);
  const s = Math.sin(tilt);
  const d = Math.abs(-s * Math.sin(spin) * LIGHT[0] + s * Math.cos(spin) * LIGHT[1] + c * LIGHT[2]);
  const front = c >= 0;
  const base = rgbOf(face);
  const k = foil ? 0.62 + 0.38 * d : 0.8 + 0.2 * d;
  const flash = d ** 18;
  const lift = d ** 6 * 0.22;
  const out: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    let v = base[i]!;
    if (foil) {
      v *= k;
      v += (255 - v) * flash;
      if (!front) v = v * 0.6 + FOIL_BACK[i]! * 0.4;
    } else {
      if (!front) v += (255 - v) * 0.38;
      v *= k;
      v += (255 - v) * lift;
    }
    out[i] = whole(v);
  }
  return out;
}

// ------------------------------------------------------------------ the throw

interface SheetSim {
  readonly view: Mut<Sheet>;
  vx: number; vy: number; vspin: number; vtilt: number;
  readonly bornTick: number;
  /** Where a landed sheet lies, above the floor, and the turn it lies at. */
  readonly lieDy: number; readonly lieTilt: number;
  fadeStart: number;
  dead: boolean;
}

interface RibbonSim {
  readonly view: Mut<Ribbon>;
  /** Points in the order they were paid out: 0 is the roll, which stays 0 for the ribbon's life. The view lists them along the ribbon (see `along`). */
  readonly x: Float64Array; readonly y: Float64Array; readonly vx: Float64Array; readonly vy: Float64Array;
  readonly px: Float64Array; readonly py: Float64Array;
  readonly pool: { x: number; y: number }[];
  out: number;
  readonly seg: number; readonly phase: number;
  age: number;
  readonly bornTick: number;
  fadeStart: number;
  dead: boolean;
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const finite = (v: number, fallback: number): number => (Number.isFinite(v) ? v : fallback);

/** The order a ribbon lies in: the roll, then the newest point out back to the first. */
function along(r: RibbonSim, order: Int32Array): number {
  let n = 0;
  order[n++] = 0;
  for (let i = r.out - 1; i >= 1; i--) order[n++] = i;
  return n;
}

export function confettiThrow(seed: number, box: { readonly w: number; readonly h: number }, colors: Colors, from: From): Throw {
  const W = box.w;
  const H = box.h;
  const sheets: SheetSim[] = [];
  const ribbons: RibbonSim[] = [];
  const sheetViews: Mut<Sheet>[] = [];
  const ribbonViews: Mut<Ribbon>[] = [];

  // The tick the throw has run to, the seconds it has been told, how many pieces still show, and the walls behind the physics.
  let tickNo = 0;
  let seconds = 0;
  let alive = 0;
  let walls = { floor: 0, top: 0, left: 0, right: 0 };
  const order = new Int32Array(NODES);

  if (Number.isFinite(W) && W > 0 && Number.isFinite(H) && H > 0 && colors.paper.length > 0) {
    build();
    alive = sheets.length + ribbons.length;
  }

  function build(): void {
    const R = rng(Math.imul(seed, 7919) | 0);
    const mouth = from.kind === 'mouth';
    const sx = mouth ? clamp(finite(from.x, W / 2), 0, W) : 0;
    const sy = mouth ? clamp(finite(from.y, H), 0, H) : H;
    const floor = H;
    // The throw is worked out against at most 900 px of height; its top is the bleed above the box's top or above that much height, whichever is lower.
    const reach = Math.min(sy, CONFETTI.boxMaxPx) + CONFETTI.bleedPx - AIM_SHORT_PX;
    const top = Math.max(0, sy - CONFETTI.boxMaxPx) - CONFETTI.bleedPx;
    const left = -CONFETTI.sidePx;
    const right = W + CONFETTI.sidePx;

    const nRibbons = CONFETTI.streamers[0] + Math.floor(R() * (CONFETTI.streamers[1] - CONFETTI.streamers[0] + 1));
    const nSheets = CONFETTI.count - nRibbons;
    const hasFoil = colors.foil.length > 0;
    const foilN = hasFoil ? Math.round(nSheets * (0.24 + 0.12 * R())) : 0;
    const discN = Math.round(nSheets * (0.14 + 0.14 * R()));

    /** Indices 0..n-1 dealt in a random order. */
    const deal = (n: number): number[] => {
      const a = Array.from({ length: n }, (_, i) => i);
      for (let i = n - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; }
      return a;
    };
    const foilAt = new Set(deal(nSheets).slice(0, foilN));
    const discAt = new Set(deal(nSheets).slice(0, discN));
    const strata = deal(nSheets);
    const flip = R() < 0.5 ? 1 : 0;

    for (let i = 0; i < nSheets; i++) {
      const foil = foilAt.has(i);
      const kind = discAt.has(i) ? 'disc' : 'slip';
      const pal = foil ? colors.foil : colors.paper;
      const dir = (i + flip) % 2 === 0 ? 1 : -1; // the way it is thrown across the box, so each side gets half
      // How high it is thrown, as a share of the throw's reach: one sheet in every stratum, so the fast ones and the slow ones are counted.
      const u = (strata[i]! + R()) / nSheets;
      const rise = reach * (0.3 + 0.7 * u);
      let x: number;
      let reachX: number;
      if (mouth) {
        x = sx + (R() - 0.5) * MOUTH_SPREAD_PX;
        const room = (dir > 0 ? W - sx : sx) + MOUTH_ROOM_PX;
        reachX = Math.min(rise * Math.tan(0.12 + 0.73 * R()), room * 0.95);
      } else {
        // Two cannons at the bottom corners, aimed up and in; `dir` is the way in.
        x = (dir > 0 ? 0.01 + 0.06 * R() : 0.99 - 0.06 * R()) * W;
        reachX = Math.min(rise * Math.tan(0.12 + 0.75 * R()), W * 0.9);
      }
      const big = R();
      const w = kind === 'disc' ? 6 + big * 4 : 4 + big * 5;
      const h = kind === 'disc' ? w : 9 + R() * 9;
      const bornTick = Math.floor(R() * BORN_SPREAD_S * PER_SECOND);
      const spin = R() * Math.PI * 2;
      const tilt = R() * Math.PI * 2;
      const vspin = (R() - 0.5) * 5;
      const vtilt = (6 + R() * 12) * (R() < 0.5 ? -1 : 1);
      const face = pal[Math.floor(R() * pal.length)]!;
      const lieDy = R() * LIE_PX;
      const lieTilt = Math.PI / 2 - 0.22 + R() * 0.33;
      const view: Mut<Sheet> = { kind, foil, face, x, y: sy, w, h, spin, tilt, alpha: 1, landed: false };
      sheets.push({ view, vx: dir * reachX * KX, vy: -rise * KY, vspin, vtilt, bornTick, lieDy, lieTilt, fadeStart: MOST_TICKS, dead: false });
      sheetViews.push(view);
    }

    const ribbonFlip = R() < 0.5 ? 1 : 0;
    for (let i = 0; i < nRibbons; i++) {
      const dir = (i + ribbonFlip) % 2 === 0 ? 1 : -1;
      const u = (i + R()) / nRibbons;
      const rise = reach * (0.45 + 0.5 * u);
      let x: number;
      let reachX: number;
      if (mouth) {
        x = sx + (R() - 0.5) * MOUTH_SPREAD_PX;
        const room = (dir > 0 ? W - sx : sx) + MOUTH_ROOM_PX;
        reachX = Math.min(rise * Math.tan(0.15 + 0.6 * R()), room * 0.9);
      } else {
        x = (dir > 0 ? 0.01 + 0.06 * R() : 0.99 - 0.06 * R()) * W;
        reachX = Math.min(rise * Math.tan(0.2 + 0.55 * R()), W * 0.8);
      }
      const seg = (CONFETTI.ribbonPx[0] + R() * (CONFETTI.ribbonPx[1] - CONFETTI.ribbonPx[0])) / NODES;
      const face = colors.paper[Math.floor(R() * colors.paper.length)]!;
      const bornTick = Math.floor(R() * BORN_SPREAD_S * PER_SECOND);
      const phase = R() * Math.PI * 2;
      const xs = new Float64Array(NODES).fill(x);
      const ys = new Float64Array(NODES).fill(sy);
      const vxs = new Float64Array(NODES).fill(dir * reachX * KX_ROLL);
      const vys = new Float64Array(NODES).fill(-rise * KY_ROLL);
      const pool = [{ x, y: sy }];
      const view: Mut<Ribbon> = { face, points: pool, seg, alpha: 1, landed: false };
      ribbons.push({
        view, x: xs, y: ys, vx: vxs, vy: vys, px: new Float64Array(NODES), py: new Float64Array(NODES), pool,
        out: 1, seg, phase, age: 0, bornTick, fadeStart: MOST_TICKS, dead: false,
      });
      ribbonViews.push(view);
    }

    walls = { floor, top, left, right };
  }

  function stepSheet(s: SheetSim, n: number): void {
    const v = s.view;
    if (!v.landed && n > s.bornTick) {
      const c = Math.cos(v.tilt);
      const sn = Math.sin(v.tilt);
      // Air: face-on to its fall a sheet is braked hard, edge-on barely; edge-on it also slides along its own plane.
      const speed = Math.hypot(s.vx, s.vy);
      const drag = 1.7 + 1.5 * Math.abs(c);
      s.vx += (-s.vx * drag + Math.sin(2 * v.tilt) * Math.cos(v.spin) * SLIDE * Math.min(1, Math.max(0, s.vy) / SLIDE_FALL + 0.15)) * TICK;
      s.vy += (GRAVITY * SHEET_GRAVITY_SHARE - s.vy * drag) * TICK;
      if (s.vy > CONFETTI.mostFall) s.vy = CONFETTI.mostFall;
      v.x += s.vx * TICK;
      v.y += s.vy * TICK;
      v.tilt += s.vtilt * TICK * (0.55 + Math.min(1, speed / 240));
      v.spin += s.vspin * TICK + sn * c * TICK * 1.5;
      // The walls behind the physics: a piece never leaves the sides or the top bleed.
      if (v.y < walls.top) { v.y = walls.top; if (s.vy < 0) s.vy = 0; }
      if (v.x < walls.left) { v.x = walls.left; if (s.vx < 0) s.vx = 0; }
      if (v.x > walls.right) { v.x = walls.right; if (s.vx > 0) s.vx = 0; }
      if (v.y >= walls.floor - LAND_PX && s.vy > 0) {
        v.y = walls.floor - LAND_PX - s.lieDy;
        v.tilt = s.lieTilt;
        v.landed = true;
        s.vx = s.vy = 0;
        s.fadeStart = Math.min(MOST_TICKS, n + LIE_TICKS);
      }
    }
    const a = n < s.fadeStart ? 1 : Math.max(0, 1 - (n - s.fadeStart) / FADE_TICKS);
    v.alpha = a;
    if (a <= 0) { s.dead = true; alive--; }
  }

  function stepRibbon(r: RibbonSim, n: number): void {
    const v = r.view;
    if (!v.landed && n > r.bornTick) {
      const floor = walls.floor - RIBBON_FLOOR_PX;
      r.age += TICK;
      const out0 = r.out;
      for (let i = 0; i < out0; i++) { r.px[i] = r.x[i]!; r.py[i] = r.y[i]!; }
      // The roll (point 0, while ribbon is still wound on it) is heavy; ribbon that has left it is paper: braked hard, falling slowly, wavering.
      const wound = 1 - out0 / NODES;
      for (let i = 0; i < out0; i++) {
        const roll = i === 0 && out0 < NODES;
        const drag = roll ? 1.0 + 0.5 * (1 - wound) : TAIL_DRAG;
        const g = roll ? ROLL_GRAVITY : TAIL_GRAVITY;
        const down = r.y[i]! >= floor;
        r.vx[i] = r.vx[i]! + (-r.vx[i]! * (down ? FLOOR_DRAG : drag) + (roll || down ? 0 : Math.sin(r.phase + i * 0.5 + r.age * WAVER_RATE) * WAVER)) * TICK;
        r.vy[i] = r.vy[i]! + (g - r.vy[i]! * drag) * TICK;
        r.x[i] = r.x[i]! + r.vx[i]! * TICK;
        r.y[i] = r.y[i]! + r.vy[i]! * TICK;
      }
      // Pay out: the next point leaves the roll once the roll is a segment away from the last one out, and is left behind nearly still. Whatever is
      // left is paid out together once the roll is on the floor or PAYOUT_SECONDS have passed, so a ribbon is whole by 2.7 s.
      while (r.out < NODES) {
        const last = r.out - 1;
        const far = last === 0 ? r.age * ROLL_PAYOUT_SPEED : Math.hypot(r.x[0]! - r.x[last]!, r.y[0]! - r.y[last]!);
        if (far < r.seg && r.y[0]! < floor && r.age < PAYOUT_SECONDS) break;
        const i = r.out;
        r.x[i] = r.x[0]!; r.y[i] = r.y[0]!; r.vx[i] = r.vx[0]! * LEFT_BEHIND; r.vy[i] = r.vy[0]! * LEFT_BEHIND;
        r.px[i] = r.x[i]!; r.py[i] = r.y[i]!;
        r.out += 1;
        r.pool.push({ x: r.x[i]!, y: r.y[i]! });
      }
      const cnt = along(r, order);
      // The chain: a few passes that share the correction between neighbors (the roll is heavy), then a last pass from the roll outward that holds the
      // length and the walls for certain, whatever the passes left.
      for (let pass = 0; pass < 3; pass++) {
        for (let k = 1; k < cnt; k++) {
          const a = order[k - 1]!;
          const b = order[k]!;
          const dx = r.x[b]! - r.x[a]!;
          const dy = r.y[b]! - r.y[a]!;
          const d = Math.hypot(dx, dy);
          if (d <= r.seg || d === 0) continue;
          const wa = a === 0 && r.out < NODES ? ROLL_SHARE : PEER_SHARE;
          const pull = (d - r.seg) / d;
          r.x[a] = r.x[a]! + dx * pull * wa; r.y[a] = r.y[a]! + dy * pull * wa;
          r.x[b] = r.x[b]! - dx * pull * (1 - wa); r.y[b] = r.y[b]! - dy * pull * (1 - wa);
        }
      }
      for (let k = 0; k < cnt; k++) {
        const b = order[k]!;
        r.x[b] = clamp(r.x[b]!, walls.left, walls.right);
        r.y[b] = clamp(r.y[b]!, walls.top, floor);
        if (k === 0) continue;
        const a = order[k - 1]!;
        const dx = r.x[b]! - r.x[a]!;
        const dy = r.y[b]! - r.y[a]!;
        const d = Math.hypot(dx, dy);
        if (d > r.seg) { r.x[b] = r.x[a]! + (dx * r.seg) / d; r.y[b] = r.y[a]! + (dy * r.seg) / d; }
      }
      let lying = r.out === NODES;
      for (let i = 0; i < r.out; i++) {
        r.vx[i] = (r.x[i]! - r.px[i]!) / TICK;
        r.vy[i] = (r.y[i]! - r.py[i]!) / TICK;
        if (Math.abs(r.y[i]! - walls.floor) > RIBBON_LYING_PX) lying = false;
      }
      if (lying) {
        v.landed = true;
        r.fadeStart = Math.min(MOST_TICKS, n + LIE_TICKS);
      }
    }
    const a = n < r.fadeStart ? 1 : Math.max(0, 1 - (n - r.fadeStart) / FADE_TICKS);
    v.alpha = a;
    if (a <= 0) { r.dead = true; alive--; }
  }

  function tick(): void {
    const n = ++tickNo;
    for (const s of sheets) if (!s.dead) stepSheet(s, n);
    for (const r of ribbons) if (!r.dead) stepRibbon(r, n);
  }

  /** The views at the end of an advance: a ribbon's points along it, the roll's end first. */
  function sync(): void {
    for (const r of ribbons) {
      const cnt = along(r, order);
      for (let k = 0; k < cnt; k++) {
        const p = r.pool[k]!;
        p.x = r.x[order[k]!]!;
        p.y = r.y[order[k]!]!;
      }
    }
  }

  return {
    advance(s: number): void {
      if (!Number.isFinite(s) || !(s > 0)) return;
      seconds += s;
      // The ticks that have come due; a tick's worth of drift in the sum is no tick more or less.
      const due = Math.floor(seconds * PER_SECOND + 1e-6);
      let ran = false;
      while (tickNo < due && alive > 0) { tick(); ran = true; }
      if (alive === 0) tickNo = Math.max(tickNo, due);
      if (ran) sync();
    },
    get seconds(): number { return seconds; },
    sheets: () => sheetViews,
    ribbons: () => ribbonViews,
    get over(): boolean { return alive === 0; },
  };
}
