/**
 * The banner toy's world (docs/plans/2026-12-07-fan-site-banner-design.md, section 11; the plan's Task 8): every mushroom on the banner,
 * the `?` blocks that are spent, and the coin, stepped together on one fixed clock so mushrooms meet each other step by step.
 *
 * - A lit `?` block bumped from below goes spent, and a mushroom rises out of its top and walks away from the side the bumper came from.
 * - Two mushrooms whose boxes overlap while moving toward each other both turn; a standing one stays. Ones moving apart are left to part.
 * - One a pointer is held on stays where it is, whatever it was doing (section 18): to the others it is a standing one, which walkers turn at
 *   and a falling one perches on, and it collects no coin. Held for CHARGE_MS it is charged: it squashes, and let go it jumps twice as high
 *   (the `charged` event, once per hold; docs/plans/2026-12-19-mushroom-charge-design.md). It needs frames until then; let go, it resumes, or
 *   acts as a press if the hold was a tap; cancelled, it resumes whatever it was.
 * - A press on one in the air with speed across turns it round, once a jump: landing or a bounce gives the turn back (charge design, section 3).
 * - One whose foot comes down on another's top (or whose top comes up under another's foot) carries that one: the upper perches on its top while
 *   the lower squashes and springs back, then bounces up at a jump's speed plus the lower one's own rise (design, section 13).
 * - The first mushroom, lost to a pit, comes back where it started (body.ts): walking, while another is out; standing, after a game over. One
 *   that rose from a block is gone, and its block lights again.
 * - A coin is on the banner from the start, before any press (section 16), on a tile a mushroom can reach, clear of the banner's content and
 *   of the space over a `?` block; a moving mushroom that touches it collects it, it is counted, and another appears elsewhere: the first
 *   EASY_COINS of a game within a plain jump, the rest anywhere in open sky (section 14). Where no tile is open, none shows until one is.
 *   A block bumped from below collects a coin on the tile just above it, as a touch would (section 17).
 * - A block bumped from below launches each standing, walking or held mushroom whose foot is on its top, any part of it over the block, at half a
 *   jump's speed and its own across (a held one's old speed, and it is no longer held or charged), so it hops and lands as it was (section 19).
 * - The moment no mushroom is on the banner, the game is over: the count goes to 0, and a coin out of a plain jump's reach moves into it.
 *
 * Lengths in tiles, as body.ts gives them; a `Rect` is in the layer's px from its top left (BannerToyProps.clear). Pure: no DOM, no clock;
 * chance comes from the room's `random`.
 */
import type { BannerToyRect } from '../../../../engine/ui/types.ts';
import { cancel as cancelBody, charged, grab as grabBody, letGo as letGoBody, press as pressBody, rise, start, tick, type Body } from './body.ts';
import { solid, type Level } from './level.ts';
import { BODY_H, BODY_W, BOUNCE, CHARGE_SQUASH, CLEAR_PAD, COUNTER, COIN_REACH, DRAW_H, EASY_COINS, DRAW_W, FLOAT_ROW, LAUNCH, MAX_STEPS, ROWS, SQUASH_DEPTH, SQUASH_MS, STEP, TILE, WALK } from './numbers.ts';

export interface Cell { readonly col: number; readonly row: number }
export type Rect = BannerToyRect;
export interface Mushroom {
  readonly id: number;
  readonly body: Body;
  /** The block it rose from, or null for the first mushroom, which comes back from a pit. */
  readonly origin: Cell | null;
  /** While perched: the mushroom it is on, and the milliseconds left before it bounces. */
  readonly perch?: { readonly on: number; readonly ms: number };
}
export interface World {
  /** The first mushroom (id 0) first, then the risen ones in the order they rose. */
  readonly mushrooms: readonly Mushroom[];
  /** The `?` blocks that are spent: each has its mushroom out. */
  readonly spent: readonly Cell[];
  /** The coin, or null while no tile is open for one. */
  readonly coin: Cell | null;
  /** The coins collected this game (design, section 14); 0 again at a game over. */
  readonly coins: number;
  /** The id the next risen mushroom takes. */
  readonly next: number;
  /** Real time not yet stepped, under one STEP. */
  readonly acc: number;
}
/** What the world is stepped in: the level, the layer's height in px, the banner's content boxes, and a source of chance. */
export interface Room { readonly level: Level; readonly height: number; readonly clear: readonly Rect[]; readonly random: () => number }
/** What a step did, for the drawing: blocks to nudge, mushrooms to add and take away, blocks to light again, coins collected, bounces, each game over with the count it ended on, and holds that became charged. */
export interface Events { bumped: Cell[]; spawned: number[]; removed: number[]; relit: Cell[]; collected: Cell[]; bounced: number[]; over: number[]; charged: number[] }

