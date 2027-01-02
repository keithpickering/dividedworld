/**
 * Deplatformer's tower and the body that climbs it (docs/plans/2027-01-01-deplatformer-plan.md, Task 1), with the bot that shows a
 * tower can be climbed. The two kinds that turn are in turning.ts and the bridge is in bridge.ts. Pure: no DOM, clock or
 * Math.random. y is up; the tower winds round a column at the origin.
 *
 * Every reader has to be given the same tower, and the bot, which says whether one is dealt again, runs in each reader's own
 * browser. Lengths are taken with Math.sqrt, which is exact everywhere, and not with Math.hypot. Math.sin, cos and atan may still
 * differ between browsers in the last digit; what the bot says did not change for any tower tried with them nudged by one.
 */
import { blockAt, blockMiddle, blockWidth, newBlocks, runBridge } from './bridge.ts';
import type { Contact } from './turning.ts';
import { apothemOf, crest, EASE_OUT, FOOTING, HEAD, isTurner, meetTurner, reach, rolledTo, rollerPegs, SETTLING, shovedByPegs, turned, warns } from './turning.ts';

export { turned, warns };

export const STEP = 1 / 120;      // seconds to a step
export const COLUMN = 3.2;        // the column's radius
export const FLOOR = 15;          // the floor's radius
export const R = 0.42, TALL = 1.35;   // the body
export const KINDS = ['slab', 'belt', 'lift', 'bridge', 'slide', 'sink', 'roll', 'spin', 'tick'] as const;
export type Kind = (typeof KINDS)[number];
/** One block of a bridge. */
export interface Block { /** How far it has fallen. */ drop: number; /** How long since it was first stood on. */ load: number; /** How fast it is falling. */ speed: number; /** How long since it gave way. */ gone: number }
/** `a` is its angle about the column, `y` its top's height at rest, `w` and `d` its width and depth. `sag` and `load` are a sinking one's state, and `blocks` a bridge's, left to right, which `step` changes. Only a bridge has `blocks`, and only a roller `pegs`: how far along it each is, from the middle as `lx` is, and on which of its sides. */
export interface Platform { readonly id: number; readonly kind: Kind; readonly a: number; readonly y: number; readonly r: number; readonly w: number; readonly d: number; readonly h: number; readonly phase: number; readonly dir: 1 | -1; sag: number; load: number; readonly blocks?: readonly Block[]; readonly pegs?: readonly { readonly x: number; readonly side: number }[] }
/** `top` is the height of the column's top, where the star is. */
export interface Tower { readonly seed: number; readonly platforms: readonly Platform[]; readonly top: number }
export interface Pose { readonly x: number; readonly y: number; readonly z: number; readonly yaw: number }
/** A wall run into a moment ago: which, the way out of it, the speed it was met with, and how long it is still remembered. */
interface Wall { readonly key: number | 'column'; readonly nx: number; readonly nz: number; readonly vx: number; readonly vz: number; left: number }
export interface Body {
  x: number; y: number; z: number; vx: number; vy: number; vz: number; on: number | 'floor' | 'top' | null; face: number; stun: number; slick: boolean;
  /** Which block of a bridge it stands on. */
  block: number;
  /** How long a jump is still allowed after walking off, and how long a press is still waiting to be used. */
  coyote: number; buffer: number; held: boolean;
  /** The highest since it left the ground, and the height it last stood at. */
  peak: number; stoodAt: number;
  /** Which jump of a run of three it made last (1 or 2), and seconds since it landed. */
  chain: number; since: number;
  /** Seconds left of a skid, and of a kick during which the thumb has little say. */
  skid: number; loose: number;
  /** It makes the first jump alone, as the bot does. */
  plain: boolean;
  /** It has already been said to slip, since it was last on a dry floor. */
  slipping: boolean;
  wall: Wall | null;
  /** The walls kicked off since it last landed. */
  kicked: readonly (number | 'column')[];
}
/** The way to run, in the world, at most 1 long, and whether jump is held. */
export interface Want { readonly x: number; readonly z: number; readonly jump: boolean }
export type Jump = 'jump' | 'double' | 'triple' | 'flip' | 'kick';
/** On a landing: `landed` is how far it fell from its highest, `below` how far it is under where it last stood (less than 0 where it is higher), `on` what it landed on. */
export interface Did { jumped?: Jump; skidded?: true; slipped?: true; landed?: number; below?: number; on?: number | 'floor' | 'top' }

