/**
 * Heads Will Roll's orbit (docs/plans/2026-12-13-heads-will-roll-gravity-design.md, sections 2 to 7): pure TypeScript with no DOM. Given a post's heads
 * (the reaction kinds on it and the React head), the content area's size and the card's settings, it works out where every head is from the clock and
 * projects it to the area. The screen draws what `project()` returns and does nothing else to it.
 *
 * - **Every path is a Kepler ellipse, from the clock.** A head's place is solved from the time (`M = E - e sin E`, by Newton) and never stepped or steered,
 *   so a head is quickest at its path's near point and slowest at its far point, sweeping equal areas in equal times. There are no walls: the camera is
 *   fitted so that the largest possible head is inside the area at every point of the space the paths may reach, and no clamp is left to hide a fault.
 * - **The middle.** The heaviest kind is the planet. A next kind joins it when it has at least `rival` of its mass, up to `settings.suns` heads, and
 *   only as many as the box can clear (#1706): k heads share the middle only if some spacing inside the space clears every point as drawn, else k - 1,
 *   down to the planet alone, and the rest are moons. The middle heads go round the origin (a pair on opposite sides at distances by the other's mass, a
 *   longer row all on one ellipse, each spaced only as wide as clears; a lone planet on a loop wider than itself so every place it covers comes clear
 *   once a trip). An orbit remembers the middles it has searched, so a change that leaves the middle as it was does not search again. The React head
 *   is in the middle only when it is the post's only head.
 * - **Moons.** Every other head goes round `hub()`, the middle heads' center of mass: heavier nearer, the React head farthest out, far points spread from
 *   just past the middle to the area's sides, each path turned and tipped its own way. Their periods follow one law, `period = k x a ^ 1.5`, with `k` the
 *   least that holds both `leastPeriod` and `mostSpeed`.
 * - **A change glides, a resize does not.** When the heads or settings give a head a new path, what is drawn blends from where it was toward the new path
 *   over `settleSeconds`, chained from the blend in hand if another change comes mid-glide, and never moving more than `mostGlide` px per 1/60 s of dt (the cap scales with dt; past
 *   that a head chases its place and arrives late: only a very wide box asks it). `bodies()` is the paths themselves; `project()` is what is drawn.
 *   `setBox` places at once.
 * - **Set-downs** (reduced motion): `setDown(n)` puts every head in its n-th still place, a function of the seed, heads, box, settings and `n` alone,
 *   chosen so no head's center is inside the disc of a nearer head and so any point is clear of the middle heads in one of four in a row. Where no such
 *   place exists (a box too small for its heads) each moon takes the placement that buries fewest (`stillOf`'s fallback). The search is bounded in work, not
 *   just in nodes, so a set-down on any number of kinds finishes at once: the heaviest few moons are searched, the rest placed greedily.
 * - **Depth** is a scale and a stack rank: the camera is tilted as far as the box's height allows, and a head is laid out once at its size.
 *
 * A box is whole px, finite and at most `BOX_MOST` a side: a NaN, an infinity or a negative size acts as 0, and a huge one is clamped.
 *
 * The camera and the spread of the paths are by eye (the plan leaves them to the build): what is held is the laws in the plan's Task 1.
 */

/** What the card's settings give the orbit: `headsWillRoll.overMass`, `.suns` and `.mostTurns`. */
export interface OrbitSettings { readonly overMass: number; readonly suns: number; readonly mostTurns: number }
/** The reel-in's two numbers, `headsWillRoll.reelBase` and `.reelPerSpeed`. */
export interface ReelSettings { readonly reelBase: number; readonly reelPerSpeed: number }

export const ORBIT = {
  /** The settings' defaults (as in `settings.ts`'s `cardSettings`). */
  defaults: { overMass: 2, suns: 2, mostTurns: 0.5, reelBase: 0.8, reelPerSpeed: 0.12 } as OrbitSettings & ReelSettings,
  /** The planet's size: shares of the box, and a ceiling in px. The width share is 0.22, not the design's 0.3, for now (#1695): in a post taller
      than about 39% of its width a 0.3 planet left its moons no room but over it, so there the planet is held to 0.22 of the width, and a post of
      640 x 250 or shorter keeps its planet as designed. */
  planetHeight: 0.56,
  planetWidth: 0.22,
  planetMost: 240,
  /** The power sizes fall away by, the least a head is, and the React head's size, px. */
  fall: 0.8,
  least: 18,
  reactSize: 26,
  /** The share of the planet's mass that puts a head in the middle beside it. */
  rival: 0.6,
  /** A middle head's trip round, seconds. */
  sweepSeconds: 32,
  /** A glide to a new path is over by then, seconds; and the most a head's drawn center moves in one step of 1/60 s, px. */
  settleSeconds: 1.2,
  mostGlide: 16,
  /** The most a moon moves about its hub, px a second in the space; and the least its trip round takes, seconds. */
  mostSpeed: 240,
  leastPeriod: 6,
  /** The most a path is tipped out of the flat: height over flat distance. */
  mostTip: 0.21,
  /** How far a measured law may be from its value in the tests. */
  tolerance: 0.03,
  /** The most a step may be, in seconds (a tab left alone for a while must not throw the heads). */
  mostStep: 0.05,
  /** How strongly the nearer is larger: the share of the space's radius that the scale falls by across it. */
  perspective: 0.2,
  /** The most a path is tipped in play, as height over flat distance (under `mostTip`, so the area's height is spent on the tilt). */
  tipShare: 0.05,
  /** A lone planet's loop, as a share of its size: wide enough that every place it covers comes clear once a trip, no wider (the moons need the room). */
  loopShare: 0.54,
  /** The share of the area's half width the outermost moon's far point should reach (what `cameraFor` opens the tilt for). */
  reachShare: 0.6,
  /** The roll's spin (turns of a rolling ball, 0.6 of them), and how fast it eases. */
  spin: 0.6,
  ease: 3,
} as const;

/** A head the post carries: a reaction kind's live count (an Overreaction kind is `local`), or the React head (`react`, no count). */
export interface HeadSpec { readonly id: string; readonly count: number; readonly local?: boolean; readonly react?: boolean }

/** The box the orbit lives in: the content area's size in px. */
export interface AreaBox { readonly width: number; readonly height: number }

/** A head's mass: its count, an Overreaction's times `overMass`, the React head's none, and never less than one for a kind. */
export function headMass(head: HeadSpec, settings: Pick<OrbitSettings, 'overMass'>): number {
  if (head.react === true) return 0;
  return Math.max(1, head.count) * (head.local === true ? settings.overMass : 1);
}

/** The planet's size: the least of a share of the height, a share of the width and a ceiling, never under `least`. */
export function planetSize(box: AreaBox): number {
  return Math.max(ORBIT.least, Math.min(ORBIT.planetHeight * box.height, ORBIT.planetWidth * box.width, ORBIT.planetMost));
}

/**
 * A head's size in px, before perspective. The React head is `reactSize`, or the planet's size where that is less. A kind is the planet's size times
 * `(mass / top) ^ fall`, never under `least` and never over the planet's size (so a `top` of 0 or under the mass gives the planet's). `top` is the heaviest
 * kind's mass.
 */
export function headSize(mass: number, react: boolean, box: AreaBox, top: number): number {
  const planet = planetSize(box);
  if (react) return Math.min(ORBIT.reactSize, planet);
  const share = top > 0 && mass < top ? Math.pow(Math.max(0, mass) / top, ORBIT.fall) : 1;
  return Math.min(planet, Math.max(ORBIT.least, planet * share));
}

/** How long a reel-in takes: `reelBase + reelPerSpeed x speed`, the speed in the head's own widths a second (design 2.3). */
export function reelSeconds(speed: number, settings: ReelSettings): number {
  return settings.reelBase + settings.reelPerSpeed * Math.max(0, speed);
}