const E = 1e-6;
const same = (a: Cell, b: Cell) => a.col === b.col && a.row === b.row;
const moving = (b: Body) => b.mode === 'walking' || b.mode === 'jumping' || b.mode === 'falling';
const overlap = (a: Rect, b: Rect) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/**
 * The world as a level starts it: the first mushroom standing, every block lit, none counted, and the first coin already out where a room is
 * given (section 16), so the banner shows it as scenery and a hint of the game before anything is pressed. With no room, no coin.
 */
export function begin(l: Level, r?: Room): World {
  const w: World = { mushrooms: [{ id: 0, body: start(l), origin: null }], spent: [], coin: null, coins: 0, next: 1, acc: 0 };
  return r ? { ...w, coin: placeCoin(w, r) } : w;
}

/** A press on mushroom `id` (body.ts's press: standing it walks, walking it jumps, in the air with its turn it turns round, else nothing). */
export function press(w: World, id: number, l: Level): World {
  const m = w.mushrooms.find((x) => x.id === id);
  if (!m) return w;
  const body = pressBody(m.body, l);
  return body === m.body ? w : { ...w, mushrooms: w.mushrooms.map((x) => (x === m ? { ...x, body } : x)) };
}

/** A pointer or key goes down on mushroom `id` (body.ts's grab): standing or walking, it is held where it is; else the same world. */
export function grab(w: World, id: number): World {
  const m = w.mushrooms.find((x) => x.id === id);
  if (!m) return w;
  const body = grabBody(m.body);
  return body === m.body ? w : { ...w, mushrooms: w.mushrooms.map((x) => (x === m ? { ...x, body } : x)) };
}

/** The hold on mushroom `id` ends (body.ts's letGo): charged, it jumps at SUPER_JUMP; else it resumes, or with `tap` acts as a press from where it was held; one not held leaves the world as it is. */
export function letGo(w: World, id: number, l: Level, tap: boolean): World {
  const m = w.mushrooms.find((x) => x.id === id);
  if (!m) return w;
  const body = letGoBody(m.body, l, tap);
  return body === m.body ? w : { ...w, mushrooms: w.mushrooms.map((x) => (x === m ? { ...x, body } : x)) };
}

/** The hold on mushroom `id` ends without a release (body.ts's cancel): it resumes as it was, charged or not; one not held leaves the world as it is. */
export function cancel(w: World, id: number): World {
  const m = w.mushrooms.find((x) => x.id === id);
  if (!m) return w;
  const body = cancelBody(m.body);
  return body === m.body ? w : { ...w, mushrooms: w.mushrooms.map((x) => (x === m ? { ...x, body } : x)) };
}

/**
 * How far mushroom `id` is squashed now, as a share of its height: 0, or while one perches on it, a swell to SQUASH_DEPTH and back over the perch,
 * so it springs back up as the one on it bounces; CHARGE_SQUASH while it is held charged, the larger of the two when both. The drawing squashes
 * it by this and lowers the one on it by as much.
 */
export function squashOf(w: World, id: number): number {
  const held = w.mushrooms.some((m) => m.id === id && charged(m.body)) ? CHARGE_SQUASH : 0;
  const on = w.mushrooms.find((m) => m.perch?.on === id);
  if (!on?.perch) return held;
  return Math.max(held, SQUASH_DEPTH * Math.sin(Math.PI * Math.min(1, Math.max(0, 1 - on.perch.ms / SQUASH_MS))));
}

