/**
 * Deplatformer's climb in 3D, with no drawing (docs/plans/2027-01-01-deplatformer-plan.md, Task 3): the body, the reactions, the
 * ads, the chair, the tape and the clock, a step at a time. Everything that happens is an event for the screen to draw and play.
 * Pure: no DOM, clock or Math.random. The tower is the caller's, and a step changes its sinks and bridges as ever.
 */
import { body, chance, into, knock, outOf, pose, R, STEP, step, TALL, topAt, type Body, type Did, type Jump, type Platform, type Tower, type Want } from './tower.ts';
import { isTurner } from './turning.ts';
import type { AdSpot, Item } from './deal.ts';

export interface Tape { readonly platform: number; readonly lx: number; readonly lz: number; readonly w: number; readonly d: number }
export interface RunOptions {
  readonly tower: Tower;
  readonly items?: readonly Item[];
  readonly ads?: readonly AdSpot[];
  readonly tapes?: readonly Tape[];
  readonly chairs?: 0 | 1 | 2 | 3;
  /** Whether a point of a platform's top is under goop now. */
  readonly wet?: (platform: number, lx: number, lz: number) => boolean;
  /** Whether a kind can be taken now. Asked at the touch. */
  readonly can?: (kind: string) => boolean;
}
export type ItemState = 'there' | 'held' | 'loose' | 'sent';
export type AdState = 'up' | 'off' | 'shut';
export type RunEvent =
  | { readonly is: 'step' | 'skid' | 'slip' | 'star' | 'called' | 'thrown' | 'hit' | 'clang' } | { readonly is: 'jump'; readonly how: Jump }
  | { readonly is: 'land'; readonly fell: number } | { readonly is: 'fall'; readonly fell: number }
  | { readonly is: 'take'; readonly item: number } | { readonly is: 'loose'; readonly item: number; readonly why: 'hit' | 'fall' | 'let go' | 'refused' } | { readonly is: 'back'; readonly item: number }
  | { readonly is: 'shove' | 'off'; readonly ad: number } | { readonly is: 'shut'; readonly ad: number; readonly opened: number | null }
  | { readonly is: 'peel'; readonly tape: number };
export interface Spot { readonly x: number; readonly y: number; readonly z: number }
/** The chair: held up over the reader's shoulder, and then thrown at `mark`, a point of a platform's top. `through` is how far it has come, 0 as it is thrown and 1 as it lands. */
export type Chair = { readonly is: 'raised' } | { readonly is: 'thrown'; readonly on: number; readonly mark: Spot; readonly through: number };
/** How far from the mark's middle it hits, and the size the mark is drawn. */
export const MARK = 0.95;
export interface Run {
  readonly body: Body;
  /** The tower's time, and the climb's: seconds of steps taken. */
  readonly t: number; readonly clock: number;
  readonly falls: number; readonly hits: number; readonly won: boolean;
  readonly items: readonly (Item & { readonly state: ItemState })[];
  readonly ads: readonly (AdSpot & { readonly state: AdState })[];
  readonly chair: Chair | null;
  tick(want: Want): readonly RunEvent[];
  /** Where a reaction is now: on its platform, or in the air. Every height is the tower's own, the floor's 0. */
  spot(item: number): Spot;
  letGo(item: number): readonly RunEvent[];
  sent(item: number): void;
  refused(item: number): readonly RunEvent[];
  /** A press on an ad's X. */
  close(ad: number): readonly RunEvent[];
  pause(): void;
}