/** One head as the screen draws it. `x` and `y` are its center in the area's px, `size` its laid-out size and `scale` the perspective on top of it. */
export interface ProjectedHead {
  readonly id: string;
  readonly mass: number;
  readonly react: boolean;
  readonly local: boolean;
  readonly size: number;
  readonly x: number;
  readonly y: number;
  readonly scale: number;
  /** Distance from the camera: larger is farther. */
  readonly depth: number;
  /** The stack rank, 0 the farthest and the highest the nearest: the order to write `z-index` in, only when it changes. */
  readonly rank: number;
  /** The head's roll, radians, unwrapped. */
  readonly angle: number;
  /** How fast it moves on the screen, in its own shown widths a second, smoothed over about half a second. */
  readonly speed: number;
}

/** The tab order: the React head last, then the heaviest first, ties by id. The orbit sorts by it and so does the screen's render, so there is one rule. */
export function byMass(a: { readonly id: string; readonly react: boolean; readonly mass: number }, b: { readonly id: string; readonly react: boolean; readonly mass: number }): number {
  return (a.react ? 1 : 0) - (b.react ? 1 : 0) || b.mass - a.mass || (a.id < b.id ? -1 : 1);
}

/** A head's path in the space, for the tests and for anything that wants the orbit's own geometry. */
export interface Body {
  readonly id: string;
  readonly mass: number;
  readonly size: number;
  /** The space: X across, Y up, Z deep, px, the origin the box's middle. */
  readonly X: number;
  readonly Y: number;
  readonly Z: number;
  /** In the middle (the planet and its rivals), or a moon. */
  readonly middle: boolean;
  /**
   * Its path's nearest and farthest flat distance (X and Z alone) from what it goes round: the origin for a middle head, `hub()` for a moon. A set-down in
   * a box too tight for its heads may draw a moon out, so a moon may then stand past `far` (never past the space's bound).
   */
  readonly near: number;
  readonly far: number;
  /** Its trip round, seconds. */
  readonly period: number;
  /** Its speed about what it goes round at this moment, px a second in the space. */
  readonly pace: number;
}

export interface Orbit {
  /** The heads the post carries now. A head already here keeps its place and glides to its new path; a new one starts on its path. */
  setHeads(heads: readonly HeadSpec[]): void;
  /** The content area changed size: every head is placed at once. */
  setBox(box: AreaBox): void;
  /** The card's settings changed. */
  setSettings(settings: Partial<OrbitSettings>): void;
  /** Advance the clock by `dt` seconds (at most `ORBIT.mostStep`). */
  step(dt: number): void;
  /** Every head as drawn, heaviest first with the React head last (the tab order), as of the last step or change. */
  project(): readonly ProjectedHead[];
  /** The paths themselves, in the same order as `project()`. */
  bodies(): readonly Body[];
  /** What the moons go round: the middle heads' center of mass (their masses, each at least 1). */
  hub(): { readonly X: number; readonly Y: number; readonly Z: number };
  /** Puts every head in its n-th still place (n whole, 0 or more), the same whatever steps and changes came before. */
  setDown(n: number): void;
}

// --- Small tools ------------------------------------------------------------------------------------------------------------------------------

const TAU = Math.PI * 2;

/** A small seeded generator, so a test and a replay are the same orbit. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A 32-bit hash of a string (FNV-1a), to give each head and each set-down a generator of its own. */
function hash32(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

/** A generator for a seed and some keys: the same keys give the same numbers, whatever else has happened. */
const rngOf = (seed: number, ...keys: readonly (string | number)[]): (() => number) => mulberry32(hash32(`${seed}|${keys.join('|')}`));

/** The eccentric anomaly of a mean anomaly, by Newton's method on `M = E - e sin E`. */
function solveKepler(mean: number, e: number): number {
  let m = mean % TAU;
  if (m < 0) m += TAU;
  let E = e < 0.8 ? m : Math.PI;
  for (let i = 0; i < 16; i++) {
    const d = (E - e * Math.sin(E) - m) / (1 - e * Math.cos(E));
    E -= d;
    if (Math.abs(d) < 1e-14) break;
  }
  return E;
}

/** An ellipse in the flat (X, Z) with its focus at the origin, turned by `psi`, and tipped: height is `tip` times the flat offset along the direction `tau`. */
interface Ellipse { readonly a: number; readonly e: number; readonly b: number; readonly cp: number; readonly sp: number; readonly sigma: number; readonly tc: number; readonly ts: number }

function makeEllipse(a: number, e: number, psi: number, sigma: number, tip: number, tau: number): Ellipse {
  return { a, e, b: a * Math.sqrt(1 - e * e), cp: Math.cos(psi), sp: Math.sin(psi), sigma, tc: tip * Math.cos(tau), ts: tip * Math.sin(tau) };
}

interface Motion { x: number; y: number; z: number; vx: number; vy: number; vz: number }

/** Where a body is on its ellipse at a mean anomaly, and how fast it moves, for a mean motion `n` (radians a second). */
function motion(el: Ellipse, n: number, mean: number): Motion {
  const E = solveKepler(mean, el.e);
  const cos = Math.cos(E), sin = Math.sin(E);
  const u = el.a * (cos - el.e), v = el.sigma * el.b * sin;
  const rate = n / (1 - el.e * cos);
  const du = -el.a * sin * rate, dv = el.sigma * el.b * cos * rate;
  const x = u * el.cp - v * el.sp, z = u * el.sp + v * el.cp;
  const vx = du * el.cp - dv * el.sp, vz = du * el.sp + dv * el.cp;
  return { x, z, y: el.tc * x + el.ts * z, vx, vz, vy: el.tc * vx + el.ts * vz };
}

/** The fastest a body on an ellipse is, for a mean motion of 1 (so for any `n` it is `n` times this). */
function fastestUnit(el: Ellipse): number {
  let best = 0;
  for (let i = 0; i < 720; i++) {
    const m = motion(el, 1, (i / 720) * TAU);
    best = Math.max(best, Math.hypot(m.vx, m.vy, m.vz));
  }
  return best;
}

// --- The camera ------------------------------------------------------------------------------------------------------------------------------

/**
 * The camera for a box: the tilt, and the radius of the cylinder (flat distance from the origin, and a height) in which every head's center stays. It is
 * fitted so that the planet's size, the largest any head can be, is inside the area at every point of the cylinder: a head may become the planet at any
 * change, and its center does not move when it does.
 */
interface Camera {
  readonly width: number; readonly height: number; readonly cx: number; readonly cy: number;
  readonly sinT: number; readonly cosT: number; readonly Rb: number; readonly Yb: number;
  /** The depth of the nearest point, so that the nearest scale is 1. */
  readonly dmin: number;
}

const TILT_LEAST = 3 * Math.PI / 180;
/** The most the disc is tipped, chosen by eye: past it the picture reads as looking down on a plate, not at a system. */
const TILT_MOST = 58 * Math.PI / 180;
/** The share of the space's radius a path's far point may reach, the rest left for the loop's rounding and a tipped path's height (the camera is fitted at the whole radius). */
const PATH_SHARE = 0.97;
/** A lone planet's eccentricity. */
const LONE_E = 0.06;
/** The most of the widest radius the camera asks for when the box is the limit. */
const NEAR_WIDEST = 0.93;
/** A lone planet's path may use this share of the space's radius, so the moons keep the rest. */
const LONE_SHARE = 0.62;
/**
 * The height the cylinder allows for, as a share of its radius. A head's height is at most `tipShare` times its flat distance from the origin, and a moon's
 * height is its hub's plus its own, each at most `tipShare` times its own flat share of a path that ends within `PATH_SHARE` of the radius: so 0.97 of `tipShare`
 * would hold (probed: law 8 also passes at 1.0 and at 0.97). The extra tenth is margin, not something law 8 needs.
 */
const HEIGHT_SHARE = ORBIT.tipShare * 1.1;

/**
 * How far the system's middle is lifted above the area's middle, px. The nearest head is drawn at full size and the farthest smaller, so the largest head
 * has less room above the middle than below it; `half k / (1 + k)` is that difference (the half size nearest, less its half at the middle's depth), and the system is
 * lifted by half of it, which gives the top and the bottom nearer room, and the tilt can open further, while the mean of what is drawn (which the paths' turns put back on the middle) is not far from it.
 */
function liftOf(half: number, tilt: number): number {
  // 0.5: half the difference, so the room above and below the largest head is shared evenly.
  const k = ORBIT.perspective * Math.cos(tilt);
  return 0.5 * half * k / (1 + k);
}

function fits(width: number, height: number, half: number, tilt: number, Rb: number): boolean {
  const sinT = Math.sin(tilt), cosT = Math.cos(tilt), Yb = HEIGHT_SHARE * Rb, lift = liftOf(half, tilt);
  const dmin = -(Rb * cosT + Yb * sinT);
  for (let i = 0; i < 72; i++) {
    const th = (i / 72) * TAU, X = Rb * Math.cos(th), Z = Rb * Math.sin(th);
    for (const Y of [-Yb, Yb]) {
      const depth = Z * cosT - Y * sinT, up = Y * cosT + Z * sinT;
      const s = (1 + ORBIT.perspective * dmin / Rb) / (1 + ORBIT.perspective * depth / Rb);
      const y = height / 2 - lift - up * s;
      if ((Math.abs(X) + half) * s > width / 2 - 1 || y + half * s > height - 1 || y - half * s < 1) return false;
    }
  }
  return true;
}

function largestRadius(width: number, height: number, half: number, tilt: number): number {
  if (!fits(width, height, half, tilt, 1)) return 0;
  let lo = 1, hi = 4 * (width + height);
  for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (fits(width, height, half, tilt, mid)) lo = mid; else hi = mid; }
  return lo;
}

