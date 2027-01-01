/*
 * Record, written 2026-12-31. The Deplatformer bench's world: a seeded tower and the body that climbs it. Pure: no DOM, no three.js, no clock.
 * y is up. The tower winds round a column at the origin. `a` is an angle about it; the camera stands outside looking in, so a reader's right is the way `a` falls.
 * A platform's own frame: x to the reader's right, z outward (toward the camera), y up.
 */
export const G = 30, JUMP = 11.6, RUN = 6.2, R = 0.42, TALL = 1.35, COLUMN = 3.2, PATH = 6.4, STEP = 1 / 120;
export const FLOOR = 15;
/**
 * The jumps above the plain one. Press again within `AGAIN` of landing for a second, and again at a run for a third. Turn hard at a run and jump in the skid for a somersault. Jump against a wall to kick off it: one kick to a wall until the
 * feet are down, so nobody climbs the column by kicking it over and over.
 */
export const DOUBLE = 12.9, TRIPLE = 15.2, FLIP = 13.9, KICK = 13, OUT = 6.8, AGAIN = 0.2, SKID = 0.26, BRISK = RUN * 0.6;
/** How much hold a foot has on goop: next to none, so it keeps the way it was going, and a third faster. */
export const SLIP = 0.55, WHOOSH = 1.35;