/** How far across, in tiles, two mushrooms already in each other must overlap for the higher to be set on the other's top: more than walkers turning at a touch ever do (they turn within a step's travel, 0.05). */
const LANDING_TANGLE = 0.2;

/** A mushroom with its perch taken away. */
const unperched = (m: Mushroom): Mushroom => ({ id: m.id, body: m.body, origin: m.origin });

/** Whether a body's box, at its place, is inside a solid tile. */
function inside(l: Level, x: number, y: number): boolean {
  for (let c = Math.floor(x + E); c <= Math.floor(x + BODY_W - E); c++)
    for (let row = Math.floor(y + E); row <= Math.floor(y + BODY_H - E); row++) if (solid(l, c, row)) return true;
  return false;
}

/** Whether anything moves or counts a hold, so the drawing needs frames: any mushroom but a standing one or a charged hold. */
export function busy(w: World): boolean {
  return w.mushrooms.some((m) => m.body.mode !== 'standing' && !(m.body.mode === 'held' && charged(m.body)));
}

/** A mushroom's drawing on the layer, in px. */
export function drawBox(b: Body, r: Room): Rect {
  return { x: r.level.offset + b.x * TILE - (DRAW_W - BODY_W * TILE) / 2, y: r.height - b.y * TILE - DRAW_H, width: DRAW_W, height: DRAW_H };
}

/** The coin counter's box on a layer `width` px wide (toy.css draws it there): the top-right corner. The toy hands it to the world as content the coins keep clear of. */
export function counterBox(width: number): Rect {
  return { x: width - COUNTER.right - COUNTER.width, y: COUNTER.top, width: COUNTER.width, height: COUNTER.height };
}

/**
 * Whether a mushroom takes a press: standing or walking, or in the air with speed across and no turn used yet, with its drawing over none of the
 * banner's content; a held one always (its pointer is already on it).
 */
export function pressable(m: Mushroom, r: Room): boolean {
  const b = m.body;
  if (b.mode === 'held') return true;
  const air = (b.mode === 'jumping' || b.mode === 'falling') && b.vx !== 0 && !b.turned;
  if (b.mode !== 'standing' && b.mode !== 'walking' && !air) return false;
  const box = drawBox(m.body, r);
  return !r.clear.some((c) => overlap(box, c));
}

/**
 * The tiles a coin may appear on. While fewer than EASY_COINS are counted: empty, no more than COIN_REACH above a top a walker stands on from
 * the ground (the ground, a step, a column; not a floating row's top) with every tile between empty. From then: any empty tile with a solid
 * one somewhere under it (open sky over the ground, a step, a column or a floating row; never over a pit), up to the banner's top, which a
 * bounce off a jumping mushroom reaches (section 14). Either way never in the two tiles over a `?` block, inside the banner, clear of its
 * content by CLEAR_PAD, and not where a mushroom or the coin is now.
 */