/** The most a side of the box is, px: past it a set-down's grids would be absurd, and no content area is this large. */
const BOX_MOST = 4096;

/** A box as the orbit takes it: whole px, a non-finite or negative side as 0, a huge one clamped. */
function cleanBox(box: AreaBox): AreaBox {
  const side = (v: number): number => (Number.isFinite(v) ? Math.min(BOX_MOST, Math.max(0, Math.round(v))) : 0);
  return { width: side(box.width), height: side(box.height) };
}

/** The camera for a clean box. Each orbit keeps its own last camera (nothing is shared between orbits). */
function cameraFor(box: AreaBox): Camera {
  const width = box.width, height = box.height;
  const half = planetSize({ width, height }) / 2;
  const widest = largestRadius(width, height, half, TILT_LEAST);
  let tilt = TILT_LEAST, Rb = Math.max(1, widest);
  if (widest >= 1) {
    // As far open as the box's height allows while the paths still have the room a busy post's outermost moon wants: its far point at `reachShare` of the
    // half width past the middle's loop (and never under 0.93 of the widest the box could give, in a box too small to ask more).
    // `loop` is a lone planet's far point (its size, `2 half`, times `loopShare`, times 1 + 0.06, its eccentricity); the radius needed is that, over `PATH_SHARE`.
    // `NEAR_WIDEST` of the widest is the most asked for in a box too small to give more, which keeps the search off the edge where nothing fits.
    const loop = ORBIT.loopShare * 2 * half * (1 + LONE_E);
    const need = Math.min(NEAR_WIDEST * widest, (ORBIT.reachShare * (width / 2) + loop) / PATH_SHARE);
    let lo = TILT_LEAST, hi = TILT_MOST;
    if (largestRadius(width, height, half, hi) >= need) lo = hi;
    else for (let i = 0; i < 18; i++) { const mid = (lo + hi) / 2; if (largestRadius(width, height, half, mid) >= need) lo = mid; else hi = mid; }
    tilt = lo; Rb = largestRadius(width, height, half, tilt) * 0.995;
  }
  const sinT = Math.sin(tilt), cosT = Math.cos(tilt), Yb = HEIGHT_SHARE * Rb;
  const camera: Camera = { width, height, cx: width / 2, cy: height / 2 - (widest >= 1 ? liftOf(half, tilt) : 0) /* a degenerate box (widest < 1) drops the lift on purpose: there is no room to spend */, sinT, cosT, Rb, Yb, dmin: -(Rb * cosT + Yb * sinT) };
  return camera;
}

interface Vec { readonly X: number; readonly Y: number; readonly Z: number }
interface Screen { readonly x: number; readonly y: number; readonly scale: number; readonly depth: number }

function toScreen(cam: Camera, v: Vec): Screen {
  const depth = v.Z * cam.cosT - v.Y * cam.sinT, up = v.Y * cam.cosT + v.Z * cam.sinT;
  const scale = (1 + ORBIT.perspective * cam.dmin / cam.Rb) / (1 + ORBIT.perspective * depth / cam.Rb);
  return { x: cam.cx + v.X * scale, y: cam.cy - up * scale, scale, depth };
}

// --- The paths -------------------------------------------------------------------------------------------------------------------------------

/** One head's path: its place is `rho` times a point of `ellipse` at the mean anomaly `M0 + n t + delta`, about the origin (middle) or about the hub (moon). */
interface Def {
  readonly id: string; readonly react: boolean; readonly local: boolean; readonly mass: number; readonly size: number; readonly middle: boolean;
  /** What its phase is kept by: one key for the whole middle, the id for a moon. */
  readonly key: string;
  readonly ellipse: Ellipse; readonly n: number; readonly M0: number; readonly delta: number; readonly rho: number;
  readonly near: number; readonly far: number; readonly period: number;
}

interface Placed { readonly X: number; readonly Y: number; readonly Z: number; readonly pace: number }
interface Placement { readonly at: readonly Placed[]; readonly hub: Vec }

interface PathSet {
  readonly defs: readonly Def[];
  readonly cam: Camera;
  readonly seed: number;
  /** Every head placed, from a mean anomaly for each, and (in a set-down that has to) a moon's offset from the hub drawn out by a factor. */
  place(meanOf: (def: Def) => number, withMoons?: boolean, scaleOf?: (def: Def) => number): Placement;
  /** The four group phases of the set-downs, worked out once for the set. */
  cycle(): readonly number[];
}

const MIDDLE_KEY = 'middle';
/** The time-mean of a Kepler path's place, as a multiple of a e from its focus (the mean of x about the focus is -3/2 a e). */
const MEAN_OFFSET = 1.5;
/** The turns tried for each moon's path: a ring of 48 leaves a turn within 3.75 degrees of the best, under 7% of its offset off. */
const TURNS = 48;

/** The middle's spacing: its ellipse's size `a` and eccentricity, and each middle head's factor on it (`rho`) and its share of a trip behind the planet. */
interface MiddleShape { readonly e: number; readonly a: number; readonly rho: readonly number[]; readonly delta: readonly number[] }

/** The middle's turn, tip and phase, from the planet's own generator. */
interface MiddleTurn { readonly psi: number; readonly sigma: number; readonly c: number; readonly tau: number; readonly M0: number }

/**
 * The shape of a middle of these heads (heaviest first), or null when no spacing within the space's bound clears every point of the area as drawn
 * (`middleClears`): then the box cannot hold this many in the middle. A lone planet's loop always clears, so a middle of one is never null.
 *
 * The spacing starts from the least that keeps the heads apart and that clears in the flat, and where that does not clear as drawn it is widened by a
 * halving search toward the bound (to within 1% of the way, keeping a spacing that clears). The work: at most nine `middleClears` (the start, the bound,
 * seven halvings) for each count tried, so at most 27 when four rivals step down to two, each a projection of the middle at 48 phases and a pass over the
 * grid points the middle can reach.
 */