export function chance(seed) {
  let s = (seed * 2654435761) >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const shuffled = (xs, rnd) => { const a = [...xs]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/** The kinds a tower is dealt from, and how far up (0 to 1) each may first stand. */
const KINDS = [['slab', 0], ['belt', 0.12], ['lift', 0.12], ['bridge', 0.16], ['slide', 0.22], ['sink', 0.3], ['roll', 0.34], ['spin', 0.4], ['tick', 0.45]];
const WIDE = { spin: 4.6, belt: 4, bridge: 5.4, roll: 5.2, tick: 3.4 }, DEEP = { spin: 1.9, bridge: 2.3 };
/**
 * The two that turn about their own length. `n` sides, each `a` from the axle. A roller never stops; a block turns a side over every `every` seconds, in `over`, and shakes for `warn` before it.
 */
export const ROLLS = { roll: { n: 6, a: 1.15, rate: 0.55 }, tick: { n: 4, a: 0.95, every: 2.7, over: 0.42, warn: 0.55 } };
export const side = (p) => { const k = ROLLS[p.kind]; return 2 * k.a * Math.tan(Math.PI / k.n); };
const ease = (v) => { const k = Math.max(0, Math.min(1, v)); return k * k * (3 - 2 * k); };
/** How far it has turned: a side's own way up goes from y toward z as this grows. */
export function turned(p, t) {
  const k = ROLLS[p.kind]; if (k.rate) return p.dir * t * k.rate + p.phase;
  const u = t / k.every + p.phase, n = Math.floor(u); return p.dir * (Math.PI / 2) * (n + ease(((u - n) * k.every) / k.over));
}
/** Whether a block is about to go over. */
export const ticking = (p, t) => { const k = ROLLS[p.kind], u = t / k.every + p.phase; return (1 - (u - Math.floor(u))) * k.every < k.warn; };
/** The top of a turning one at `lz` out from its axle: how high over the axle, which side it is, and how steep (radians). */
export function crest(p, lz, t) {
  const { n, a } = ROLLS[p.kind], at = turned(p, t); let out = { h: Infinity, k: 0, slope: 0 };
  for (let k = 0; k < n; k++) { const q = at + (k * 2 * Math.PI) / n, c = Math.cos(q); if (c < 0.05) continue; const h = (a - lz * Math.sin(q)) / c; if (h < out.h) out = { h, k, slope: Math.atan2(Math.sin(q), c) }; }
  return out;
}
/** How far out from the axle it reaches at a time. */
const reach = (p, t) => { const { n, a } = ROLLS[p.kind], c = a / Math.cos(Math.PI / n), at = turned(p, t); let most = 0; for (let k = 0; k < n; k++) most = Math.max(most, Math.abs(Math.sin(at + ((k + 0.5) * 2 * Math.PI) / n)) * c); return most; };
export const PEG = { r: 0.17, h: 0.55 };
/** A bridge's blocks: each gives way `hold` after it is stepped on, falls, and is back after `back`. */
export const BRIDGE = { n: 5, hold: 0.55, back: 3.4 };

export function tower(seed, count) {
  const rnd = chance(seed);
  const platforms = [];
  /* Half of how much of the way round a platform takes up. */
  const half = (w) => Math.atan(w / 2 / PATH); let a = Math.PI / 2 - 0.55, y = 1.1, bag = [], from = 0, last = '';
  for (let i = 0; i < count; i++) {
    const up = i / count;
    if (!bag.length) bag = shuffled(KINDS.map((k) => k[0]), rnd);
    let k = bag.findIndex((name) => up >= KINDS.find((x) => x[0] === name)[1] && !(i === count - 1 && name !== 'slab') && !(name === 'lift' && last === 'bridge'));
    /* Nobody is left waiting for a lift on a bridge that is falling. */
    let kind = i < 2 || k < 0 ? 'slab' : bag.splice(k, 1)[0]; last = kind;
    const some = 3.1 + rnd() * 0.7, w = WIDE[kind] ?? some, d = DEEP[kind] ?? 2.7; /* A bar is placed as if it were shorter: it is narrow end on, and its ends may sweep its neighbors. */
    const takes = half(kind === 'spin' ? 2.9 : w); if (i) a -= from + takes; from = takes;
    const p = { id: i, kind, a, y, r: PATH, w, d, h: 0.7, phase: rnd() * Math.PI * 2, dir: rnd() < 0.5 ? -1 : 1, sag: 0, load: 0 };
    if (ROLLS[kind]) { p.d = 2 * ROLLS[kind].a; p.h = p.d; }
    /* Two pegs on every other side and one on the rest, so the way along weaves. */
    if (kind === 'roll') p.pegs = [0, 1, 2, 3, 4, 5].flatMap((k) => (k % 2 ? [0] : [-1.25, 1.25]).map((x) => ({ x, k })));
    if (kind === 'bridge') p.blocks = Array.from({ length: BRIDGE.n }, () => ({ load: 0, drop: 0, v: 0, gone: 0 }));
    platforms.push(p);
    /* Near edge to near edge is within a plain jump at any point of a mover's swing. */
    const gap = 1.1 + rnd() * (0.5 + up * 0.7);
    from += gap / PATH;
    y += 1.15 + rnd() * 0.5;
  }
  const top = y + 0.2;
  return { seed, platforms, top, height: top };
}

export function pose(p, t) {
  let a = p.a, y = p.y - p.sag, spin = 0;
  if (p.kind === 'lift') y += Math.sin(t * 1.15 + p.phase) * 0.85;
  if (p.kind === 'slide') a += (Math.sin(t * 0.95 + p.phase) * 1.0) / PATH;
  if (p.kind === 'spin') spin = p.dir * t * 0.65 + p.phase;
  return { x: Math.cos(a) * p.r, z: Math.sin(a) * p.r, y, yaw: Math.PI / 2 - a + spin };
}
/** The pieces of a platform that can be stood on: itself, or a bridge's blocks. `x` is the middle, `w` how wide, `drop` how far down it is. */
const parts = (p) => (p.blocks ? p.blocks.map((b, i) => ({ x: ((i + 0.5) / p.blocks.length - 0.5) * p.w, w: p.w / p.blocks.length, drop: b.drop, off: b.drop > 1.2, i })) : [{ x: 0, w: p.w, drop: 0, off: false, i: 0 }]);
/** How high the top of a platform is at a place in its own frame, or null off it. */
export function topAt(p, q, lx, lz, t) {
  if (Math.abs(lx) > p.w / 2) return null;
  if (ROLLS[p.kind]) { if (Math.abs(lz) > reach(p, t)) return null; return q.y - ROLLS[p.kind].a + crest(p, lz, t).h; }
  if (Math.abs(lz) > p.d / 2) return null;
  if (!p.blocks) return q.y; const b = p.blocks[Math.min(p.blocks.length - 1, Math.floor((lx / p.w + 0.5) * p.blocks.length))]; return b.drop > 1.2 ? null : q.y - b.drop;
}
/* World to a platform's frame and back (three.js's turn about y). */
export const into = (q, x, z) => { const dx = x - q.x, dz = z - q.z, c = Math.cos(q.yaw), s = Math.sin(q.yaw); return [dx * c - dz * s, dx * s + dz * c]; };
export const outOf = (q, lx, lz) => { const c = Math.cos(q.yaw), s = Math.sin(q.yaw); return [q.x + lx * c + lz * s, q.z - lx * s + lz * c]; };

export function body() {
  return { x: 0, y: 0, z: 9.5, vx: 0, vy: 0, vz: 0, on: 'floor', face: Math.PI, coyote: 0, buffer: 0, held: false, stun: 0, peak: 0, slick: false, part: 0, chain: 0, since: 9, skid: 0, trick: '', air: 0, wall: null, kicked: null, loose: 0, from: 0 };
}

/**
 * One step. `want` is { x, z (the way to run, world, at most 1 long), jump (held) }. Answers what happened: jumped, landed (how far it fell), and the platform landed on.
 */
export function step(w, b, t, want, opts = {}) {
  const dt = STEP, did = {};
  const now = w.platforms.map((p) => pose(p, t)), next = w.platforms.map((p) => pose(p, t + dt));
  /* What it stands on carries it. */
  if (typeof b.on === 'number') {
    const p = w.platforms[b.on];
    const [lx, lz] = into(now[b.on], b.x, b.z), at = outOf(next[b.on], lx, lz);
    b.x = at[0]; b.z = at[1]; if (!ROLLS[p.kind]) b.y = next[b.on].y - (p.blocks ? p.blocks[b.part].drop : 0);
    b.face += next[b.on].yaw - now[b.on].yaw;
    if (ROLLS[p.kind]) { const turn = turned(p, t + dt) - turned(p, t), up = b.y - now[b.on].y + ROLLS[p.kind].a, to = outOf(next[b.on], lx, lz * Math.cos(turn) + up * Math.sin(turn)); b.x = to[0]; b.z = to[1]; }
    if (p.kind === 'belt') { const to = outOf(next[b.on], lx + p.dir * 2.0 * dt, lz); b.x = to[0]; b.z = to[1]; }
  }
  for (const p of w.platforms) if (p.kind === 'sink') { const on = b.on === p.id; p.load = on ? p.load + dt : 0; /* Never into the floor: it stops with its underside just off it. */ p.sag = Math.min(Math.max(0, p.y - p.h - 0.1), Math.max(0, p.sag + (on && p.load > 0.35 ? 1.5 : -2.2) * dt)); }

  for (const p of w.platforms) if (p.blocks) p.blocks.forEach((k, i) => {
    if (b.on === p.id && b.part === i) k.load += dt; else if (k.load > 0) k.load += dt;
    if (k.load > BRIDGE.hold) { k.v += 24 * dt; k.drop += k.v * dt; k.gone += dt; }
    if (k.gone > BRIDGE.back) { const q = next[p.id], [lx, lz] = into(q, b.x, b.z), x = ((i + 0.5) / p.blocks.length - 0.5) * p.w; if (!(Math.abs(lx - x) < 1 && Math.abs(lz) < p.d / 2 + R && b.y < q.y && b.y + TALL > q.y - p.h)) Object.assign(k, { load: 0, drop: 0, v: 0, gone: 0, back: 0.3 }); }
    if (k.back > 0) k.back -= dt;
  });

  const grounded = b.on !== null;
  if (b.stun > 0) b.stun -= dt;
  const free = b.stun <= 0;
  const wx = free ? want.x : 0, wz = free ? want.z : 0;
  /* Turned hard round at a run: a skid, and a jump in it is a somersault. */
  const v0 = Math.hypot(b.vx, b.vz), asks = Math.hypot(wx, wz);
  b.skid = Math.max(0, b.skid - dt); if (grounded && free && !b.slick && !b.skid && v0 > BRISK && asks > 0.5 && (wx * b.vx + wz * b.vz) / (v0 * asks) < -0.5) { b.skid = SKID; did.skidded = true; }
  b.loose = Math.max(0, b.loose - dt);
  const grip = !free ? (grounded ? 5 : 0) : grounded ? (b.slick ? SLIP : b.skid ? 7 : 16) : b.loose ? 1 : 7;
  const k = Math.min(1, grip * dt);
  b.vx += (wx * RUN - b.vx) * k; b.vz += (wz * RUN - b.vz) * k;
  if (Math.hypot(wx, wz) > 0.15) { let turn = Math.atan2(wx, wz) - b.face; turn = Math.atan2(Math.sin(turn), Math.cos(turn)); b.face += turn * Math.min(1, 14 * dt); }

  if (grounded && b.slick) { const v = Math.hypot(b.vx, b.vz); if (!b.was && v > 1) { const k = Math.min(WHOOSH, 9 / v); b.vx *= k; b.vz *= k; did.slipped = true; } b.was = true; b.face += dt * 7 * (v > 1 ? 1 : 0); } else if (grounded) b.was = false;

  b.coyote = grounded ? 0.1 : b.coyote - dt; if (grounded) { b.since += dt; b.from = b.y; b.air = 0; b.trick = ''; b.kicked = null; b.wall = null; } else b.air += dt;
  if (b.wall && (b.wall.left -= dt) <= 0) b.wall = null;
  if (want.jump && !b.held) b.buffer = 0.12;
  b.held = want.jump; b.buffer -= dt;
  if (free && b.buffer > 0 && b.coyote > 0) {
    const flip = b.skid > 0 && asks > 0.3, n = flip ? 1 : b.since < AGAIN ? b.chain + 1 : 1, kind = flip ? 'flip' : n === 3 && v0 > BRISK ? 'triple' : n === 2 ? 'double' : 'jump';
    b.vy = { jump: JUMP, double: DOUBLE, triple: TRIPLE, flip: FLIP }[kind]; b.chain = { jump: 1, double: 2 }[kind] ?? 0; b.trick = kind; b.air = 0; b.skid = 0;
    if (flip) { b.vx = (wx / asks) * 4.6; b.vz = (wz / asks) * 4.6; b.face = Math.atan2(wx, wz); }
    b.on = null; b.coyote = 0; b.buffer = 0; did.jumped = kind; b.peak = b.y;
  } else if (free && b.buffer > 0 && b.on === null && b.wall && b.wall.what !== b.kicked) {
    /* Off the wall the way it came in, as a ball goes, and the thumb has little say for a moment. */
    const { nx, nz, vx, vz, what } = b.wall, to = vx * nx + vz * nz, ax = vx - to * nx, az = vz - to * nz;
    b.vx = nx * OUT + ax * 0.85; b.vz = nz * OUT + az * 0.85; b.vy = KICK; b.kicked = what; b.wall = null; b.loose = 0.28; b.buffer = 0; b.chain = 0; b.trick = 'kick'; b.air = 0; b.face = Math.atan2(b.vx, b.vz); did.jumped = 'kick'; did.kicked = true;
  } else if (!want.jump && b.vy > 4.5 && free) b.vy = 4.5;

  const was = b.y;
  if (b.on === null) { b.vy = Math.max(-26, b.vy - G * dt); b.y += b.vy * dt; b.peak = Math.max(b.peak, b.y); } else b.vy = 0;
  b.x += b.vx * dt; b.z += b.vz * dt;

  /* The platforms. */
  const stood = b.on;
  let on = null;
  /** Against a wall: remembered a moment, for a kick. `nx, nz` is the way out of it. */
  const meets = (nx, nz, what) => { if (b.on === null && b.vx * nx + b.vz * nz < -1.2) b.wall = { nx, nz, vx: b.vx, vz: b.vz, what, left: 0.14 }; };
  for (let i = 0; i < w.platforms.length; i++) {
    const p = w.platforms[i], q = next[i], q0 = now[i];
    if (Math.abs(q.y - b.y) > 4) continue;
    if (ROLLS[p.kind]) { rolls(i, p, q, q0); continue; }
    for (const k of parts(p)) {
      if (k.off) continue; const top = q.y - k.drop, top0 = q0.y - k.drop;
      const [lx0, lz] = into(q, b.x, b.z), lx = lx0 - k.x, ox = k.w / 2 + R - Math.abs(lx), oz = p.d / 2 + R - Math.abs(lz);
      if (ox <= 0 || oz <= 0) continue;
      const stands = ox > R * 0.45 && oz > R * 0.45, here = stood === i && b.part === k.i;
      if (here) { if (stands && b.on === i && k.drop < 0.5) { on = i; b.y = top; } if (k.drop < 0.5 || !p.blocks) continue; }
      if (on === i && p.blocks && !k.drop && stands) { if (Math.abs(lx) < k.w / 2) b.part = k.i; continue; }
      if (b.y >= top || b.y + TALL <= top - p.h) { if (stood === i && stands && p.blocks && b.y - top < 0.05 && b.vy <= 0.5) { on = i; b.part = k.i; b.y = top; } continue; }
      /* From above: its foot was over the top a step ago, or is so little under it that it would have cleared the edge. */
      if (b.vy <= 0.5 && stands && (was >= top0 - 0.02 || b.y > top - 0.28)) { on = i; b.part = k.i; b.y = top; continue; }
      if (was + TALL <= top0 - p.h + 0.15 && b.vy > 0) { b.vy = 0; b.y = top - p.h - TALL; continue; }
      const byX = ox < oz, at = byX ? outOf(q, lx0 + Math.sign(lx) * ox, lz) : outOf(q, lx0, lz + Math.sign(lz) * oz), c = Math.cos(q.yaw), sn = Math.sin(q.yaw), ux = byX ? Math.sign(lx) : 0, uz = byX ? 0 : Math.sign(lz);
      meets(ux * c + uz * sn, -ux * sn + uz * c, i); b.x = at[0]; b.z = at[1];
    }
  }
  function rolls(i, p, q, q0) {
    const { a } = ROLLS[p.kind], far = reach(p, t + dt), axle = q.y - a; let [lx, lz] = into(q, b.x, b.z);
    /* The pegs go round with it, and shove whoever is in the way. */
    for (const g of p.pegs ?? []) {
      const at = turned(p, t + dt) + (g.k * Math.PI) / 3, c = Math.cos(at); if (c < 0.3) continue;
      const gz = Math.sin(at) * (a + PEG.h / 2), dx = lx - g.x, dz = lz - gz, n = Math.hypot(dx, dz) || 1e-6, most = PEG.r + R; if (n >= most || b.y > axle + c * (a + PEG.h) - 0.08 || b.y + TALL < axle) continue;
      lx += (dx / n) * (most - n); lz += (dz / n) * (most - n); [b.x, b.z] = outOf(q, lx, lz);
    }
    const ox = p.w / 2 + R - Math.abs(lx), oz = far + R - Math.abs(lz); if (ox <= 0 || oz <= 0) return;
    const c = Math.abs(lz) < far ? crest(p, lz, t + dt) : null, top = c ? axle + c.h : axle, stands = c && ox > R * 0.45 && Math.abs(c.slope) < 1.02;
    if (stood === i && b.on === i) { if (stands) { on = i; b.y = top; } return; }
    if (b.y >= top || b.y + TALL <= axle - (c ? Math.min(c.h, far) : 0)) return;
    if (b.vy <= 0.5 && stands && (was >= top - 0.12 || b.y > top - 0.3)) { on = i; b.y = top; return; }
    if (was + TALL <= q0.y - 2 * a + 0.15 && b.vy > 0) { b.vy = 0; b.y = axle - a - TALL; return; }
    const byX = ox < oz, move = Math.min(byX ? ox : oz, 9 * dt), at = byX ? outOf(q, lx + Math.sign(lx) * ox, lz) : outOf(q, lx, lz + (Math.sign(lz) || 1) * move); b.x = at[0]; b.z = at[1];
  }
  /* The column, and its top, where the star is. */
  const r = Math.hypot(b.x, b.z) || 1e-6;
  if (r < COLUMN + R) {
    if (b.y >= w.top - 0.3 && b.vy <= 0.5) { if (b.y <= w.top && r < COLUMN + R * 0.5) { on = 'top'; b.y = w.top; } } else if (b.y < w.top) { meets(b.x / r, b.z / r, 'column'); b.x *= (COLUMN + R) / r; b.z *= (COLUMN + R) / r; }
    if (stood === 'top' && r < COLUMN + R * 0.5 && b.vy <= 0) { on = 'top'; b.y = w.top; }
  }
  if (b.y <= 0) { b.y = 0; if (r < FLOOR) on = 'floor'; }
  if (b.y === 0 && on === null && r >= FLOOR) { b.x *= (FLOOR - 0.1) / r; b.z *= (FLOOR - 0.1) / r; on = 'floor'; }
  if (on !== null && stood === null) { did.landed = b.peak - b.y; did.fell = b.from - b.y; did.on = on; did.at = Math.min(b.vy, 0); b.vy = 0; b.since = 0; if (b.trick === 'flip' || b.trick === 'kick') b.chain = 0; }
  if (on === null && stood !== null && !did.jumped) { b.peak = b.y; b.chain = 0; b.trick = ''; }
  b.on = on;
  return did;
}

/** Thrown out from the tower, which is a fall to the floor. */
export function knock(b, dx, dz) {
  const r = Math.hypot(b.x, b.z) || 1, ox = b.x / r, oz = b.z / r;
  b.on = null; b.vx = ox * 7.5 + dx * 2; b.vz = oz * 7.5 + dz * 2; b.vy = 8; b.stun = 1.1; b.peak = b.y; b.chain = 0; b.trick = ''; b.wall = null; b.skid = 0; b.loose = 0;
}
/** The height of whatever is under a point, for the shadow. */
export function under(w, b, t) {
  let y = Math.hypot(b.x, b.z) < COLUMN && b.y >= w.top - 0.1 ? w.top : 0;
  for (const p of w.platforms) { const q = pose(p, t); if (Math.abs(q.y - b.y) > 60) continue; const h = topAt(p, q, ...into(q, b.x, b.z), t); if (h !== null && h <= b.y + 0.1 && h > y) y = h; }
  return y;
}