export function coinCells(w: World, r: Room): Cell[] {
  const l = r.level;
  const questions: Cell[] = [];
  for (let row = 0; row < ROWS; row++) for (let col = 0; col < l.cols; col++) if (l.tiles[row]![col] === 'question') questions.push({ col, row });
  /* The first mushroom, while gone, is counted where it comes back, so it never comes back standing on the coin. */
  const bodies = w.mushrooms.filter((m) => m.body.mode !== 'gone' || !m.origin)
    .map((m) => (m.body.mode === 'gone' ? { x: l.start.x, y: 1 } : m.body)).map((b) => ({ x: b.x, y: b.y, width: BODY_W, height: BODY_H }));
  const clear = r.clear.map((c) => ({ x: c.x - CLEAR_PAD, y: c.y - CLEAR_PAD, width: c.width + 2 * CLEAR_PAD, height: c.height + 2 * CLEAR_PAD }));
  const fair = (cell: Cell) => {
    const { col, row } = cell;
    if (questions.some((q) => q.col === col && row > q.row && row <= q.row + 2)) return false;
    const px = { x: l.offset + col * TILE, y: r.height - (row + 1) * TILE, width: TILE, height: TILE };
    if (px.y < 0 || clear.some((c) => overlap(px, c))) return false;
    if (bodies.some((b) => overlap({ x: col, y: row, width: 1, height: 1 }, b))) return false;
    return !(w.coin && same(w.coin, cell));
  };
  const out: Cell[] = [];
  if (w.coins >= EASY_COINS) {
    const top = Math.floor(r.height / TILE) - 1;
    for (let col = 0; col < l.cols; col++) {
      let floor = false;
      for (let row = 0; row <= top; row++) {
        if (solid(l, col, row)) { floor = true; continue; }
        if (floor && fair({ col, row })) out.push({ col, row });
      }
    }
    return out;
  }
  for (let col = 0; col < l.cols; col++) {
    for (let below = 0; below < FLOAT_ROW; below++) {
      if (!solid(l, col, below) || solid(l, col, below + 1)) continue;
      for (let row = below + 1; row <= below + 1 + COIN_REACH && !solid(l, col, row); row++) if (fair({ col, row })) out.push({ col, row });
    }
  }
  return out;
}

/** A coin on one of coinCells, by the room's chance, or none where there is no such tile. */
function placeCoin(w: World, r: Room): Cell | null {
  const cells = coinCells(w, r);
  return cells.length ? cells[Math.floor(r.random() * cells.length)]! : null;
}

/**
 * The coin's own box inside its tile, as it is drawn (art.ts's COIN_FRAMES): as wide as it is on average as it turns (16, 14, 4 and 14px
 * of the tile's 16, so 12), centered, and as tall as its fill, inside its outline's top and bottom rows.
 */
export const coinBox = (c: Cell): Rect => ({ x: c.col + 0.125, y: c.row + 0.0625, width: 0.75, height: 0.875 });

