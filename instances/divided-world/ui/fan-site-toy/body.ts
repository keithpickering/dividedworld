/**
 * The banner toy's mushroom (docs/plans/2026-12-07-fan-site-banner-design.md, section 5; the plan's Task 3), as a mushroom moves in the
 * games: pressed once it walks until a wall turns it; pressed while walking it jumps and keeps its speed across; a jump into a block from
 * below stops the rise and bumps the block; a pit takes it out of the banner, and after a beat it stands where it started.
 *
 * Lengths in tiles: x is the box's left edge from the grid's column 0, y its foot from the banner's foot (the ground's top is y = 1). A
 * tile (col, row) fills [col, col + 1] across and [row, row + 1] up. Pure: no DOM, no clock; the caller hands each frame's seconds.
 */
import { solid, type Level } from './level.ts';
import { BODY_H, BODY_W, CHARGE_MS, GRAVITY, JUMP, MAX_STEPS, RESPAWN_MS, RISE_MS, STEP, SUPER_JUMP, WALK } from './numbers.ts';

/**
 * `perched`: on another mushroom's top, held there by world.ts until it bounces; a step of its own moves it not at all. `held`: a pointer or
 * key is down on it, so it stays where it is, as a stander does, until let go; its `heldMs` counts the hold, and from CHARGE_MS it is charged
 * (charge design, section 1): the next let go is a super jump. `turned`: in the air, it has used its one turn (charge design, section 3); landing gives it back.
 */
export type Mode = 'standing' | 'walking' | 'jumping' | 'falling' | 'gone' | 'rising' | 'perched' | 'held';
export interface Body {
  readonly x: number;
  readonly y: number;
  readonly vx: number;
  readonly vy: number;
  readonly mode: Mode;
  /** How long it has been gone, while it is. */
  readonly goneMs: number;
  /** Real time not yet stepped, under one STEP. */
  readonly acc: number;
  /** While rising out of a block: the height its foot stops at (the block's top), and the speed across it walks off at. */
  readonly riseTo?: number;
  readonly riseVx?: number;
  /** While held: the speed across it goes back to when let go (0 for one that was standing). */
  readonly resumeVx?: number;
  /** While held: how long, in ms of steps. */
  readonly heldMs?: number;
  /** In the air, once a press has turned it round. */
  readonly turned?: true;
}
export interface Bump { readonly col: number; readonly row: number }

/** A hair, so a box that touches a tile's edge is not counted as inside it. */
const E = 1e-6;

/** The mushroom standing where the level starts it. */
export function start(l: Level): Body {
  return { x: l.start.x, y: 1, vx: 0, vy: 0, mode: 'standing', goneMs: 0, acc: 0 };
}

/**
 * A mushroom rising out of the block at `cell` (design, section 11): its top starts at the block's top, so it shows only as it rises
 * (the drawing cuts it there), and it walks off at `vx` once its foot is on the block's top. It touches nothing while it rises.
 */
export function rise(cell: { readonly col: number; readonly row: number }, vx: number): Body {
  return { x: cell.col + 0.5 - BODY_W / 2, y: cell.row + 1 - BODY_H, vx: 0, vy: 0, mode: 'rising', goneMs: 0, acc: 0, riseTo: cell.row + 1, riseVx: vx };
}

/** A press: standing, it walks away from the nearer edge; walking, it jumps; in the air with speed across and not yet turned, it turns round; else nothing. */
export function press(b: Body, l: Level): Body {
  if (b.mode === 'standing') {
    const facing = b.x + BODY_W / 2 > l.cols / 2 ? -1 : 1;
    return { ...b, mode: 'walking', vx: WALK * facing };
  }
  if (b.mode === 'walking') return { ...b, mode: 'jumping', vy: JUMP };
  if ((b.mode === 'jumping' || b.mode === 'falling') && b.vx !== 0 && !b.turned) return { ...b, vx: -b.vx, turned: true };
  return b;
}

/** A pointer or key goes down on it: standing or walking, it is held where it is, remembering its speed; in any other mode, nothing (the same body). */
export function grab(b: Body): Body {
  if (b.mode !== 'standing' && b.mode !== 'walking') return b;
  return { ...b, mode: 'held', vx: 0, resumeVx: b.vx, heldMs: 0 };
}

/** Whether a body is held long enough to jump super (design, section 1). */
export function charged(b: Body): boolean {
  return b.mode === 'held' && (b.heldMs ?? 0) >= CHARGE_MS;
}

/**
 * The hold ends: a charged body jumps at SUPER_JUMP, keeping its old speed across (tap or not); else it goes back to standing or to walking at its
 * old speed, and when `tap` it is then pressed. Any other body is the same one.
 */
export function letGo(b: Body, l: Level, tap: boolean): Body {
  if (b.mode !== 'held') return b;
  const { resumeVx = 0, heldMs: _h, ...rest } = b;
  if (charged(b)) return { ...rest, mode: 'jumping', vy: SUPER_JUMP, vx: resumeVx };
  const back: Body = resumeVx === 0 ? { ...rest, mode: 'standing', vx: 0 } : { ...rest, mode: 'walking', vx: resumeVx };
  return tap ? press(back, l) : back;
}

