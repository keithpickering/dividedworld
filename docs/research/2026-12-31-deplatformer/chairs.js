/*
 * Record, written 2027-01-01. A chair thrown at the climber. Pure: no DOM, no three.js.
 * It comes from over the reader's own shoulder, so it is on the screen from the moment it is picked up, and goes away from them, into the picture. It is thrown at a place on a platform, not at the climber: the place is fixed as it leaves the hand, rides
 * its platform, and is marked there until the chair comes down on it. Whoever is inside the mark is hit. Whoever is outside it, or a jump above it, is not.
 */
import { pose, into, outOf } from './sim.js';
/** WIND: picked up, seconds before it is thrown. FLIGHT: thrown, seconds before it lands. LEAD: how far ahead of a climber on the move it is aimed, in seconds of their run. */
export const WIND = 0.2, FLIGHT = 0.8, LEAD = 0.5, MARK = 0.95, WIDE = 3.4, OVER = 1.15;
/** What can be aimed at: a top that stays a top. */
const FLAT = new Set(['slab', 'belt', 'lift', 'slide', 'sink', 'spin', 'bridge']);
/** Whether there is somewhere to throw it: it is not picked up until there is, so it never hangs about on the screen. */
export const aimable = (w, b) => typeof b.on === 'number' && b.stun <= 0 && FLAT.has(w.platforms[b.on].kind);
/** Over the shoulder: `a` is where the camera stands about the tower, `across` which shoulder and how far, less on a narrow screen. */
export const hand = (b, a, across) => { const r = Math.hypot(b.x, b.z) + 5.4, q = a + across; return [Math.cos(q) * r, b.y + 3.5, Math.sin(q) * r]; };
export const pick = () => ({ age: 0, state: 'wind', p: [0, 0, 0], v: [0, 0, 0] });
/** Where the mark is now. */
export function mark(c, w, t) { const p = w.platforms[c.on], q = pose(p, t), [x, z] = outOf(q, c.lx, c.lz); return [x, q.y - (p.blocks ? Math.min(1, p.blocks[c.part].drop) : 0), z]; }
/** How wide the ring round the mark is: wide as it is thrown, and the mark's own size as it lands. */
export const wide = (c) => MARK + (WIDE - MARK) * (1 - Math.min(1, c.age / FLIGHT));
/**
 * One step. Answers 'thrown', 'hit', 'missed' (it came down and nobody was there), 'over' (it is gone) or null.
 */
export function fly(c, w, b, t, dt, a, across) {
  c.age += dt;
  if (c.state === 'wind') {
    c.p = hand(b, a, across);
    /* One who jumps as it is picked up is thrown at as they land. */
    if (c.age < WIND || !aimable(w, b)) return c.age > 1.2 ? 'over' : null;
    const p = w.platforms[b.on], q = pose(p, t), [lx, lz] = into(q, b.x + b.vx * LEAD, b.z + b.vz * LEAD), keep = (v, most) => Math.max(-most, Math.min(most, v));
    Object.assign(c, { state: 'fly', age: 0, on: b.on, lx: keep(lx, p.w / 2 - 0.3), lz: keep(lz, p.d / 2 - 0.3), from: c.p }); c.part = p.blocks ? Math.min(p.blocks.length - 1, Math.floor((c.lx / p.w + 0.5) * p.blocks.length)) : 0; return 'thrown';
  }
  if (c.state === 'fly') {
    const to = mark(c, w, t), u = Math.min(1, c.age / FLIGHT), was = c.p; to[1] += 0.45;
    c.p = [0, 1, 2].map((i) => c.from[i] + (to[i] - c.from[i]) * u); c.p[1] += 4 * 1.5 * u * (1 - u);
    if (u < 1) return null;
    const dx = c.p[0] - was[0], dz = c.p[2] - was[2], n = Math.hypot(dx, dz) || 1, y = b.y - (to[1] - 0.45), out = Math.hypot(c.p[0], c.p[2]) || 1;
    c.way = [dx / n, dz / n]; c.state = 'off'; c.age = 0; c.v = [(c.p[0] / out) * 5.5, 6.5, (c.p[2] / out) * 5.5];
    return b.stun <= 0 && Math.hypot(b.x - to[0], b.z - to[2]) < MARK && y > -1.2 && y < OVER ? 'hit' : 'missed';
  }
  c.v[1] -= 20 * dt; c.p = c.p.map((v, i) => v + c.v[i] * dt); return c.p[1] < 0 || c.age > 4 ? 'over' : null;
}