/** Gravity and the fastest fall. */
const GRAVITY = 30, TERMINAL = 26;
/** A full run, and the share of it that counts as running for the third jump and for a skid. */
const RUN = 6.2, BRISK = RUN * 0.6;
/** Upward speeds of the jumps: the second and third come from pressing again soon after landing, the flip from a skid, the kick off a wall. */
const SPEED: Record<Jump, number> = { jump: 11.6, double: 12.9, triple: 15.2, flip: 13.9, kick: 13 };
/** A jump let go of early is cut to this. */
const CUT = 4.5;
/** How fast a kick throws it off the wall, how much of its way along the wall it keeps, and how long the thumb has little say. */
const OUT = 6.8, ALONG = 0.85, LOOSE = 0.28;
/** A flip's way across the ground. */
const FLIP_ACROSS = 4.6;
/** Pressed again within this of landing, the next jump of the run. */
const AGAIN = 0.2;
/** How long after walking off a jump is still allowed. */
const COYOTE = 0.1;
/** How long a press and a wall are each remembered: a tenth of a second between the two. A press is counted down in its own step and in the one after the landing, so it is given those two more; the half step keeps rounding from costing one. */
const BUFFER = 0.1 + 2.5 * STEP, WALL_MEMORY = 0.1 + 0.5 * STEP;
/** Faster than this into a wall is running into it, not brushing it. */
const RUNS_INTO = 1.2;
/** How long a skid lasts. */
const SKID = 0.26;
/** A skid starts where this much is wanted, and the cosine between it and the way it is going is under this: as good as opposite. */
const SKID_ASKS = 0.5, SKID_AGAINST = -0.5;
/** A flip needs this much wanted, to have a way to go. */
const FLIP_ASKS = 0.3;
/** With more than this wanted it turns to face it, this share of the way a second. */
const FACES_AT = 0.15, TURNS = 14;
/** Faster than a walk, goop shoots it forward and spins it about, this many radians a second. */
const WALK = 1, SPINS = 7;
/** How fast the feet take up what is wanted: on goop hardly at all, in a skid slowly, in the air less than on the ground. */
const GRIP = { ground: 16, air: 7, loose: 1, skid: 7, goop: 0.55, stunned: 5 };
/** On goop a run is a third faster, but never faster than this. */
const WHOOSH = 1.35, GOOP_TOP = 9;
/** A stunned throw: how fast out, how much the thing that hit adds, how fast up, and how long it lasts. */
const THROWN = { out: 7.5, along: 2, up: 8, stun: 1.1 };