/** The middle of the body, over its feet. */
const MIDDLE = 0.75;
/** A reaction is this high over its platform, and bobs by this much at this many radians a second. */
const FLOATS = 0.95, BOB = 0.1, BOBS = 2.4;
/** How near across, and how near the body's middle in height, takes a reaction. */
const TOUCH = { across: 0.78, up: 1.05 };
/** A reaction that has come home is not taken again until the body has been this far from it. */
const CLEAR = 2;
/** How a loose reaction leaves the body: from this high over its feet, so fast up, and up to half `across` either way. */
const THROWS = { from: 1, let: { across: 3, up: 6 }, knocked: { across: 6, up: 7 } };
/** It flies free for so long under this gravity, then home at a speed that grows, losing this share of its own speed a second. */
const FLIGHT_HOME = { free: 0.3, gravity: 14, speed: 5, faster: 26, drag: 5 };
/** A landing this far under where the body last stood is a fall, and one this far from its highest is heard. */
const FALL = 5, HEARD = 0.5;
/** A footfall for every so far run. The first after a jump comes after only a little of that. */
const STRIDE = 1.25, LANDING_STRIDE = 0.9;
/** An ad's window: how wide, thick and tall, how it is turned on its platform, how fast it slides and how high it bounces. */
const AD = { w: 1.4, d: 0.3, h: 1.3, turn: -0.35, push: 3.7, hop: 8.5 };
/** An ad slides off when its middle is this far past an edge, and feet this little over its top still meet it. Only a body running this fast, this much into it, slides it. */
const AD_EDGE = 0.05, AD_RUN = 0.5, AD_INTO = 0.15;
/** One that is come down on from over this share of its height, falling this fast, shuts. */
const AD_TOP = 0.5, AD_FALLING = -1;
/** A closed one in this many (by `n`) opens another, at most so many in a climb, this far aside of the mirror of where it was. Its `n` is this many more than the closed one's, so it opens none itself; two ads may share an `n`. */
const OPENS = { every: 3, rest: 1, most: 3, aside: 0.15, n: 2 };
/** How far past a tape's sides a body stands on it still: along and across. */
const TAPE = { x: 0.35, z: 0.4 };
/** The star hangs this far over the column's top, and is touched from this near; or from the top this near the middle. */
const STAR = { over: 1.5, touch: 1.3, top: 1.5 };

/** Seconds as steps, so that a timer never drifts. */
const steps = (seconds: number) => Math.round(seconds / STEP);
/** Goop stays on the shoes this long on the ground. */
const OILY = steps(0.9);
const CHAIR = {
  first: steps(5), raised: steps(0.2), putAway: steps(1.2), flight: steps(0.8), afterPause: steps(3),
  /** Seconds of the body's run it is aimed ahead by. */
  lead: 0.5,
  /** The mark is kept this far inside the platform's edges. */
  inside: 0.3,
  /** Under this height none is called. */
  low: 2.5,
  /** A body whose feet are this far over or under the mark is still hit. */
  above: 1.15, below: 1.2,
  /** A mark goes down with a bridge's fallen block, and no farther than this. */
  sinks: 1,
};
/** Seconds from a landing to the next call, least and most, by how many chairs there are. */
const BETWEEN = { 1: [5, 10], 2: [4, 8], 3: [3, 6] } as const;
/** What sets the chairs' run of chance and the loose reactions' apart from the deal's. */
const CHAIR_SALT = 211, LOOSE_SALT = 307;

type Loose = { age: number; x: number; y: number; z: number; vx: number; vy: number; vz: number };
type Reaction = Item & { state: ItemState };
type Ad = { -readonly [K in keyof AdSpot]: AdSpot[K] } & { state: AdState };
interface Flight { readonly platform: Platform; readonly lx: number; readonly lz: number; age: number }

const clamp = (v: number, most: number) => Math.max(-most, Math.min(most, v));
const across = (x: number, z: number) => Math.sqrt(x * x + z * z);
const apart = (x: number, y: number, z: number) => Math.sqrt(x * x + y * y + z * z);
/** A roller and a turning block do not stay level. */
const level = (p: Platform) => !isTurner(p);