/** One fixed step of every mushroom, then their meetings, then the coin. */
function once(w: World, r: Room, ev: Events): World {
  const l = r.level;
  let spent = [...w.spent];
  let next = w.next;
  const born: Mushroom[] = [];
  const kept: Mushroom[] = [];
  const bumps: Cell[] = [];
  /* Holds that reached CHARGE_MS this step, listed once the launches below have run: a launch ends a hold before it is charged. */
  const charging: number[] = [];
  const out = (m: Mushroom) => m.body.mode !== 'gone';
  const playing = w.mushrooms.some(out);
  for (const m of w.mushrooms) {
    let { body, bumped } = tick(m.body, l);
    /* The first, back from a pit while another is out, comes back walking, as a first press sends it, so it needs looking after like the rest. */
    if (!m.origin && m.body.mode === 'gone' && body.mode === 'standing' && w.mushrooms.some((x) => x !== m && out(x))) body = pressBody(body, l);
    if (bumped) {
      ev.bumped.push(bumped);
      bumps.push(bumped);
      const cell = { col: bumped.col, row: bumped.row };
      if (l.tiles[cell.row]?.[cell.col] === 'question' && !spent.some((s) => same(s, cell))) {
        spent.push(cell);
        /* Away from the bumper: one whose middle is left of the block's walks it off to the right. */
        const vx = body.x + BODY_W / 2 < cell.col + 0.5 ? WALK : -WALK;
        born.push({ id: next, body: rise(cell, vx), origin: cell });
        ev.spawned.push(next++);
      }
    }
    if (m.origin && body.mode === 'gone') {
      const origin = m.origin;
      spent = spent.filter((s) => !same(s, origin));
      ev.removed.push(m.id);
      ev.relit.push(origin);
      continue;
    }
    if (!charged(m.body) && charged(body)) charging.push(m.id);
    kept.push({ ...m, body });
  }
  const mushrooms = [...kept, ...born];

  /*
   * Launches (design, section 19): a standing, walking or held mushroom whose foot is on the top of a block bumped this step, with its box over the
   * block's column, jumps at LAUNCH with its own speed across (a held one's old speed, the hold ended). Once a step, however many bumps reach it. It
   * is done before the passes below, so a rider, a landing or a meeting sees it as the jumper it now is.
   */
  for (let i = 0; i < mushrooms.length; i++) {
    const m = mushrooms[i]!;
    const b = m.body;
    if (b.mode !== 'standing' && b.mode !== 'walking' && b.mode !== 'held') continue;
    if (!bumps.some((k) => Math.abs(b.y - (k.row + 1)) < E && b.x < k.col + 1 - E && b.x + BODY_W > k.col + E)) continue;
    const { resumeVx = b.vx, heldMs: _h, ...rest } = b;
    mushrooms[i] = { ...m, body: { ...rest, mode: 'jumping', vy: LAUNCH, vx: resumeVx } };
  }
  for (const id of charging) if (mushrooms.some((m) => m.id === id && charged(m.body))) ev.charged.push(id);

  /*
   * The perched: each stays on the top of the one under it, x and all, until its time is up, then bounces. One whose carrier is gone falls. A
   * carrier rising would push its rider into a tile above: the carrier's rise stops there instead, as at a block. A carrier dropping would
   * drag it into one below: the rider is let go to fall.
   */
  const at = (id: number) => mushrooms.findIndex((m) => m.id === id);
  for (let i = 0; i < mushrooms.length; i++) {
    const m = mushrooms[i]!;
    if (!m.perch || m.body.mode !== 'perched') continue;
    const j = at(m.perch.on);
    const under = mushrooms[j];
    const loose = unperched(m);
    if (!under || under.body.mode === 'gone' || under.body.mode === 'rising') {
      mushrooms[i] = { ...loose, body: { ...m.body, mode: 'falling', vy: 0 } };
      continue;
    }
    let target = under.body.y + BODY_H;
    if (inside(l, m.body.x, target)) {
      if (target > m.body.y && !inside(l, under.body.x, m.body.y - BODY_H)) {
        mushrooms[j] = { ...under, body: { ...under.body, y: m.body.y - BODY_H, vy: Math.min(0, under.body.vy), mode: under.body.mode === 'jumping' ? 'falling' : under.body.mode } };
        target = m.body.y;
      } else {
        mushrooms[i] = { ...loose, body: { ...m.body, mode: 'falling', vy: 0 } };
        continue;
      }
    }
    const ms = m.perch.ms - STEP * 1000;
    if (ms > E) { mushrooms[i] = { ...m, perch: { on: m.perch.on, ms }, body: { ...m.body, y: target } }; continue; }
    const { turned: _t, ...bouncer } = m.body;
    mushrooms[i] = { ...loose, body: { ...bouncer, y: target, vy: BOUNCE + Math.max(0, mushrooms[j]!.body.vy), mode: 'jumping' } };
    ev.bounced.push(m.id);
  }

  /*
   * Landings: an upper mushroom whose foot was on or over a lower one's top a step ago and is under it now, while they overlap across, perches on it.
   * Either may have moved: one falling onto another, or one jumping up under another's foot. A rising one, a gone one, or one already perched or
   * already carrying another takes no part.
   */
  const before = new Map(w.mushrooms.map((m) => [m.id, m.body]));
  const free = (m: Mushroom) => m.body.mode !== 'gone' && m.body.mode !== 'rising' && m.body.mode !== 'perched' && !mushrooms.some((x) => x.perch?.on === m.id);
  for (let i = 0; i < mushrooms.length; i++) {
    for (let j = 0; j < mushrooms.length; j++) {
      const up = mushrooms[i]!, down = mushrooms[j]!;
      if (i === j || !free(up) || !free(down)) continue;
      const a = up.body, b = down.body, a0 = before.get(up.id), b0 = before.get(down.id);
      if (!a0 || !b0) continue;
      const across = Math.min(a.x, b.x) + BODY_W - Math.max(a.x, b.x);
      if (across <= E || a.y >= b.y + BODY_H) continue;
      /* Crossed this step; or already deep in each other (one came out of a block, or back from a pit, where another was), the higher set on top. */
      const crossed = a0.y >= b0.y + BODY_H - E;
      const tangled = across > LANDING_TANGLE && a.y > b.y;
      if (!crossed && !tangled) continue;
      const y = b.y + BODY_H;
      if (inside(l, a.x, y)) continue;
      mushrooms[i] = { ...up, perch: { on: down.id, ms: SQUASH_MS }, body: { ...a, y, vy: 0, mode: 'perched' } };
    }
  }

  /* Meetings: a pair whose boxes overlap while closing on each other both turn (a standing or held one has no speed to turn). */
  const bodies = mushrooms.map((m) => m.body);
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const a = bodies[i]!, b = bodies[j]!;
      if (a.mode === 'gone' || b.mode === 'gone' || a.mode === 'rising' || b.mode === 'rising') continue;
      const touching = a.x < b.x + BODY_W - E && b.x < a.x + BODY_W - E && a.y < b.y + BODY_H - E && b.y < a.y + BODY_H - E;
      if (!touching) continue;
      if ((b.x - a.x) * (b.vx - a.vx) < 0) {
        bodies[i] = { ...a, vx: -a.vx };
        bodies[j] = { ...b, vx: -b.vx };
        continue;
      }
      /* Deep in each other and walking the same way (one came out of a block where the other walked): the one behind turns, so they part. */
      const across = Math.min(a.x, b.x) + BODY_W - Math.max(a.x, b.x);
      if (across <= LANDING_TANGLE || a.vx === 0 || Math.sign(a.vx) !== Math.sign(b.vx)) continue;
      const aBehind = (a.x - b.x) * a.vx < 0;
      if (aBehind) bodies[i] = { ...a, vx: -a.vx };
      else bodies[j] = { ...b, vx: -b.vx };
    }
  }
  let world: World = { ...w, mushrooms: mushrooms.map((m, i) => (bodies[i] === m.body ? m : { ...m, body: bodies[i]! })), spent, next };

  /* Game over: the moment none is on the banner. The count goes to 0, and a coin out of an easy tile moves to one, as a new game's first are. */
  if (playing && !world.mushrooms.some(out)) {
    ev.over.push(world.coins);
    world = keepCoinClear({ ...world, coins: 0 }, r);
  }

  /*
   * The coin: collected by a moving mushroom's touch, or by a bump of the block just under its tile, and placed again elsewhere; where there
   * was none, placed as soon as a tile is open.
   */
  if (world.coin) {
    const c = world.coin;
    const hit = bumps.some((b) => b.col === c.col && b.row + 1 === c.row)
      || world.mushrooms.some((m) => moving(m.body) && overlap({ x: m.body.x, y: m.body.y, width: BODY_W, height: BODY_H }, coinBox(c)));
    if (hit) {
      ev.collected.push(c);
      world = { ...world, coins: world.coins + 1 };
      world = { ...world, coin: placeCoin(world, r) };
    }
  } else world = { ...world, coin: placeCoin(world, r) };
  return world;
}

/** A frame of `dt` real seconds: whole STEPs, at most MAX_STEPS (a frame after a long pause drops the rest), the remainder kept. */
export function step(w: World, r: Room, dt: number): { world: World; events: Events } {
  const events: Events = { bumped: [], spawned: [], removed: [], relit: [], collected: [], bounced: [], over: [], charged: [] };
  let acc = w.acc + dt;
  let n = Math.floor(acc / STEP + E);
  acc -= n * STEP;
  if (n > MAX_STEPS) { n = MAX_STEPS; acc = 0; }
  let world = w;
  for (let i = 0; i < n; i++) world = once(world, r, events);
  return { world: { ...world, acc: Math.max(0, acc) }, events };
}

/** The world with its coin moved, by chance, to a tile coinCells still gives, where the room has changed under it; else as it is. */
export function keepCoinClear(w: World, r: Room): World {
  const c = w.coin;
  if (!c || coinCells({ ...w, coin: null }, r).some((x) => same(x, c))) return w;
  return { ...w, coin: placeCoin({ ...w, coin: null }, r) };
}