function middleShape(cam: Camera, middle: readonly { readonly size: number; readonly mass: number }[], turn: MiddleTurn): MiddleShape | null {
  const k = middle.length, Rb = cam.Rb;
  const first = middle[0]!;
  if (k === 1) {
    // A loop wider than the planet, so every place it covers comes clear once a trip.
    return { e: LONE_E, a: Math.min(ORBIT.loopShare * first.size, LONE_SHARE * Rb / (1 + LONE_E)), rho: [1], delta: [0] };
  }
  const weight = middle.map((h) => Math.max(1, h.mass));
  const total = weight.reduce((x, y) => x + y, 0);
  const sizes = middle.map((h) => h.size);
  let e: number, start: number, most: number, rho: number[], delta: number[];
  if (k === 2) {
    // Opposite sides of the origin, each at a distance by the other's mass: near enough to be apart, far enough that the middle itself comes clear.
    e = 0.1;
    rho = [-weight[1]! / total, weight[0]! / total]; delta = [0, 0];
    const widest = Math.max(...rho.map(Math.abs));
    const apart = ((middle[0]!.size + middle[1]!.size) / 2) * 1.03 / (1 - e);
    const clears = 1.7 * Math.max(total * middle[0]!.size / (2 * weight[1]!), total * middle[1]!.size / (2 * weight[0]!)) / (1 + e);
    most = 0.9 * Rb / (widest * (1 + e));
    // `clears` is reasoned in the flat, where a point between the two heads comes clear when the pair is turned across it. As drawn, the camera squashes
    // the paths toward a line, so there is no across: a point between them comes clear only when both drawn discs are off it at once, which asks each
    // head's drawn reach about the origin for about the sum of the two radii. So the spacing is widened below until it clears as drawn.
    start = Math.min(Math.max(apart, clears), most);
  } else {
    // A row of heads on one ellipse, a share of a trip behind one another, spaced at least so that no two meet.
    e = 0.15;
    rho = middle.map(() => 1); delta = middle.map((_, i) => (i * TAU) / k);
    const unit = makeEllipse(1, e, 0, 1, 0, 0);
    let need = 0;
    for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) {
      let near = Infinity;
      for (let s = 0; s < 360; s++) {
        const p = motion(unit, 1, (s / 360) * TAU + delta[i]!), q = motion(unit, 1, (s / 360) * TAU + delta[j]!);
        near = Math.min(near, Math.hypot(p.x - q.x, p.z - q.z));
      }
      need = Math.max(need, ((middle[i]!.size + middle[j]!.size) / 2) * 1.03 / near);
    }
    most = PATH_SHARE * Rb / (1 + e);
    // Heads that cannot be apart inside the space cannot share the middle.
    if (need > most) return null;
    start = need;
  }
  const clearsAt = (a: number): boolean => middleClears(cam, makeEllipse(a, e, turn.psi, turn.sigma, turn.c, turn.tau), turn.M0, rho, delta, sizes);
  let a = start;
  if (!clearsAt(a)) {
    // The least spacing that clears, to within 1% of the way to `most`. Where even `most` does not, the box is too small for this many to clear.
    if (!clearsAt(most)) return null;
    let lo = a, hi = most;
    for (let i = 0; i < 7; i++) { const mid = (lo + hi) / 2; if (clearsAt(mid)) hi = mid; else lo = mid; }
    a = hi;
  }
  return { e, a, rho, delta };
}

/** A middle's shapes already worked out, by every input `middleShape` reads (`middleKey`): kept per orbit, so nothing is shared between orbits. */
type ShapeMemo = Map<string, MiddleShape | null>;
/** The most shapes an orbit keeps: past it the memo starts again (a busy post's changes come back to a few middles). */
const MEMO_MOST = 64;

/** Everything `middleShape` reads: the camera (a function of the box alone), the middle heads' sizes and masses, and the turn. */
const middleKey = (cam: Camera, middle: readonly { readonly size: number; readonly mass: number }[], turn: MiddleTurn): string =>
  JSON.stringify([cam.width, cam.height, middle.map((h) => [h.size, h.mass]), turn.psi, turn.sigma, turn.c, turn.tau, turn.M0]);

/** `middleShape`, through the orbit's memo: the same inputs give the same shape, searched once. */
function middleShapeOnce(memo: ShapeMemo, cam: Camera, middle: readonly { readonly size: number; readonly mass: number }[], turn: MiddleTurn): MiddleShape | null {
  const key = middleKey(cam, middle, turn);
  if (memo.has(key)) return memo.get(key)!;
  const shape = middleShape(cam, middle, turn);
  if (memo.size >= MEMO_MOST) memo.clear();
  memo.set(key, shape);
  return shape;
}