export function run(o: RunOptions): Run {
  const { tower, tapes = [], chairs = 0, wet, can } = o;
  const b: Body = body();
  const items: Reaction[] = (o.items ?? []).map((item) => ({ ...item, state: 'there' }));
  const ads: Ad[] = (o.ads ?? []).map((ad) => ({ ...ad, state: 'up' }));
  /* What a reaction in the air is doing, and which may not yet be taken again. */
  const loose = new Map<number, Loose>();
  const locked = new Set<number>();
  const peeled = new Set<number>();
  const scatter = chance(tower.seed + LOOSE_SALT);
  const interval = chance(tower.seed + CHAIR_SALT);
  let taken = 0;
  let falls = 0;
  let hits = 0;
  let won = false;
  /* Steps of goop left on the shoes. */
  let oil = 0;
  let walked = 0;
  let opened = 0;
  /* A chair is raised (so many steps), or thrown, or neither, and the next is called at this step or after. */
  let raised: number | null = null;
  let flight: Flight | null = null;
  let due = CHAIR.first;

  const time = () => taken * STEP;
  const standsOn = (): Platform | null => (typeof b.on === 'number' ? tower.platforms[b.on]! : null);

  /* ---- reactions ---- */

  const home = (item: Reaction): Spot => {
    const q = pose(tower.platforms[item.platform]!, time());
    const [x, z] = outOf(q, item.lx, item.lz);
    return { x, y: q.y + FLOATS + Math.sin(time() * BOBS + item.platform) * BOB, z };
  };

  function spot(i: number): Spot {
    const flying = loose.get(i);
    return flying ? { x: flying.x, y: flying.y, z: flying.z } : home(items[i]!);
  }

  function comeLoose(i: number, why: 'hit' | 'fall' | 'let go' | 'refused'): RunEvent {
    const { across: wide, up } = why === 'hit' || why === 'fall' ? THROWS.knocked : THROWS.let;
    items[i]!.state = 'loose';
    locked.add(i);
    loose.set(i, { age: 0, x: b.x, y: b.y + THROWS.from, z: b.z, vx: (scatter() - 0.5) * wide, vy: up, vz: (scatter() - 0.5) * wide });
    return { is: 'loose', item: i, why };
  }

  const shakeLoose = (why: 'hit' | 'fall'): RunEvent[] => items.flatMap((item, i) => (item.state === 'held' ? [comeLoose(i, why)] : []));

  /** Thrown clear, and then home, faster the longer it is out, since its place may be moving. Gives true once it is there. */
  function fly(l: Loose, to: Spot): boolean {
    l.age += STEP;
    const late = l.age - FLIGHT_HOME.free;
    if (late <= 0) {
      l.vy -= FLIGHT_HOME.gravity * STEP;
      l.x += l.vx * STEP;
      l.y += l.vy * STEP;
      l.z += l.vz * STEP;
      return false;
    }
    const dx = to.x - l.x;
    const dy = to.y - l.y;
    const dz = to.z - l.z;
    const far = apart(dx, dy, dz);
    const go = (FLIGHT_HOME.speed + late * FLIGHT_HOME.faster) * STEP;
    if (far <= go) return true;
    const keeps = 1 - FLIGHT_HOME.drag * STEP;
    l.vx *= keeps;
    l.vy *= keeps;
    l.vz *= keeps;
    l.x += l.vx * STEP + (dx / far) * go;
    l.y += l.vy * STEP + (dy / far) * go;
    l.z += l.vz * STEP + (dz / far) * go;
    return false;
  }

  const holds = (kind: string) => items.some((item) => item.state === 'held' && item.kind === kind);
  const touches = (at: Spot) => across(at.x - b.x, at.z - b.z) < TOUCH.across && Math.abs(at.y - (b.y + MIDDLE)) < TOUCH.up;

  function reactions(events: RunEvent[]): void {
    items.forEach((item, i) => {
      const flying = loose.get(i);
      if (flying) {
        if (!fly(flying, home(item))) return;
        loose.delete(i);
        item.state = 'there';
        events.push({ is: 'back', item: i });
        return;
      }
      if (item.state !== 'there') return;
      const at = home(item);
      if (locked.has(i) && apart(at.x - b.x, at.y - b.y, at.z - b.z) > CLEAR) locked.delete(i);
      if (locked.has(i) || !touches(at) || holds(item.kind) || (can && !can(item.kind))) return;
      item.state = 'held';
      events.push({ is: 'take', item: i });
    });
  }

  /* ---- the body ---- */

  /** What the step says happened, as events. */
  function moved(did: Did, events: RunEvent[]): void {
    if (did.jumped) events.push({ is: 'jump', how: did.jumped });
    if (did.skidded) events.push({ is: 'skid' });
    if (did.slipped) events.push({ is: 'slip' });
    if (did.landed === undefined) return;
    if (did.below! > FALL) {
      falls++;
      events.push({ is: 'fall', fell: did.landed }, ...shakeLoose('fall'));
    } else if (did.landed >= HEARD) events.push({ is: 'land', fell: did.landed });
  }

  function goop(): void {
    const p = standsOn();
    const under = p !== null && wet !== undefined && wet(p.id, ...into(pose(p, time()), b.x, b.z));
    if (under) oil = OILY;
    else if (b.on !== null) oil = Math.max(0, oil - 1);
    b.slick = oil > 0;
  }

  function footfalls(events: RunEvent[]): void {
    if (b.on === null) {
      walked = LANDING_STRIDE;
      return;
    }
    walked += across(b.vx, b.vz) * STEP;
    if (walked <= STRIDE) return;
    walked = 0;
    /* One sliding on goop makes no footfall. */
    if (!b.slick) events.push({ is: 'step' });
  }

  function peel(events: RunEvent[]): void {
    const p = standsOn();
    if (!p) return;
    const [lx, lz] = into(pose(p, time()), b.x, b.z);
    tapes.forEach((tape, i) => {
      if (peeled.has(i) || tape.platform !== p.id) return;
      if (Math.abs(lx - tape.lx) >= tape.w / 2 + TAPE.x || Math.abs(lz - tape.lz) >= tape.d / 2 + TAPE.z) return;
      peeled.add(i);
      events.push({ is: 'peel', tape: i });
    });
  }

  /* ---- ads ---- */

  /** High for one who holds jump, and a hop for one who does not, as `step` has it. */
  function bounce(): void {
    b.vy = AD.hop;
    b.on = null;
    b.peak = b.y;
    b.held = true;
  }

  /** One ad against the body: it is shut from above, or slid along by a run into it, and otherwise stands in the way. One who is knocked goes through it. */
  function meet(ad: Ad, i: number, events: RunEvent[]): void {
    const p = tower.platforms[ad.platform]!;
    if (Math.abs(ad.lx) > p.w / 2 + AD_EDGE || Math.abs(ad.lz) > p.d / 2 + AD_EDGE) {
      ad.state = 'off';
      events.push({ is: 'off', ad: i });
      return;
    }
    const q = pose(p, time());
    if (b.y > q.y + AD.h + AD_EDGE || b.y + TALL < q.y || b.stun > 0) return;
    const [lx, lz] = into(q, b.x, b.z);
    /* In the ad's own frame: u along its face and v through it. */
    const cos = Math.cos(AD.turn);
    const sin = Math.sin(AD.turn);
    const dx = lx - ad.lx;
    const dz = lz - ad.lz;
    const u = dx * cos - dz * sin;
    const v = dx * sin + dz * cos;
    const overU = AD.w / 2 + R - Math.abs(u);
    const overV = AD.d / 2 + R - Math.abs(v);
    if (overU <= 0 || overV <= 0) return;
    if (b.vy < AD_FALLING && b.y > q.y + AD.h * AD_TOP) {
      ad.state = 'shut';
      bounce();
      events.push({ is: 'shut', ad: i, opened: null });
      return;
    }
    const overlap = Math.min(overU, overV);
    const nu = overU < overV ? Math.sign(u) || 1 : 0;
    const nv = overU < overV ? 0 : Math.sign(v) || 1;
    /* The way out of it, from the ad to the body, back in the platform's frame. */
    const nx = nu * cos + nv * sin;
    const nz = -nu * sin + nv * cos;
    /* It goes the way the body runs, whichever way it faces, at its own pace, and the body goes no faster. */
    const [runX, runZ] = into(q, q.x + b.vx, q.z + b.vz);
    const fast = across(runX, runZ) || 1;
    const hx = runX / fast;
    const hz = runZ / fast;
    const meets = -(hx * nx + hz * nz);
    const go = fast > AD_RUN && meets > AD_INTO ? Math.min(overlap / meets, AD.push * STEP) : 0;
    const back = overlap - go * meets;
    ad.lx += hx * go;
    ad.lz += hz * go;
    [b.x, b.z] = outOf(q, lx + nx * back, lz + nz * back);
    if (go) events.push({ is: 'shove', ad: i });
  }

  /** Another window, about opposite the one just closed, and on the platform. */
  function another(closed: Ad): number {
    const p = tower.platforms[closed.platform]!;
    const lx = clamp(-closed.lx - OPENS.aside, p.w / 2);
    opened++;
    return ads.push({ platform: closed.platform, n: closed.n + OPENS.n, lx, lz: closed.lz, state: 'up' }) - 1;
  }

  function close(i: number): readonly RunEvent[] {
    const ad = ads[i];
    if (ad?.state !== 'up') return [];
    ad.state = 'shut';
    const opens = ad.n % OPENS.every === OPENS.rest && opened < OPENS.most;
    return [{ is: 'shut', ad: i, opened: opens ? another(ad) : null }];
  }

  /* ---- the chair ---- */

  /** Draws how long until the next, from now. */
  function nextAfter(): void {
    const [least, most] = BETWEEN[chairs as 1 | 2 | 3];
    due = taken + steps(least + interval() * (most - least));
  }

  function markOf({ platform, lx, lz }: Flight): Spot {
    const q = pose(platform, time());
    const [x, z] = outOf(q, lx, lz);
    /* A bridge's block takes the mark down with it. Fallen out of reach of `topAt`, it leaves it at the lowest. */
    return { x, y: Math.max(q.y - CHAIR.sinks, topAt(platform, lx, lz, time()) ?? -Infinity), z };
  }

  /** The chair leaves the hand: its mark is where the body's own run would have it, and stays on its platform. */
  function throwAt(p: Platform): void {
    const q = pose(p, time());
    const [lx, lz] = into(q, b.x + b.vx * CHAIR.lead, b.z + b.vz * CHAIR.lead);
    flight = { platform: p, lx: clamp(lx, p.w / 2 - CHAIR.inside), lz: clamp(lz, p.d / 2 - CHAIR.inside), age: 0 };
    raised = null;
  }

  function lands(mark: Spot, events: RunEvent[]): void {
    events.push({ is: 'clang' });
    const up = b.y - mark.y;
    if (b.stun > 0 || across(b.x - mark.x, b.z - mark.z) >= MARK || up >= CHAIR.above || up <= -CHAIR.below) return;
    hits++;
    /* It flies in from outside the tower, toward the column. */
    const out = across(mark.x, mark.z) || 1;
    knock(b, -mark.x / out, -mark.z / out);
    events.push({ is: 'hit' }, ...shakeLoose('hit'));
  }

  function chair(events: RunEvent[]): void {
    if (!chairs) return;
    const p = standsOn();
    const stands = p !== null && level(p) ? p : null;
    if (flight) {
      flight.age++;
      if (flight.age < CHAIR.flight) return;
      const mark = markOf(flight);
      flight = null;
      nextAfter();
      lands(mark, events);
    } else if (raised !== null) {
      raised++;
      if (stands && raised >= CHAIR.raised) {
        throwAt(stands);
        events.push({ is: 'thrown' });
      } else if (raised >= CHAIR.putAway) {
        raised = null;
        nextAfter();
      }
    } else if (taken >= due && stands && b.y >= CHAIR.low) {
      raised = 0;
      events.push({ is: 'called' });
    }
  }

  function pause(): void {
    raised = null;
    flight = null;
    due = Math.max(due, taken + CHAIR.afterPause);
  }

  /* ---- the clock ---- */

  const atStar = () => apart(b.x, b.y + MIDDLE - tower.top - STAR.over, b.z) < STAR.touch || (b.on === 'top' && across(b.x, b.z) < STAR.top);

  function tick(want: Want): readonly RunEvent[] {
    if (won) return [];
    const events: RunEvent[] = [];
    const did = step(tower, b, time(), want);
    taken++;
    goop();
    moved(did, events);
    footfalls(events);
    reactions(events);
    peel(events);
    ads.forEach((ad, i) => {
      if (ad.state === 'up') meet(ad, i, events);
    });
    chair(events);
    if (atStar()) {
      won = true;
      events.push({ is: 'star' });
    }
    return events;
  }

  return {
    body: b,
    get t() { return time(); },
    get clock() { return time(); },
    get falls() { return falls; },
    get hits() { return hits; },
    get won() { return won; },
    items,
    ads,
    get chair(): Chair | null {
      if (flight) return { is: 'thrown', on: flight.platform.id, mark: markOf(flight), through: flight.age / CHAIR.flight };
      return raised === null ? null : { is: 'raised' };
    },
    tick,
    spot,
    letGo: (i) => (items[i]?.state === 'held' ? [comeLoose(i, 'let go')] : []),
    sent: (i) => {
      if (items[i]?.state === 'held') items[i].state = 'sent';
    },
    refused: (i) => (items[i]?.state === 'held' ? [comeLoose(i, 'refused')] : []),
    close,
    pause,
  };
}