export function chance(seed: number): () => number {
  /* Math.imul keeps the low bits of the product, which a float multiply rounds away for a large seed. */
  let s = Math.imul(seed, 0x9e3779b1) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function platformsFor(length: number): number {
  return Math.max(12, Math.min(36, 8 + Math.round(length / 88)));
}

/** How far up (0 to 1) each kind may first stand. */
const FIRST_AT: Record<Kind, number> = { slab: 0, belt: 0.12, lift: 0.12, bridge: 0.16, slide: 0.22, sink: 0.3, roll: 0.34, spin: 0.4, tick: 0.45 };
/** How far out from the column's middle a platform stands. */
const ORBIT = 6.4;
const WIDE: Partial<Record<Kind, number>> = { spin: 4.6, belt: 4, bridge: 5.4, roll: 5.2, tick: 3.4 };
const DEEP: Partial<Record<Kind, number>> = { spin: 1.9, bridge: 2.3 };
export const DEPTH = 2.7, THICK = 0.7;
/** A turning bar is narrow end on, so it is placed as if it were this wide, and its ends may sweep its neighbors. */
export const SPIN_PLACED_AS = 2.9;

export function shuffled<T>(items: readonly T[], next: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** The kind of the platform at `id`, taken from the bag. The first two and the last are slabs, and nobody is left waiting for a lift on a bridge that is falling. */
function dealt(bag: Kind[], id: number, count: number, previous: Kind): Kind {
  if (id < 2) return 'slab';
  const at = bag.findIndex((kind) => id / count >= FIRST_AT[kind] && !(id === count - 1 && kind !== 'slab') && !(kind === 'lift' && previous === 'bridge'));
  return at < 0 ? 'slab' : bag.splice(at, 1)[0]!;
}

export function tower(seed: number, count: number): Tower {
  const next = chance(seed);
  /* The angle, seen from the column's middle, of half a platform. */
  const half = (w: number) => Math.atan(w / 2 / ORBIT);
  const platforms: Platform[] = [];
  let bag: Kind[] = [];
  let kind: Kind = 'slab';
  let a = Math.PI / 2 - 0.55;
  let y = 1.1;
  let from = 0;
  for (let id = 0; id < count; id++) {
    if (!bag.length) bag = shuffled(KINDS, next);
    kind = dealt(bag, id, count, kind);
    const some = 3.1 + next() * 0.7;
    const w = WIDE[kind] ?? some;
    const across = kind === 'roll' || kind === 'tick' ? 2 * apothemOf(kind) : null;
    const takes = half(kind === 'spin' ? SPIN_PLACED_AS : w);
    if (id > 0) a -= from + takes;
    from = takes;
    const phase = next() * Math.PI * 2;
    const dir = next() < 0.5 ? -1 : 1;
    platforms.push({
      id, kind, a, y, r: ORBIT, w, d: across ?? DEEP[kind] ?? DEPTH, h: across ?? THICK, phase, dir, sag: 0, load: 0,
      ...(kind === 'bridge' ? { blocks: newBlocks() } : {}),
      ...(kind === 'roll' ? { pegs: rollerPegs() } : {}),
    });
    /* Near edge to near edge is within a plain jump at any point of a mover's swing. */
    from += (1.1 + next() * (0.5 + (id / count) * 0.7)) / ORBIT;
    y += 1.15 + next() * 0.5;
  }
  return { seed, platforms, top: y + 0.2 };
}

/** A lift's rise either side of its height, and a slide's way along its circle either side of its angle, each with its radians a second; and how fast a bar spins. */
const LIFT = { reach: 0.85, rate: 1.15 }, SLIDE = { reach: 1, rate: 0.95 }, SPIN = 0.65;

export function pose(p: Platform, t: number): Pose {
  let a = p.a;
  let y = p.y - p.sag;
  let spun = 0;
  if (p.kind === 'lift') y += Math.sin(t * LIFT.rate + p.phase) * LIFT.reach;
  if (p.kind === 'slide') a += (Math.sin(t * SLIDE.rate + p.phase) * SLIDE.reach) / ORBIT;
  if (p.kind === 'spin') spun = p.dir * t * SPIN + p.phase;
  return { x: Math.cos(a) * p.r, z: Math.sin(a) * p.r, y, yaw: Math.PI / 2 - a + spun };
}

export function into(q: Pose, x: number, z: number): readonly [number, number] {
  const dx = x - q.x;
  const dz = z - q.z;
  const c = Math.cos(q.yaw);
  const s = Math.sin(q.yaw);
  return [dx * c - dz * s, dx * s + dz * c];
}

export function outOf(q: Pose, lx: number, lz: number): readonly [number, number] {
  const c = Math.cos(q.yaw);
  const s = Math.sin(q.yaw);
  return [q.x + lx * c + lz * s, q.z - lx * s + lz * c];
}

/** A block this far down is gone from under a foot. */
const FALLEN = 1.2;
/** A falling block still holds whoever stands on it until it is this far down. */
const HOLDS = 0.5;

export function topAt(p: Platform, lx: number, lz: number, t: number): number | null {
  if (Math.abs(lx) > p.w / 2) return null;
  const top = pose(p, t).y;
  if (isTurner(p)) {
    if (Math.abs(lz) > reach(p, t)) return null;
    return top - apothemOf(p.kind) + crest(p, lz, t).h;
  }
  if (Math.abs(lz) > p.d / 2) return null;
  if (!p.blocks) return top;
  const block = p.blocks[blockAt(p, lx)]!;
  return block.drop > FALLEN ? null : top - block.drop;
}

export function body(): Body {
  return {
    x: 0, y: 0, z: 9.5, vx: 0, vy: 0, vz: 0, on: 'floor', face: Math.PI, stun: 0, slick: false,
    block: 0, coyote: 0, buffer: 0, held: false, peak: 0, stoodAt: 0, chain: 0, since: 9, skid: 0, loose: 0, plain: false, slipping: false, wall: null, kicked: [],
  };
}

/** A sinking platform starts down this long after it is stood on, and how fast it goes down and comes back. */
const SINKS = { after: 0.35, down: 1.5, up: 2.2, clear: 0.1 };

function sink(p: Platform, stoodOn: boolean, dt: number): void {
  p.load = stoodOn ? p.load + dt : 0;
  const speed = stoodOn && p.load > SINKS.after ? SINKS.down : -SINKS.up;
  /* It stops with its underside just off the floor. */
  p.sag = Math.min(Math.max(0, p.y - p.h - SINKS.clear), Math.max(0, p.sag + speed * dt));
}

/** Is the body where a bridge's block would come back. */
function inBlock(p: Platform, i: number, b: Body): boolean {
  if (b.y >= p.y || b.y + TALL <= p.y - p.h) return false;
  /* A bridge never moves, so any time gives its pose. */
  const [lx, lz] = into(pose(p, 0), b.x, b.z);
  return Math.abs(lx - blockMiddle(p, i)) < blockWidth(p) / 2 + R && Math.abs(lz) < p.d / 2 + R;
}

/** How fast a belt carries, a second. */
const BELT = 2;

/** What it stands on takes it along. */
function carry(w: Tower, b: Body, t: number): void {
  if (typeof b.on !== 'number') return;
  const p = w.platforms[b.on]!;
  const before = pose(p, t);
  const after = pose(p, t + STEP);
  let [lx, lz] = into(before, b.x, b.z);
  if (isTurner(p)) lz = rolledTo(lz, b.y - before.y + apothemOf(p.kind), turned(p, t + STEP) - turned(p, t));
  else b.y = after.y - (p.blocks ? p.blocks[b.block]!.drop : 0);
  if (p.kind === 'belt') lx += p.dir * BELT * STEP;
  [b.x, b.z] = outOf(after, lx, lz);
  b.face += after.yaw - before.yaw;
}

/** The feet take up what is wanted, and turning about hard at a run is a skid. */
function steer(b: Body, want: Want, free: boolean, did: Did): void {
  const grounded = b.on !== null;
  const wx = free ? want.x : 0;
  const wz = free ? want.z : 0;
  const speed = Math.sqrt(b.vx * b.vx + b.vz * b.vz);
  const asks = Math.sqrt(wx * wx + wz * wz);
  /* A skid does not go on over goop, so there is no flip off it. */
  b.skid = b.slick ? 0 : Math.max(0, b.skid - STEP);
  const against = asks > SKID_ASKS && speed > BRISK && (wx * b.vx + wz * b.vz) / (speed * asks) < SKID_AGAINST;
  if (grounded && free && !b.slick && !b.skid && against) {
    b.skid = SKID;
    did.skidded = true;
  }
  b.loose = Math.max(0, b.loose - STEP);
  let grip: number;
  if (!free) grip = grounded ? GRIP.stunned : 0;
  else if (grounded) grip = b.slick ? GRIP.goop : b.skid ? GRIP.skid : GRIP.ground;
  else grip = b.loose ? GRIP.loose : GRIP.air;
  const k = Math.min(1, grip * STEP);
  b.vx += (wx * RUN - b.vx) * k;
  b.vz += (wz * RUN - b.vz) * k;
  if (asks > FACES_AT) {
    const turn = Math.atan2(wx, wz) - b.face;
    b.face += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, TURNS * STEP);
  }
}

/** The first step on goop at more than a walk shoots it forward. */
function slip(b: Body, did: Did): void {
  if (b.on === null) return;
  if (!b.slick) {
    b.slipping = false;
    return;
  }
  const speed = Math.sqrt(b.vx * b.vx + b.vz * b.vz);
  if (!b.slipping && speed > WALK) {
    const k = Math.min(WHOOSH, GOOP_TOP / speed);
    b.vx *= k;
    b.vz *= k;
    b.slipping = true;
    did.slipped = true;
  }
  if (speed > WALK) b.face += STEP * SPINS;
}

function leave(b: Body, how: Jump, chain: number, did: Did): void {
  b.vy = SPEED[how];
  b.chain = chain;
  b.buffer = 0;
  b.peak = b.y;
  did.jumped = how;
}

/** However it came by its speed, on goop it goes no faster than the goop lets it. */
function capOnGoop(b: Body): void {
  if (b.on === null || !b.slick) return;
  const speed = Math.sqrt(b.vx * b.vx + b.vz * b.vz);
  if (speed <= GOOP_TOP) return;
  b.vx *= GOOP_TOP / speed;
  b.vz *= GOOP_TOP / speed;
}

/** A press becomes the jump the moment allows. `speed` and `asks` are how fast it was going, and how much is wanted, as the step began. */
function jump(b: Body, want: Want, free: boolean, speed: number, did: Did): void {
  if (want.jump && !b.held) b.buffer = BUFFER;
  b.held = want.jump;
  b.buffer -= STEP;
  const asks = Math.sqrt(want.x * want.x + want.z * want.z);
  if (free && !b.plain && b.buffer > 0 && b.on === null && b.wall && !b.kicked.includes(b.wall.key)) {
    /* Off the wall the way it came in, as a ball goes. */
    const { nx, nz, vx, vz, key } = b.wall;
    const closing = vx * nx + vz * nz;
    b.vx = nx * OUT + (vx - closing * nx) * ALONG;
    b.vz = nz * OUT + (vz - closing * nz) * ALONG;
    b.kicked = [...b.kicked, key];
    b.wall = null;
    b.loose = LOOSE;
    b.face = Math.atan2(b.vx, b.vz);
    b.coyote = 0;
    leave(b, 'kick', 0, did);
  } else if (free && b.buffer > 0 && (b.on !== null || b.coyote > 0)) {
    const flip = !b.plain && b.skid > 0 && asks > FLIP_ASKS;
    const nth = !b.plain && !flip && b.since < AGAIN ? b.chain + 1 : 1;
    const how: Jump = flip ? 'flip' : nth === 3 && speed > BRISK ? 'triple' : nth === 2 ? 'double' : 'jump';
    leave(b, how, how === 'jump' ? 1 : how === 'double' ? 2 : 0, did);
    b.skid = 0;
    b.coyote = 0;
    b.on = null;
    if (flip) {
      b.vx = (want.x / asks) * FLIP_ACROSS;
      b.vz = (want.z / asks) * FLIP_ACROSS;
      b.face = Math.atan2(want.x, want.z);
    }
  } else if (!want.jump && b.vy > CUT && free) {
    b.vy = CUT;
  }
}

/** A body in the air that has run into a wall remembers it a moment, for a kick. */
function ranInto(b: Body, key: number | 'column', nx: number, nz: number): void {
  if (b.on === null && b.vx * nx + b.vz * nz < -RUNS_INTO) b.wall = { key, nx, nz, vx: b.vx, vz: b.vz, left: WALL_MEMORY };
}

/** One solid box of a platform: where its middle is along it, how wide, how far down, and whether it may be stood on. */
interface Box { readonly x: number; readonly w: number; readonly drop: number; readonly holds: boolean; readonly block: number }

/** The boxes of a platform, the one under the body's middle first. Only that one of a bridge's blocks can be stood on. */
function boxes(p: Platform, lx: number): readonly Box[] {
  if (!p.blocks) return [{ x: 0, w: p.w, drop: 0, holds: true, block: 0 }];
  const under = blockAt(p, lx);
  const out: Box[] = [];
  p.blocks.forEach((block, i) => {
    if (block.drop > FALLEN) return;
    const box = { x: blockMiddle(p, i), w: blockWidth(p), drop: block.drop, holds: i === under && block.drop < HOLDS, block: i };
    if (i === under) out.unshift(box);
    else out.push(box);
  });
  return out;
}

/** How far under a box's top a foot may have been a step ago and count as over it, and how far under it may be now and clear the edge. A turner's are wider, since its top moves under the foot. */
const OVER = 0.02, LEDGE = 0.28;

/** What one box does to the body. `lx` is from the box's middle; `top` and `was` are now and a step ago. */
function meetBox(p: Platform, box: Box, top: number, topWas: number, at: { lx: number; lz: number; y: number; was: number; vy: number }, stoodOn: boolean): Contact | null {
  const { lx, lz, y, was, vy } = at;
  const ox = box.w / 2 + R - Math.abs(lx);
  const oz = p.d / 2 + R - Math.abs(lz);
  if (ox <= 0 || oz <= 0) return null;
  const stands = box.holds && ox > R * FOOTING && oz > R * FOOTING;
  /* Standing on it, it is held at the block's own height, which is how a runner steps from a falling block to the next. */
  if (stoodOn) return stands ? { on: top } : null;
  if (y >= top || y + TALL <= top - p.h) return null;
  /* From above: its foot was over the top a step ago, or is so little under it that it would have cleared the edge. */
  if (vy <= SETTLING && stands && (was >= topWas - OVER || y > top - LEDGE)) return { on: top };
  if (was + TALL <= topWas - p.h + HEAD && vy > 0) return { under: top - p.h - TALL };
  return ox < oz ? { push: [Math.sign(lx) * ox, 0] } : { push: [0, Math.sign(lz) * oz] };
}

/** Moves the body out of the platform, or onto it. Gives true where it now stands on it. `was` is the body's height a step ago. */
function meet(p: Platform, b: Body, t: number, was: number, stood: Body['on']): boolean {
  const q = pose(p, t + STEP);
  const stoodOn = stood === p.id;
  const dx = b.x - q.x;
  const dz = b.z - q.z;
  if (dx * dx + dz * dz > REACHES_OUT * REACHES_OUT) return false;
  if (isTurner(p)) {
    let [lx, lz] = into(q, b.x, b.z);
    const [px, pz] = shovedByPegs(p, t + STEP, lx, lz, b.y - q.y + apothemOf(p.kind), { r: R, tall: TALL });
    if (px !== lx || pz !== lz) [b.x, b.z] = outOf(q, px, pz);
    [lx, lz] = [px, pz];
    const contact = meetTurner(p, t + STEP, q.y, { lx, lz, y: b.y, was, vy: b.vy }, { r: R, tall: TALL }, stoodOn);
    return contact !== null && apply(b, p, q, contact, lx, lz);
  }
  /* Only a lift's and a sink's height change, and a sink has moved already. */
  const before = p.kind === 'lift' ? pose(p, t).y : q.y;
  for (const box of boxes(p, into(q, b.x, b.z)[0])) {
    const [lx, lz] = into(q, b.x, b.z);
    const at = { lx: lx - box.x, lz, y: b.y, was, vy: b.vy };
    const contact = meetBox(p, box, q.y - box.drop, before - box.drop, at, stoodOn);
    if (contact === null) continue;
    if (apply(b, p, q, contact, lx, lz)) {
      b.block = box.block;
      return true;
    }
  }
  return false;
}

function apply(b: Body, p: Platform, q: Pose, contact: Contact, lx: number, lz: number): boolean {
  if ('on' in contact) {
    b.y = contact.on;
    return true;
  }
  if ('under' in contact) {
    b.vy = 0;
    b.y = contact.under;
    return false;
  }
  const [dx, dz] = contact.push;
  const length = Math.sqrt(dx * dx + dz * dz);
  if (length > 0) {
    const c = Math.cos(q.yaw);
    const s = Math.sin(q.yaw);
    const ux = dx / length;
    const uz = dz / length;
    ranInto(b, p.id, ux * c + uz * s, -ux * s + uz * c);
    [b.x, b.z] = outOf(q, lx + dx, lz + dz);
  }
  return false;
}

/** No platform can touch a body whose feet are farther than this below its height (a roller is the deepest, and a body is 1.35 tall), or farther than this above it (a lift rises 0.85, and a peg less). */
const REACHES_DOWN = 4, REACHES_UP = 1.5;
/** Nor one this far from its middle, across the ground. */
const REACHES_OUT = 4;
/** How near the column's top counts as coming down on it. */
const TOP_LIP = 0.3;

/**
 * Holds what the solids have done to a body to what its own speed took it this step and an ease more, across. A push is as far
 * as it is in, and one solid's leads into the next (a bridge's blocks one after another), which moved it more than a unit at once;
 * what is left over is taken in the steps after. `x` and `z` are where it was as the step began.
 */
function eased(b: Body, x: number, z: number): void {
  const dx = b.x - x;
  const dz = b.z - z;
  const far = Math.sqrt(dx * dx + dz * dz);
  const most = (Math.sqrt(b.vx * b.vx + b.vz * b.vz) + EASE_OUT) * STEP;
  if (far <= most) return;
  b.x = x + (dx * most) / far;
  b.z = z + (dz * most) / far;
}

/** Everything solid, in turn. Gives what the body stands on. */
function collide(w: Tower, b: Body, t: number, was: number, stood: Body['on']): Body['on'] {
  let on: Body['on'] = null;
  const fromX = b.x - b.vx * STEP;
  const fromZ = b.z - b.vz * STEP;
  for (const p of w.platforms) {
    /* Heights first, which cost nothing, so that only the few platforms near are posed. */
    const above = p.y - p.sag - b.y;
    if (above > REACHES_DOWN || above < -REACHES_UP) continue;
    if (meet(p, b, t, was, stood)) on = p.id;
  }
  /* Before the column and the floor's edge, which it is never to be inside or past. A body standing on a roller is left to its pegs, which shove it at once and no farther than a peg and a body are thick. */
  if (!(typeof stood === 'number' && w.platforms[stood]!.pegs)) eased(b, fromX, fromZ);
  const r = Math.sqrt(b.x * b.x + b.z * b.z) || 1e-6;
  if (r < COLUMN + R) {
    if (b.y >= w.top - TOP_LIP && b.vy <= SETTLING) {
      if (b.y <= w.top && r < COLUMN + R * 0.5) {
        on = 'top';
        b.y = w.top;
      }
    } else if (b.y < w.top) {
      ranInto(b, 'column', b.x / r, b.z / r);
      b.x *= (COLUMN + R) / r;
      b.z *= (COLUMN + R) / r;
    }
  }
  if (b.y <= 0) {
    b.y = 0;
    on = 'floor';
  }
  /* Last, after everything that may have pushed it, in the air as on the ground. */
  const out = Math.sqrt(b.x * b.x + b.z * b.z);
  if (out > FLOOR) {
    b.x *= FLOOR / out;
    b.z *= FLOOR / out;
  }
  return on;
}

export function step(w: Tower, b: Body, t: number, want: Want): Did {
  const did: Did = {};
  carry(w, b, t);
  /* Every sink and bridge moves on, wherever the body is. */
  for (const p of w.platforms) {
    if (p.kind === 'sink') sink(p, b.on === p.id, STEP);
    if (p.blocks) runBridge(p.blocks, b.on === p.id ? b.block : null, STEP, (i) => inBlock(p, i, b));
  }
  const grounded = b.on !== null;
  if (b.stun > 0) b.stun -= STEP;
  const free = b.stun <= 0;
  const speed = Math.sqrt(b.vx * b.vx + b.vz * b.vz);
  steer(b, want, free, did);
  slip(b, did);
  if (b.wall && (b.wall.left -= STEP) <= 0) b.wall = null;
  if (grounded) {
    b.since += STEP;
    b.stoodAt = b.y;
    b.peak = b.y;
    b.kicked = [];
    b.wall = null;
  } else {
    b.coyote -= STEP;
  }
  jump(b, want, free, speed, did);

  const was = b.y;
  if (b.on === null) {
    b.vy = Math.max(-TERMINAL, b.vy - GRAVITY * STEP);
    b.y += b.vy * STEP;
    b.peak = Math.max(b.peak, b.y);
  } else {
    b.vy = 0;
  }
  b.x += b.vx * STEP;
  b.z += b.vz * STEP;

  const stood = b.on;
  const on = collide(w, b, t, was, stood);
  if (on !== null && stood === null) {
    did.landed = b.peak - b.y;
    did.below = b.stoodAt - b.y;
    did.on = on;
    b.vy = 0;
    b.since = 0;
  }
  /* It has walked off. Only that lets it jump from the air, so a body put there by its caller cannot. */
  if (on === null && stood !== null) {
    b.coyote = COYOTE;
    b.peak = b.y;
    b.chain = 0;
  }
  b.on = on;
  capOnGoop(b);
  return did;
}

export function knock(b: Body, dx: number, dz: number): void {
  const r = Math.sqrt(b.x * b.x + b.z * b.z);
  /* At the very middle no way is outward, so one is picked. */
  const ox = r > 0 ? b.x / r : 0;
  const oz = r > 0 ? b.z / r : 1;
  b.on = null;
  b.vx = ox * THROWN.out + dx * THROWN.along;
  b.vz = oz * THROWN.out + dz * THROWN.along;
  b.vy = THROWN.up;
  b.stun = THROWN.stun;
  b.peak = b.y;
  b.chain = 0;
  b.coyote = 0;
  b.buffer = 0;
  b.wall = null;
  b.skid = 0;
  b.loose = 0;
}

export function under(w: Tower, b: Body, t: number): number {
  /* Within the column's radius it can only be over the column. */
  let y = Math.sqrt(b.x * b.x + b.z * b.z) < COLUMN ? w.top : 0;
  for (const p of w.platforms) {
    const [lx, lz] = into(pose(p, t), b.x, b.z);
    const h = topAt(p, lx, lz, t);
    if (h !== null && h <= b.y + 0.1 && h > y) y = h;
  }
  return y;
}

/** How long the bot holds a jump, how far ahead of its feet it looks for an edge, how far out it runs round the tower's foot, and how many seconds ahead it aims at where a platform will be, from the ground and in the air. */
const BOT = { hold: 0.4, looks: 0.35, round: 9.4, ahead: 0.45, aheadInAir: 0.15 };

/** The bot's way to the platform it wants, or up the column's top: where to run, and whether to jump. */
export function botWant(w: Tower, b: Body, t: number, aim: number): { x: number; z: number; leap: boolean } {
  const p = w.platforms[aim];
  const to = p ? pose(p, t + (b.on === null ? BOT.aheadInAir : BOT.ahead)) : { x: 0, z: 0, y: w.top };
  const dx = to.x - b.x;
  const dz = to.z - b.z;
  const far = Math.sqrt(dx * dx + dz * dz);
  let x = dx / (far || 1);
  let z = dz / (far || 1);
  let leap = false;
  /* From the floor, come at the first one from outside, round the column and not through it. */
  if (b.on === 'floor') {
    const r = Math.sqrt(b.x * b.x + b.z * b.z) || 1;
    const ux = b.x / r;
    const uz = b.z / r;
    const off = Math.atan2(ux * to.z - uz * to.x, ux * to.x + uz * to.z);
    if (Math.abs(off) > 0.25) {
      const side = Math.sign(off);
      const out = Math.max(-1, Math.min(1, (BOT.round - r) / 1.5));
      const gx = ux * out - uz * side;
      const gz = uz * out + ux * side;
      const n = Math.sqrt(gx * gx + gz * gz) || 1;
      x = gx / n;
      z = gz / n;
    } else if (far < 3.2 && far > 2.6) {
      leap = true;
    }
  }
  if (typeof b.on === 'number') {
    const me = w.platforms[b.on]!;
    const here = pose(me, t);
    /* A turning one: along its middle, and off its end. */
    if (isTurner(me)) {
      const [tx] = into(here, to.x, to.z);
      const [mx] = into(here, b.x, b.z);
      const end = (Math.sign(tx) * me.w) / 2;
      if (Math.abs(mx - end) > 0.5) {
        const at = outOf(here, end, 0);
        const ax = at[0] - b.x;
        const az = at[1] - b.z;
        const n = Math.sqrt(ax * ax + az * az) || 1;
        const middle = outOf(here, mx, 0);
        x = (at[0] - b.x) / n + (middle[0] - b.x) * 2;
        z = (at[1] - b.z) / n + (middle[1] - b.z) * 2;
        const m = Math.max(1, Math.sqrt(x * x + z * z));
        x /= m;
        z /= m;
      }
    }
    /* At the edge, jump where the next is low enough, and wait where it is not. How far off it is asks nothing: a tower's gaps are all within a jump, and a bot that waited on one would wait for good. */
    const [lx, lz] = into(here, b.x + x * BOT.looks, b.z + z * BOT.looks);
    const edge = Math.abs(lx) > me.w / 2 || Math.abs(lz) > me.d / 2;
    const rise = to.y - b.y;
    if (edge && rise < 1.95) leap = true;
    else if (edge && !(me.kind === 'sink' && rise > 2.1)) {
      x = 0;
      z = 0;
    }
  }
  return { x, z, leap };
}

/** How many of the bot's steps it takes between the places where a run of it may be left. Steps and never the clock, so that every reader's is the same run. */
export const SLICE = 240;

/** Takes every slice, one after another, and gives the answer. */
export function toEnd<T>(run: Generator<void, T>): T {
  let at = run.next();
  while (!at.done) at = run.next();
  return at.value;
}

/** `climbs` a slice at a time. */
export function* climbing(w: Tower, most = 120): Generator<void, number | null> {
  /* Its own copy, since a sink sags and a bridge gives way under it. */
  const own: Tower = { ...w, platforms: w.platforms.map((p) => ({ ...p, ...(p.blocks ? { blocks: p.blocks.map((block) => ({ ...block })) } : {}) })) };
  /* No run of three and no flip comes to the bot by chance. */
  const b: Body = { ...body(), plain: true };
  let aim = 0;
  let hold = 0;
  for (let n = 0; n * STEP < most; n++) {
    if (n > 0 && n % SLICE === 0) yield;
    const t = n * STEP;
    if (typeof b.on === 'number') aim = b.on + 1;
    else if (b.on === 'floor') aim = 0;
    else if (b.on === 'top') return t;
    const { x, z, leap } = botWant(own, b, t, aim);
    if (leap) hold = BOT.hold;
    hold -= STEP;
    step(own, b, t, { x, z, jump: hold > 0 });
  }
  return null;
}

export function climbs(w: Tower, most = 120): number | null {
  return toEnd(climbing(w, most));
}