function buildSet(specs: readonly HeadSpec[], box: AreaBox, cam: Camera, settings: OrbitSettings, seed: number, memo: ShapeMemo = new Map()): PathSet {
  const heads = specs.map((h) => ({ id: h.id, react: h.react === true, local: h.local === true, mass: headMass(h, settings) })).sort(byMass);
  const top = Math.max(0, ...heads.filter((h) => !h.react).map((h) => h.mass));
  const sized = heads.map((h) => ({ ...h, size: headSize(h.mass, h.react, box, top) }));
  const kinds = sized.filter((h) => !h.react);
  const sunCount = Math.max(1, Math.round(settings.suns));
  // The heads that may be in the middle: the heaviest kind, and each next kind in byMass order at the rival share or more, up to `suns`.
  let rivals: typeof sized = [];
  if (kinds.length > 0) {
    rivals = [kinds[0]!];
    for (const k of kinds.slice(1)) {
      if (rivals.length >= sunCount || k.mass < ORBIT.rival * kinds[0]!.mass - 1e-9) break;
      rivals.push(k);
    }
  } else if (sized.length === 1) rivals = sized;
  const Rb = cam.Rb;
  const tip = ORBIT.tipShare;

  // The middle's shape: one ellipse, turned, tipped and phased by the planet's own generator, whoever else is in the middle.
  let middle: typeof sized = [];
  let shapeOf: MiddleShape | null = null;
  const first = rivals[0];
  const rg = rngOf(seed, 'middle', first?.id ?? '');
  const psi = (rg() - 0.5) * 0.7 + (rg() < 0.5 ? 0 : Math.PI);
  const sigma = rg() < 0.5 ? 1 : -1;
  const c = tip * (0.5 + 0.5 * rg()), tau = rg() * TAU, M0 = rg() * TAU;
  // The middle holds as many of the rivals as the box can clear (#1706): k of them only if some spacing within the space's bound leaves every point clear
  // at one of the four set-down phases as drawn (`middleClears`), which the clock also passes through once a trip; otherwise k - 1, down to the planet
  // alone, whose loop always clears. The heads left out are moons.
  for (let k = rivals.length; k >= 1 && shapeOf === null; k--) {
    shapeOf = middleShapeOnce(memo, cam, rivals.slice(0, k), { psi, sigma, c, tau, M0 });
    if (shapeOf) middle = rivals.slice(0, k);
  }
  const moons = sized.filter((h) => !middle.includes(h));
  const defs = new Map<string, Def>();

  // The middle.
  let hubReach = 0;    // the farthest the hub gets from the origin
  let rin = 0;         // the nearest a moon should come to the hub
  if (first && shapeOf) {
    const n = TAU / ORBIT.sweepSeconds;
    const k = middle.length;
    const weight = middle.map((h) => Math.max(1, h.mass));
    const total = weight.reduce((x, y) => x + y, 0);
    const { e, a, rho, delta } = shapeOf;
    const ellipse = makeEllipse(a, e, psi, sigma, c, tau);
    middle.forEach((h, i) => {
      defs.set(h.id, {
        id: h.id, react: h.react, local: h.local, mass: h.mass, size: h.size, middle: true, key: MIDDLE_KEY, ellipse, n, M0, delta: delta[i]!, rho: rho[i]!,
        near: Math.abs(rho[i]!) * a * (1 - e), far: Math.abs(rho[i]!) * a * (1 + e), period: ORBIT.sweepSeconds,
      });
    });
    const reach = Math.max(...middle.map((_, i) => Math.abs(rho[i]!) * a * (1 + e)));
    if (k === 1) { hubReach = reach; rin = first.size / 2 * 1.08 + 4; }
    else if (k === 2) { hubReach = 0; rin = Math.max(...middle.map((h, i) => Math.abs(rho[i]!) * a * (1 + e) + h.size / 2)); }
    else {
      let com = 0;
      for (let s = 0; s < 180; s++) {
        let cx = 0, cz = 0;
        middle.forEach((_, i) => { const m = motion(ellipse, n, (s / 180) * TAU + delta[i]!); cx += weight[i]! * m.x; cz += weight[i]! * m.z; });
        com = Math.max(com, Math.hypot(cx, cz) / total);
      }
      hubReach = Math.max(com, 0.4 * reach);
      rin = reach + Math.max(...middle.map((h) => h.size)) / 2;
    }
  }

  // The moons: far points spread from just past the middle out to the area's sides, heavier nearer, the React head last and farthest.
  if (moons.length > 0) {
    const free = Math.max(1, PATH_SHARE * Rb - hubReach);
    // The nearest a moon comes to the hub, never more than 0.58 of the free span (so the far points still have room beyond it).
    const inner = Math.min(rin, 0.58 * free);
    const shape = moons.map((h) => {
      const rg = rngOf(seed, 'moon', h.id);
      return { e: 0.1 + 0.16 * rg(), psi: rg() * TAU, sigma: rg() < 0.5 ? 1 : -1, c: tip * (0.5 + 0.5 * rg()), tau: rg() * TAU, M0: rg() * TAU };
    });
    // Far points rise in even steps from `farMin` (just past the middle) to the space's edge, each one past the one before it, never a flat run of equal ones.
    // A path is rounder where its near point would be inside `inner` (never under 0.08, law 7's least), and pushed out only where even that is not enough.
    // The first far point: 1.3 times `inner` (a path rounder than its near point needs), at least 0.55 of the free span, and never past 0.85 of it (the rest leave the later steps room).
    const farMin = Math.min(0.85 * free, Math.max(inner * 1.3, 0.55 * free));
    const step = moons.length > 1 ? (free - farMin) / (moons.length - 1) : 0;
    let far = 0;
    const fars = moons.map((_, j) => {
      const spread = farMin + step * j, s = shape[j]!;
      s.e = Math.max(0.08, Math.min(s.e, (spread - inner) / (spread + inner)));
      far = Math.min(free, Math.max(spread, far + (j > 0 ? Math.min(1, step) : 0), inner * (1 + s.e) / (1 - s.e)));
      return far;
    });
    // Each path is turned its own way, picked from a ring of turns so that the paths' mean places (the mean of a Kepler path's place over a trip is 3/2 a e from its focus, away from its far point)
    // cancel and the system stands in the middle of the area: the mean of every head's place is the origin, except for a push along Z that makes the mean
    // of what is drawn the area's middle despite the lift and the perspective (a head drawn nearer is larger and lower on the screen).
    // This is exact only for fewer than 3 middle heads. A row of 3 or more shares one wide ellipse whose mean offset is `k` times 1.5 a e, more than the few moons can
    // cancel, and moving the row's center instead would put a middle head outside its own near and far from the origin.
    const mids = [...defs.values()];
    let want = { x: 0, z: 0 };
    if (first) {
      const d0 = mids[0]!, off = -1.5 * d0.ellipse.a * d0.ellipse.e;
      let sx = 0, sz = 0, hx = 0, hz = 0, hw = 0;
      for (const d of mids) {
        const x = off * d0.ellipse.cp * d.rho, z = off * d0.ellipse.sp * d.rho, w = Math.max(1, d.mass);
        sx += x; sz += z; hx += w * x; hz += w * z; hw += w;
      }
      // The pull: how far up the screen (from the camera's middle) a head on a flat ring of a radius is, on average; and the push on every head's mean Z that puts the mean on the area's middle.
      const heads = mids.length + moons.length;
      const ringUp = (r: number): number => { let sum = 0; for (let i = 0; i < 24; i++) sum += cam.cy - toScreen(cam, { X: 0, Y: 0, Z: r * Math.sin((i / 24) * TAU) }).y; return sum / 24; };
      let pull = mids.reduce((sum, d) => sum + ringUp(d.ellipse.a * Math.abs(d.rho)), 0);
      for (let j = 0; j < moons.length; j++) pull += ringUp(fars[j]! / (1 + shape[j]!.e));
      const push = (heads * (cam.cy - cam.height / 2) - pull) / (heads * cam.sinT * toScreen(cam, { X: 0, Y: 0, Z: 0 }).scale);
      want = { x: -(sx + moons.length * (hx / hw)), z: heads * push - (sz + moons.length * (hz / hw)) };
    }
    const size = (j: number) => MEAN_OFFSET * (fars[j]! / (1 + shape[j]!.e)) * shape[j]!.e;
    const order = moons.map((_, j) => j).sort((x, y) => size(y) - size(x));
    let got = { x: 0, z: 0 };
    for (const j of order) {
      let best = shape[j]!.psi, miss = Infinity;
      for (let r = 0; r < TURNS; r++) {
        const psi = shape[j]!.psi + (r * TAU) / TURNS;
        const m = size(j);
        const x = got.x - m * Math.cos(psi), z = got.z - m * Math.sin(psi);
        const d = Math.hypot(want.x - x, want.z - z);
        if (d < miss - 1e-9) { miss = d; best = psi; }
      }
      shape[j]!.psi = best;
      got = { x: got.x - size(j) * Math.cos(best), z: got.z - size(j) * Math.sin(best) };
    }
    const ellipses = moons.map((_, j) => {
      const s = shape[j]!, f = fars[j]!;
      return makeEllipse(f / (1 + s.e), s.e, s.psi, s.sigma, s.c, s.tau);
    });
    // One law for every period: period = k a^1.5, with k the least that holds the least period and the most speed.
    let kk = 0;
    ellipses.forEach((el) => {
      const a15 = Math.pow(el.a, 1.5);
      kk = Math.max(kk, ORBIT.leastPeriod / a15, (TAU * fastestUnit(el) * 1.001) / (ORBIT.mostSpeed * a15));
    });
    moons.forEach((h, j) => {
      const el = ellipses[j]!;
      const period = kk * Math.pow(el.a, 1.5);
      defs.set(h.id, {
        id: h.id, react: h.react, local: h.local, mass: h.mass, size: h.size, middle: false, key: h.id, ellipse: el, n: TAU / period, M0: shape[j]!.M0, delta: 0, rho: 1,
        near: el.a * (1 - el.e), far: el.a * (1 + el.e), period,
      });
    });
  }

  const ordered = sized.map((h) => defs.get(h.id)!);

  /** The pace a moon would have moving through a place `f` times as far from the hub as its path's own point `m`: the speed of its Kepler path there (vis-viva). */
  function drawnOutPace(d: Def, m: Motion, f: number): number {
    const r = Math.hypot(m.x, m.z), flat = Math.hypot(m.vx, m.vz);
    const through = d.n * d.ellipse.a * Math.sqrt(Math.max(0.04, (2 * d.ellipse.a) / (f * Math.max(r, 1e-9)) - 1));
    return through * (flat > 0 ? Math.hypot(m.vx, m.vy, m.vz) / flat : 1);
  }

  function place(meanOf: (def: Def) => number, withMoons = true, scaleOf: (def: Def) => number = () => 1): Placement {
    const at: Placed[] = new Array(ordered.length);
    let hx = 0, hy = 0, hz = 0, hw = 0;
    ordered.forEach((d, i) => {
      if (!d.middle) return;
      const m = motion(d.ellipse, d.n, meanOf(d) + d.delta);
      const X = d.rho * m.x, Y = d.rho * m.y, Z = d.rho * m.z, w = Math.max(1, d.mass);
      at[i] = { X, Y, Z, pace: Math.abs(d.rho) * Math.hypot(m.vx, m.vy, m.vz) };
      hx += w * X; hy += w * Y; hz += w * Z; hw += w;
    });
    const hub: Vec = hw > 0 ? { X: hx / hw, Y: hy / hw, Z: hz / hw } : { X: 0, Y: 0, Z: 0 };
    if (withMoons) {
      ordered.forEach((d, i) => {
        if (d.middle) return;
        const m = motion(d.ellipse, d.n, meanOf(d));
        const f = scaleOf(d);
        at[i] = { X: hub.X + f * m.x, Y: hub.Y + f * m.y, Z: hub.Z + f * m.z, pace: f === 1 ? Math.hypot(m.vx, m.vy, m.vz) : drawnOutPace(d, m, f) };
      });
    }
    return { at, hub };
  }

  let cycle: readonly number[] | null = null;
  const set: PathSet = {
    defs: ordered, cam, seed, place,
    cycle() { return (cycle ??= groupCycle(ordered, cam, place, (phase) => solveMoons(set, phase, 0, [1, 1.25, 1.5, 1.8]) !== null && solveMoons(set, phase, 1, [1, 1.25, 1.5, 1.8]) !== null)); },
  };
  return set;
}

// --- Set-downs -------------------------------------------------------------------------------------------------------------------------------

