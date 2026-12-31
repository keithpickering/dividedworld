/*
 * Record, written 2026-12-31. The Deplatformer bench's world: a seeded tower and the body that climbs it. Pure: no DOM, no three.js, no clock.
 * y is up. The tower winds round a column at the origin. `a` is an angle about it; the camera stands outside looking in, so a reader's right is the way `a` falls.
 * A platform's own frame: x to the reader's right, z outward (toward the camera), y up.
 */
export const G = 30, JUMP = 11.6, RUN = 6.2, R = 0.42, TALL = 1.35, COLUMN = 3.2, PATH = 6.4, STEP = 1 / 120;
export const FLOOR = 15;
/** How much hold a foot has on goop: next to none, so it keeps the way it was going, and a third faster. */
export const SLIP = 0.55, WHOOSH = 1.35;

export function chance(seed) {
  let s = (seed * 2654435761) >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const shuffled = (xs, rnd) => { const a = [...xs]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/** The kinds a tower is dealt from, and how far up (0 to 1) each may first stand. */
const KINDS = [['slab', 0], ['belt', 0.12], ['lift', 0.12], ['slide', 0.22], ['sink', 0.3], ['spin', 0.4]];

export function tower(seed, count) {
  const rnd = chance(seed);
  const platforms = [];
  let a = Math.PI / 2 - 0.55, y = 1.1, bag = [];
  for (let i = 0; i < count; i++) {
    const up = i / count;
    if (!bag.length) bag = shuffled(KINDS.map((k) => k[0]), rnd);
    let k = bag.findIndex((name) => up >= KINDS.find((x) => x[0] === name)[1] && !(i === count - 1 && name !== 'slab'));
    let kind = i < 2 || k < 0 ? 'slab' : bag.splice(k, 1)[0];
    const w = kind === 'spin' ? 4.6 : kind === 'belt' ? 4 : 3.1 + rnd() * 0.7, d = kind === 'spin' ? 1.9 : 2.7;
    platforms.push({ id: i, kind, a, y, r: PATH, w, d, h: 0.7, phase: rnd() * Math.PI * 2, dir: rnd() < 0.5 ? -1 : 1, sag: 0, load: 0 });
    /* Near edge to near edge is within a plain jump at any point of a mover's swing. */
    const gap = 1.1 + rnd() * (0.5 + up * 0.7);
    a -= (w / 2 + gap + 1.6) / PATH;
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
/* World to a platform's frame and back (three.js's turn about y). */
export const into = (q, x, z) => { const dx = x - q.x, dz = z - q.z, c = Math.cos(q.yaw), s = Math.sin(q.yaw); return [dx * c - dz * s, dx * s + dz * c]; };
export const outOf = (q, lx, lz) => { const c = Math.cos(q.yaw), s = Math.sin(q.yaw); return [q.x + lx * c + lz * s, q.z - lx * s + lz * c]; };

export function body() {
  return { x: 0, y: 0, z: 9.5, vx: 0, vy: 0, vz: 0, on: 'floor', face: Math.PI, coyote: 0, buffer: 0, held: false, stun: 0, peak: 0, slick: false };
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
    b.x = at[0]; b.z = at[1]; b.y = next[b.on].y;
    b.face += next[b.on].yaw - now[b.on].yaw;
    if (p.kind === 'belt') { const to = outOf(next[b.on], lx + p.dir * 2.0 * dt, lz); b.x = to[0]; b.z = to[1]; }
  }
  for (const p of w.platforms) if (p.kind === 'sink') { const on = b.on === p.id; p.load = on ? p.load + dt : 0; /* Never into the floor: it stops with its underside just off it. */ p.sag = Math.min(Math.max(0, p.y - p.h - 0.1), Math.max(0, p.sag + (on && p.load > 0.35 ? 1.5 : -2.2) * dt)); }

  const grounded = b.on !== null;
  if (b.stun > 0) b.stun -= dt;
  const free = b.stun <= 0;
  const wx = free ? want.x : 0, wz = free ? want.z : 0;
  const grip = !free ? (grounded ? 5 : 0) : grounded ? (b.slick ? SLIP : 16) : 7;
  const k = Math.min(1, grip * dt);
  b.vx += (wx * RUN - b.vx) * k; b.vz += (wz * RUN - b.vz) * k;
  if (Math.hypot(wx, wz) > 0.15) { let turn = Math.atan2(wx, wz) - b.face; turn = Math.atan2(Math.sin(turn), Math.cos(turn)); b.face += turn * Math.min(1, 14 * dt); }

  if (grounded && b.slick) { const v = Math.hypot(b.vx, b.vz); if (!b.was && v > 1) { const k = Math.min(WHOOSH, 9 / v); b.vx *= k; b.vz *= k; did.slipped = true; } b.was = true; b.face += dt * 7 * (v > 1 ? 1 : 0); } else if (grounded) b.was = false;

  b.coyote = grounded ? 0.1 : b.coyote - dt;
  if (want.jump && !b.held) b.buffer = 0.12;
  b.held = want.jump; b.buffer -= dt;
  if (free && b.buffer > 0 && b.coyote > 0) {
    b.vy = JUMP; b.on = null; b.coyote = 0; b.buffer = 0; did.jumped = true; b.peak = b.y;
  } else if (!want.jump && b.vy > 4.5 && free) b.vy = 4.5;

  const was = b.y;
  if (b.on === null) { b.vy = Math.max(-26, b.vy - G * dt); b.y += b.vy * dt; b.peak = Math.max(b.peak, b.y); } else b.vy = 0;
  b.x += b.vx * dt; b.z += b.vz * dt;

  /* The platforms. */
  const stood = b.on;
  let on = null;
  for (let i = 0; i < w.platforms.length; i++) {
    const p = w.platforms[i], q = next[i], q0 = now[i];
    if (Math.abs(q.y - b.y) > 4) continue;
    const [lx, lz] = into(q, b.x, b.z);
    const ox = p.w / 2 + R - Math.abs(lx), oz = p.d / 2 + R - Math.abs(lz);
    if (ox <= 0 || oz <= 0) continue;
    const stands = ox > R * 0.45 && oz > R * 0.45;
    if (stood === i) { if (stands && b.on === i) { on = i; b.y = q.y; } continue; }
    if (b.y >= q.y || b.y + TALL <= q.y - p.h) { continue; }
    /* From above: its foot was over the top a step ago, or is so little under it that it would have cleared the edge. */
    if (b.vy <= 0.5 && stands && (was >= q0.y - 0.02 || b.y > q.y - 0.28)) { on = i; b.y = q.y; continue; }
    if (was + TALL <= q0.y - p.h + 0.15 && b.vy > 0) { b.vy = 0; b.y = q.y - p.h - TALL; continue; }
    const at = ox < oz ? outOf(q, lx + Math.sign(lx) * ox, lz) : outOf(q, lx, lz + Math.sign(lz) * oz);
    b.x = at[0]; b.z = at[1];
  }
  /* The column, and its top, where the star is. */
  const r = Math.hypot(b.x, b.z) || 1e-6;
  if (r < COLUMN + R) {
    if (b.y >= w.top - 0.3 && b.vy <= 0.5) { if (b.y <= w.top && r < COLUMN + R * 0.5) { on = 'top'; b.y = w.top; } } else if (b.y < w.top) { b.x *= (COLUMN + R) / r; b.z *= (COLUMN + R) / r; }
    if (stood === 'top' && r < COLUMN + R * 0.5 && b.vy <= 0) { on = 'top'; b.y = w.top; }
  }
  if (b.y <= 0) { b.y = 0; if (r < FLOOR) on = 'floor'; }
  if (b.y === 0 && on === null && r >= FLOOR) { b.x *= (FLOOR - 0.1) / r; b.z *= (FLOOR - 0.1) / r; on = 'floor'; }
  if (on !== null && stood === null) { did.landed = b.peak - b.y; did.on = on; b.vy = 0; }
  if (on === null && stood !== null && !did.jumped) b.peak = b.y;
  b.on = on;
  return did;
}

/** Thrown out from the tower, which is a fall to the floor. */
export function knock(b, dx, dz) {
  const r = Math.hypot(b.x, b.z) || 1, ox = b.x / r, oz = b.z / r;
  b.on = null; b.vx = ox * 7.5 + dx * 2; b.vz = oz * 7.5 + dz * 2; b.vy = 8; b.stun = 1.1; b.peak = b.y;
}
/** The height of whatever is under a point, for the shadow. */
export function under(w, b, t) {
  let y = Math.hypot(b.x, b.z) < COLUMN && b.y >= w.top - 0.1 ? w.top : 0;
  for (const p of w.platforms) { const q = pose(p, t); if (q.y > b.y + 0.1 || q.y < y) continue; const [lx, lz] = into(q, b.x, b.z); if (Math.abs(lx) < p.w / 2 && Math.abs(lz) < p.d / 2) y = q.y; }
  return y;
}