/** The hold ends without a release (a cancel, a blur): a held body goes back as it was, charged or not, and never jumps; any other body is the same one. */
export function cancel(b: Body): Body {
  if (b.mode !== 'held') return b;
  const { resumeVx = 0, heldMs: _h, ...rest } = b;
  return resumeVx === 0 ? { ...rest, mode: 'standing', vx: 0 } : { ...rest, mode: 'walking', vx: resumeVx };
}

/** The columns a span across covers. */
function cols(x0: number, x1: number): number[] {
  const out: number[] = [];
  for (let c = Math.floor(x0 + E); c <= Math.floor(x1 - E); c++) out.push(c);
  return out;
}
/** The rows a span up covers. */
const rows = cols;

/** One fixed step. */
export function tick(b: Body, l: Level): { body: Body; bumped: Bump | null } {
  if (b.mode === 'perched') return { body: b, bumped: null };
  if (b.mode === 'rising') {
    const y = b.y + (BODY_H / (RISE_MS / 1000)) * STEP;
    const to = b.riseTo ?? y;
    if (y < to - E) return { body: { ...b, y }, bumped: null };
    return { body: { x: b.x, y: to, vx: b.riseVx ?? 0, vy: 0, mode: 'walking', goneMs: 0, acc: b.acc }, bumped: null };
  }
  if (b.mode === 'gone') {
    const goneMs = b.goneMs + STEP * 1000;
    return { body: goneMs >= RESPAWN_MS ? start(l) : { ...b, goneMs }, bumped: null };
  }
  if (b.mode === 'held') return { body: { ...b, heldMs: (b.heldMs ?? 0) + STEP * 1000 }, bumped: null };
  if (b.mode === 'standing') return { body: b, bumped: null };
  let { x, y, vx, vy } = b;
  let mode: Mode = b.mode;
  let bumped: Bump | null = null;

  /* Across: a solid tile beside the box, or the banner's edge, turns it. */
  if (vx !== 0) {
    const nx = x + vx * STEP;
    const lead = vx > 0 ? nx + BODY_W : nx;
    /* The column the leading edge is in: an edge exactly on a tile's border is not in the tile past it. */
    const col = vx > 0 ? Math.ceil(lead) - 1 : Math.floor(lead);
    const blocked = rows(y, y + BODY_H).some((r) => solid(l, col, r));
    if (blocked) { x = vx > 0 ? col - BODY_W : col + 1; vx = -vx; } else x = nx;
  }

  const under = cols(x, x + BODY_W);
  if (mode === 'walking') {
    /* Off a ledge, it falls. */
    if (!under.some((c) => solid(l, c, Math.round(y) - 1))) { mode = 'falling'; vy = 0; }
  } else {
    vy -= GRAVITY * STEP;
    const ny = y + vy * STEP;
    if (vy > 0) {
      /* Up into a tile: the rise stops, and the tile nearest the box's middle is bumped. */
      const row = Math.floor(ny + BODY_H - E);
      const hit = under.filter((c) => solid(l, c, row));
      if (hit.length && row > Math.floor(y + BODY_H - E)) {
        const mid = x + BODY_W / 2;
        const col = hit.reduce((a, c) => (Math.abs(c + 0.5 - mid) < Math.abs(a + 0.5 - mid) ? c : a));
        bumped = { col, row };
        y = row - BODY_H; vy = 0; mode = 'falling';
      } else y = ny;
    } else {
      /* Down onto a tile: it lands, and walks on if it was moving. */
      const row = Math.floor(ny);
      if (row < Math.floor(y + E) && under.some((c) => solid(l, c, row))) {
        y = row + 1; vy = 0; mode = vx === 0 ? 'standing' : 'walking';
      } else y = ny;
    }
  }
  if (y < -BODY_H) return { body: { ...b, x, y, vx: 0, vy: 0, mode: 'gone', goneMs: 0 }, bumped };
  /* Landing gives the turn back. */
  if (b.turned && (mode === 'standing' || mode === 'walking')) {
    const { turned: _t, ...rest } = b;
    return { body: { ...rest, x, y, vx, vy, mode }, bumped };
  }
  return { body: { ...b, x, y, vx, vy, mode }, bumped };
}

/** A frame of `dt` real seconds: whole STEPs, at most MAX_STEPS (a frame after a long pause drops the rest), the remainder kept. */
export function step(b: Body, l: Level, dt: number): { body: Body; bumped: Bump | null } {
  let acc = b.acc + dt;
  let n = Math.floor(acc / STEP + E);
  acc -= n * STEP;
  if (n > MAX_STEPS) { n = MAX_STEPS; acc = 0; }
  let body: Body = { ...b, acc: 0 };
  let bumped: Bump | null = null;
  for (let i = 0; i < n; i++) {
    const r = tick(body, l);
    body = r.body;
    bumped ??= r.bumped;
  }
  return { body: { ...body, acc: Math.max(0, acc) }, bumped };
}