const GRID = 8;
/** How many of the best-scoring cycle candidates are tried for a feasible set of moons before the best-scoring is taken as it is. */
const FEASIBLE_TRIES = 4;
/** The moons a set-down searches with forward checking; the rest are placed greedily. */
const SEARCHED = 8;
/** The most work (option checks) one search of a set-down may spend: it bounds time, where a count of nodes does not. */
const WORK_MOST = 60000;
/** How far a disc is drawn out when a place is judged clear, px: a little over what the tests ask, so a set-down is clear by a margin. */
const CLEAR_MARGIN = 2;

interface Disc { readonly id: string; readonly x: number; readonly y: number; readonly r: number; readonly depth: number }

/** The phases a middle is judged at, round its path: the set-downs pick from these, and the clock passes through every one in a trip. */
const PHASES = 48;

/**
 * Whether middle heads at `rho` times the points of `ellipse` (from `M0`, each `delta` behind), of these sizes, clear every grid point of the area as drawn
 * in the four set-down phases the set-downs would pick (`pickFour`, without the moons' say). The clock passes through every one of those phases in a trip,
 * so a middle that clears here clears every point within `sweepSeconds` too. Only the grid points the middle can reach are judged (the rest are clear at
 * every phase), so the work goes with the middle's size and not the box's; a point no phase clears fails it before any pick is made.
 */
function middleClears(cam: Camera, ellipse: Ellipse, M0: number, rho: readonly number[], delta: readonly number[], sizes: readonly number[]): boolean {
  const at: Disc[][] = [];
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let c = 0; c < PHASES; c++) {
    at.push(rho.map((k, i) => {
      const m = motion(ellipse, 1, M0 + (c * TAU) / PHASES + delta[i]!);
      const s = toScreen(cam, { X: k * m.x, Y: k * m.y, Z: k * m.z });
      const d = { id: String(i), x: s.x, y: s.y, r: sizes[i]! * s.scale / 2, depth: s.depth }, r = d.r + CLEAR_MARGIN;
      x0 = Math.min(x0, d.x - r); x1 = Math.max(x1, d.x + r); y0 = Math.min(y0, d.y - r); y1 = Math.max(y1, d.y + r);
      return d;
    }));
  }
  const full = gridOfBox(cam);
  const i0 = Math.max(0, Math.ceil(x0 / GRID)), j0 = Math.max(0, Math.ceil(y0 / GRID));
  const region: Region = { i0, j0, cols: Math.max(0, Math.min(full.cols - 1, Math.floor(x1 / GRID)) - i0 + 1), rows: Math.max(0, Math.min(full.rows - 1, Math.floor(y1 / GRID)) - j0 + 1) };
  if (region.cols * region.rows === 0) return true;
  const options = phaseOptions(region, M0, (phase) => at[Math.round(((phase - M0) / TAU) * PHASES)]!);
  // A point that no usable phase clears cannot be cleared by any four of them.
  const usable = options.some((o) => o.valid) ? options.filter((o) => o.valid) : options;
  const ever = new Uint8Array(region.cols * region.rows);
  for (const o of usable) for (let p = 0; p < ever.length; p++) ever[p]! |= o.clear[p]!;
  if (ever.includes(0)) return false;
  return pickFour(options, () => true).left === 0;
}

/** How many pairs have a center inside the disc of a nearer head (ranked by depth, ties by id, as `project()` ranks). */
function buried(discs: readonly Disc[], margin = 0): number {
  const ranked = [...discs].sort((a, b) => b.depth - a.depth || (a.id < b.id ? -1 : 1));
  let count = 0;
  for (let low = 0; low < ranked.length; low++) for (let high = low + 1; high < ranked.length; high++) {
    const a = ranked[low]!, b = ranked[high]!;
    if (Math.hypot(a.x - b.x, a.y - b.y) < b.r + margin) count++;
  }
  return count;
}

function discsOf(defs: readonly Def[], cam: Camera, at: readonly Placed[], only?: (d: Def) => boolean): Disc[] {
  const out: Disc[] = [];
  defs.forEach((d, i) => {
    if (only && !only(d)) return;
    const s = toScreen(cam, at[i]!);
    out.push({ id: d.id, x: s.x, y: s.y, r: d.size * s.scale / 2, depth: s.depth });
  });
  return out;
}

/** A phase the middle may be set down at: whether it buries a middle head under another, and which grid points it leaves clear (by `CLEAR_MARGIN`). */
interface PhaseOption { readonly phase: number; readonly valid: boolean; readonly clear: Uint8Array }

/** A block of the grid: its first column and row, and how many of each. */
interface Region { readonly i0: number; readonly j0: number; readonly cols: number; readonly rows: number }

/** The whole area's grid. */
function gridOfBox(cam: Camera): Region { return { i0: 0, j0: 0, cols: Math.floor(cam.width / GRID) + 1, rows: Math.floor(cam.height / GRID) + 1 }; }

/** The middle's discs at each of the `PHASES` phases round its path from `M0`, as set-down candidates, judged on the grid points of `region`. */
function phaseOptions(region: Region, M0: number, discsAt: (phase: number) => readonly Disc[]): PhaseOption[] {
  const { cols, rows } = region;
  const options: PhaseOption[] = [];
  for (let c = 0; c < PHASES; c++) {
    const phase = M0 + (c * TAU) / PHASES;
    const discs = discsAt(phase);
    const clear = new Uint8Array(cols * rows).fill(1);
    for (const d of discs) {
      const r = d.r + CLEAR_MARGIN;
      const i0 = Math.max(0, Math.ceil((d.x - r) / GRID) - region.i0), i1 = Math.min(cols - 1, Math.floor((d.x + r) / GRID) - region.i0);
      const j0 = Math.max(0, Math.ceil((d.y - r) / GRID) - region.j0), j1 = Math.min(rows - 1, Math.floor((d.y + r) / GRID) - region.j0);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const dx = (i + region.i0) * GRID - d.x, dy = (j + region.j0) * GRID - d.y;
        if (dx * dx + dy * dy < r * r) clear[j * cols + i] = 0;
      }
    }
    options.push({ phase, valid: buried(discs, 1) === 0, clear });
  }
  return options;
}

/**
 * Four of the options, picked greedily so that every grid point is clear in one of them: only those that bury no middle head (any, where none is such), and
 * of the best-scoring few the first whose moons can all be set down (`workable`). `left` is how many points no pick clears.
 */
function pickFour(options: readonly PhaseOption[], workable: (o: PhaseOption) => boolean): { readonly chosen: readonly number[]; readonly left: number } {
  const usable = options.some((o) => o.valid) ? options.filter((o) => o.valid) : options;
  const seen = new Uint8Array(options[0]!.clear.length);
  const chosen: number[] = [];
  const taken = new Set<PhaseOption>();
  for (let q = 0; q < 4; q++) {
    // The best-scoring candidate whose moons can all be set down; failing any, the best-scoring of all.
    const scored: { o: PhaseOption; score: number }[] = [];
    for (const o of usable) {
      if (taken.has(o)) continue;
      let gain = 0;
      for (let p = 0; p < seen.length; p++) if (seen[p] === 0 && o.clear[p] === 1) gain++;
      // Once nothing is left to clear, prefer the candidate farthest round the path from those taken, for variety.
      const spread = chosen.length === 0 ? 0 : Math.min(...chosen.map((x) => { const d = Math.abs(((o.phase - x) % TAU + TAU) % TAU); return Math.min(d, TAU - d); }));
      scored.push({ o, score: gain * 1000 + spread });
    }
    scored.sort((a, b) => b.score - a.score);
    const best = scored.slice(0, FEASIBLE_TRIES).find((x) => workable(x.o))?.o ?? scored[0]?.o ?? usable[q % usable.length]!;
    taken.add(best);
    chosen.push(best.phase);
    for (let p = 0; p < seen.length; p++) if (best.clear[p] === 1) seen[p] = 1;
  }
  let left = 0;
  for (let p = 0; p < seen.length; p++) if (seen[p] === 0) left++;
  return { chosen, left };
}

/**
 * The four places the middle takes in turn in the set-downs, as phases of its path. Candidates are phases round the path; one that buries a middle head
 * under another is out; four are picked greedily so that every point of the area is clear of the middle in one of them. A window of four set-downs holds
 * each of the four once, so no place stays under a middle head through four in a row.
 */
function groupCycle(defs: readonly Def[], cam: Camera, place: PathSet['place'], feasible: (phase: number) => boolean): readonly number[] {
  const mids = defs.filter((d) => d.middle);
  if (mids.length === 0) return [0, 0, 0, 0];
  const options = phaseOptions(gridOfBox(cam), mids[0]!.M0, (phase) => discsOf(defs, cam, place(() => phase, false).at, (d) => d.middle));
  const works = new Map<PhaseOption, boolean>();
  return pickFour(options, (o) => { let w = works.get(o); if (w === undefined) { w = feasible(o.phase); works.set(o, w); } return w; }).chosen;
}

/** Whether `disc`, placed among `placed`, buries nobody and is not buried: the lower of two heads (the farther, ties by id) must be clear of the higher one's disc. */
function clearAmong(disc: Disc, placed: readonly Disc[]): boolean {
  for (const other of placed) {
    const [low, high] = disc.depth > other.depth || (disc.depth === other.depth && disc.id < other.id) ? [disc, other] : [other, disc];
    if (Math.hypot(low.x - high.x, low.y - high.y) < high.r + 1) return false;
  }
  return true;
}

/** A set-down's moons: each key's mean anomaly, and the factor its offset from the hub is drawn out by (1 on its path). */
interface Still { readonly phase: Map<string, number>; readonly scale: Map<string, number> }

/**
 * Every moon's place for a set-down with the middle at `group`, `salt` hashing where each moon's search starts: a search over a ring of phases for each
 * moon, with forward checking (the moon with fewest places left goes next, and each pick takes from the others the places it would bury), for the
 * first set in which no head's center is under a nearer head's disc. Moons are put on their paths; only a box too small for that (several moons as large as
 * the planet) draws their offsets out, by the factors in `scales`, and never past the space's bound. Null when there is no set within a budget of tries.
 */
function solveMoons(set: PathSet, group: number, salt: number, scales: readonly number[] = [1]): Still | null {
  const base = set.place((d) => (d.middle ? group : d.M0), false);
  const middle = discsOf(set.defs, set.cam, base.at, (d) => d.middle);
  const moons = set.defs.filter((d) => !d.middle);
  const STEPS = 180;
  const cam = set.cam;
  const options = moons.map((d) => {
    const start = TAU * rngOf(set.seed, 'down', salt, d.id)();
    const out: { phase: number; f: number; disc: Disc }[] = [];
    for (const f of scales) for (let i = 0; i < STEPS; i++) {
      const phase = d.M0 + start + (i / STEPS) * TAU;
      const m = motion(d.ellipse, d.n, phase);
      const v = { X: base.hub.X + f * m.x, Y: base.hub.Y + f * m.y, Z: base.hub.Z + f * m.z };
      if (f !== 1 && (Math.hypot(v.X, v.Z) > 0.985 * cam.Rb || Math.abs(v.Y) > 0.98 * cam.Yb)) continue;
      const s = toScreen(cam, v);
      out.push({ phase, f, disc: { id: d.id, x: s.x, y: s.y, r: d.size * s.scale / 2, depth: s.depth } });
    }
    return out;
  });
  type Option = (typeof options)[number][number];
  let work = 0;
  const search = (domains: readonly (readonly Option[])[], left: readonly number[]): Map<number, Option> | null => {
    if (left.length === 0) return new Map();
    let v = left[0]!;
    for (const j of left) if (domains[j]!.length < domains[v]!.length) v = j;
    const rest = left.filter((j) => j !== v);
    for (const o of domains[v]!) {
      work += 1 + rest.reduce((sum, j) => sum + domains[j]!.length, 0);
      if (work > WORK_MOST) return null;
      const next = domains.map((d, j) => (rest.includes(j) ? d.filter((x) => clearAmong(x.disc, [o.disc])) : d));
      if (rest.some((j) => next[j]!.length === 0)) continue;
      const found = search(next, rest);
      if (found) { found.set(v, o); return found; }
      if (work > WORK_MOST) return null;
    }
    return null;
  };
  const start = options.map((os) => os.filter((o) => clearAmong(o.disc, middle)));
  if (start.some((d) => d.length === 0)) return null;
  const head = moons.map((_, i) => i).slice(0, SEARCHED);
  const found = search(start, head);
  if (!found) return null;
  // The moons past the searched ones, lightest last, each take the first place clear of every head set down before it.
  const placed: Disc[] = [...middle, ...[...found.values()].map((o) => o.disc)];
  for (let j = head.length; j < moons.length; j++) {
    let pick: Option | null = null;
    for (const o of start[j]!) {
      work += 1 + placed.length;
      if (work > WORK_MOST) return null;
      if (clearAmong(o.disc, placed)) { pick = o; break; }
    }
    if (!pick) return null;
    found.set(j, pick);
    placed.push(pick.disc);
  }
  return {
    phase: new Map([[MIDDLE_KEY, group], ...moons.map((d, i) => [d.key, found.get(i)!.phase] as const)]),
    scale: new Map(moons.map((d, i) => [d.key, found.get(i)!.f] as const)),
  };
}

/**
 * The n-th set-down: the middle's phase from the cycle, and the moons' from the search, on their paths where that finds a set and drawn out where it has to.
 * Where it finds none (a box too small for its heads) each moon takes the phase that buries fewest of those before it, so the places are still the same
 * each time.
 */
function stillOf(set: PathSet, n: number): Still {
  const group = set.cycle()[((Math.floor(n) % 4) + 4) % 4]!;
  const found = solveMoons(set, group, n) ?? solveMoons(set, group, n, [1, 1.25, 1.5, 1.8]);
  if (found) return found;
  const phase = new Map<string, number>([[MIDDLE_KEY, group]]);
  const base = set.place((d) => (d.middle ? group : d.M0), false);
  const placed = discsOf(set.defs, set.cam, base.at, (d) => d.middle);
  for (const d of set.defs) {
    if (d.middle) continue;
    let best = d.M0, bestDisc: Disc | null = null, fewest = Infinity;
    for (let i = 0; i < 120; i++) {
      const at = d.M0 + (i / 120) * TAU;
      const m = motion(d.ellipse, d.n, at);
      const s = toScreen(set.cam, { X: base.hub.X + m.x, Y: base.hub.Y + m.y, Z: base.hub.Z + m.z });
      const disc: Disc = { id: d.id, x: s.x, y: s.y, r: d.size * s.scale / 2, depth: s.depth };
      const count = placed.filter((p) => !clearAmong(disc, [p])).length;
      if (count < fewest) { fewest = count; best = at; bestDisc = disc; }
    }
    phase.set(d.key, best);
    placed.push(bestDisc!);
  }
  return { phase, scale: new Map() };
}

// --- The orbit -------------------------------------------------------------------------------------------------------------------------------

/** A change of paths: what is drawn blends from the layer before toward this one's places over `settleSeconds`. */
interface Layer { readonly at: (t: number) => Map<string, Vec>; readonly t0: number }

/** How a blend's weight rises: a short ramp up, a steady rise, a short ramp down, so a glide neither starts nor ends with a jolt. */
function ramp(u: number): number {
  const r = 0.1;
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  if (u < r) return (u * u) / (2 * r * (1 - r));
  if (u > 1 - r) return 1 - ((1 - u) * (1 - u)) / (2 * r * (1 - r));
  return (u - r / 2) / (1 - r);
}

interface HeadState { x: number; y: number; angle: number; omega: number; speed: number }

export function createOrbit(initial: AreaBox, options: { readonly seed?: number; readonly settings?: Partial<OrbitSettings> } = {}): Orbit {
  const seed = options.seed ?? 1;
  let box = cleanBox(initial);
  let cam = cameraFor(box);
  let settings: OrbitSettings = { ...ORBIT.defaults, ...options.settings };
  let specs: readonly HeadSpec[] = [];
  /** The middle shapes this orbit has searched, so a change that leaves the middle as it was (a moon's count, a box seen before) does not search again. */
  const memo: ShapeMemo = new Map();
  let set: PathSet = buildSet(specs, box, cam, settings, seed, memo);
  let signature = '';
  let t = 0;
  let layers: Layer[] = [];
  let drawn = new Map<string, Vec>();
  let states = new Map<string, HeadState>();
  let shown: readonly ProjectedHead[] = [];
  /** The set-down in force (its `n`), the phases it put each key at, and the places it put the heads in, until the next step. */
  let still: number | null = null;
  let stillNow: Still | null = null;
  let stillAt: Map<string, Vec> | null = null;

  const clockAt = (s: PathSet) => (time: number): Map<string, Vec> => {
    const placed = s.place((d) => d.M0 + d.n * time);
    return new Map(s.defs.map((d, i) => [d.id, placed.at[i]!]));
  };

  /** The places the layers draw at a time. */
  function fold(time: number): Map<string, Vec> {
    let current = layers[0]!.at(time);
    for (let k = 1; k < layers.length; k++) {
      const next = layers[k]!.at(time);
      const w = ramp((time - layers[k]!.t0) / ORBIT.settleSeconds);
      const out = new Map<string, Vec>();
      for (const [id, to] of next) {
        const from = current.get(id);
        out.set(id, from && w < 1 ? { X: from.X + (to.X - from.X) * w, Y: from.Y + (to.Y - from.Y) * w, Z: from.Z + (to.Z - from.Z) * w } : to);
      }
      current = out;
    }
    return current;
  }

  /** Drop the layers a finished glide has left behind. */
  function prune(): void {
    for (let k = layers.length - 1; k >= 1; k--) {
      if ((t - layers[k]!.t0) / ORBIT.settleSeconds >= 1) { layers = layers.slice(k); return; }
    }
  }

  function refresh(): void {
    const ranked = set.defs.map((d) => ({ d, s: toScreen(set.cam, drawn.get(d.id)!) }));
    const order = [...ranked].sort((a, b) => b.s.depth - a.s.depth || (a.d.id < b.d.id ? -1 : 1));
    const rank = new Map(order.map((r, i) => [r.d.id, i]));
    shown = ranked.map(({ d, s }) => {
      const st = states.get(d.id)!;
      return { id: d.id, mass: d.mass, react: d.react, local: d.local, size: d.size, x: s.x, y: s.y, scale: s.scale, depth: s.depth, rank: rank.get(d.id)!, angle: st.angle, speed: st.speed };
    });
  }

  /** Every head is drawn where it is given, with no glide: a resize, a first placement, a set-down. */
  function placeAtOnce(places: ReadonlyMap<string, Vec>): void {
    const old = states;
    drawn = new Map(places);
    states = new Map();
    for (const d of set.defs) {
      const s = toScreen(set.cam, drawn.get(d.id)!);
      const was = old.get(d.id);
      states.set(d.id, { x: s.x, y: s.y, angle: was?.angle ?? 0, omega: was?.omega ?? 0, speed: was?.speed ?? 0 });
    }
    refresh();
  }

  function setDown(n: number): void {
    still = n;
    stillNow = stillOf(set, n);
    const placed = set.place((d) => stillNow!.phase.get(d.key) ?? d.M0, true, (d) => stillNow!.scale.get(d.key) ?? 1);
    const at = new Map(set.defs.map((d, i) => [d.id, placed.at[i]!] as const));
    stillAt = at;
    layers = [{ at: () => at, t0: t }];
    placeAtOnce(at);
  }

  function rebuild(placeNow: boolean): void {
    set = buildSet(specs, box, cam, settings, seed, memo);
    if (still !== null) { setDown(still); return; }
    if (placeNow || layers.length === 0) {
      layers = [{ at: clockAt(set), t0: t }];
      placeAtOnce(fold(t));
      return;
    }
    prune();
    layers.push({ at: clockAt(set), t0: t });
    if (layers.length > 6) layers.splice(1, 1);
    const now = fold(t);
    const old = states;
    const next = new Map<string, Vec>();
    states = new Map();
    for (const d of set.defs) {
      const v = drawn.get(d.id) ?? now.get(d.id)!;
      next.set(d.id, v);
      const s = toScreen(set.cam, v);
      states.set(d.id, old.get(d.id) ?? { x: s.x, y: s.y, angle: 0, omega: 0, speed: 0 });
    }
    drawn = next;
    refresh();
  }

  /** What is on the paths now: the clock's, or the set-down's. */
  const placementNow = (): Placement => (still !== null ? set.place((d) => stillNow!.phase.get(d.key) ?? d.M0, true, (d) => stillNow!.scale.get(d.key) ?? 1) : set.place((d) => d.M0 + d.n * t));

  function stepOne(dt: number): void {
    if (still !== null) {
      // Leaving a set-down: the heads glide from where they stand to the clock's places.
      const frozen = stillAt!;
      still = null; stillAt = null; stillNow = null;
      layers = [{ at: () => frozen, t0: t }, { at: clockAt(set), t0: t }];
    }
    t += dt;
    prune();
    const want = fold(t);
    const cam = set.cam;
    const cap = ORBIT.mostGlide * Math.max(0.25, dt * 60) * 0.97;
    const roll = settings.mostTurns * TAU;
    const next = new Map<string, Vec>();
    for (const d of set.defs) {
      const target = want.get(d.id)!;
      const prev = drawn.get(d.id) ?? target;
      const from = toScreen(cam, prev);
      // Never more than `mostGlide` px in a step: past that the head chases its place and arrives late.
      let k = 1;
      let v: Vec = target;
      for (let i = 0; i < 5; i++) {
        v = { X: prev.X + (target.X - prev.X) * k, Y: prev.Y + (target.Y - prev.Y) * k, Z: prev.Z + (target.Z - prev.Z) * k };
        const s = toScreen(cam, v);
        const moved = Math.hypot(s.x - from.x, s.y - from.y);
        if (moved <= cap) break;
        k *= (cap / moved) * 0.98;
      }
      next.set(d.id, v);
      const s = toScreen(cam, v);
      const st = states.get(d.id) ?? { x: s.x, y: s.y, angle: 0, omega: 0, speed: 0 };
      const dx = s.x - st.x, dy = s.y - st.y, shownSize = d.size * s.scale;
      // Roll: turned by the sideways travel on the screen over the radius, as a ball rolls along a floor; eased and capped, so a swing reads as a roll.
      const wanted = Math.max(-roll, Math.min(roll, (dx / dt) / Math.max(6, shownSize / 2) * ORBIT.spin));
      st.omega += (wanted - st.omega) * Math.min(1, dt * ORBIT.ease);
      st.angle += st.omega * dt;
      st.speed += (Math.hypot(dx, dy) / dt / Math.max(1, shownSize) - st.speed) * Math.min(1, dt / 0.5);
      st.x = s.x; st.y = s.y;
      states.set(d.id, st);
    }
    drawn = next;
    refresh();
  }

  const signatureOf = (): string => JSON.stringify([specs.map((h) => [h.id, h.count, h.local === true, h.react === true]), settings.overMass, settings.suns, box.width, box.height]);

  return {
    setHeads(heads) {
      specs = heads;
      const next = signatureOf();
      if (next === signature) return;
      signature = next;
      rebuild(false);
    },
    setBox(next) {
      const clean = cleanBox(next);
      if (clean.width === box.width && clean.height === box.height) return;
      box = clean;
      cam = cameraFor(box);
      signature = signatureOf();
      rebuild(true);
    },
    setSettings(next) {
      settings = { ...settings, ...next };
      const sig = signatureOf();
      if (sig === signature) return;
      signature = sig;
      rebuild(false);
    },
    step(dtIn) {
      const dt = Math.max(0, Math.min(ORBIT.mostStep, dtIn));
      if (dt === 0 || set.defs.length === 0) return;
      stepOne(dt);
    },
    project: () => shown,
    bodies() {
      const placed = placementNow();
      return set.defs.map((d, i) => {
        const p = placed.at[i]!;
        return { id: d.id, mass: d.mass, size: d.size, X: p.X, Y: p.Y, Z: p.Z, middle: d.middle, near: d.near, far: d.far, period: d.period, pace: p.pace };
      });
    },
    hub() { return placementNow().hub; },
    setDown,
  };
}
