/*
 * Record, written 2026-12-31. AdFlock in the tower: pop-ups that stand on platforms, in the way. Pure: no DOM, no three.js.
 * Nothing new to press. Run into one and it slides, and past the platform's edge it falls; land on one and it shuts under your feet. (The page adds the board's own way, a tap on its X.)
 */
import { R, TALL, STEP, into, outOf } from './sim.js';
export const AD = { w: 1.4, h: 1.3, d: 0.3, turn: -0.35, push: 3.7, hop: 8.5 };
/** One on every third platform, never on a belt (it would carry it off), a bridge or one that turns over or the first two or the last. */
const NOT = new Set(['belt', 'bridge', 'roll', 'tick']);
export function flock(w, rnd) {
  const out = []; let next = 2 + Math.floor(rnd() * 2);
  for (const p of w.platforms.slice(0, -1)) if (p.id >= next && !NOT.has(p.kind)) { out.push(ad(p, out.length, 0.08 * p.w, 0)); next = p.id + 3; }
  return out;
}
export const ad = (p, n, lx, lz) => ({ p, n, lx, lz, state: 'up', drop: 0 });
/** One step of one ad against the body, after `step`. Answers 'shut' (landed on), 'off' (pushed over the edge), 'shove' or null. `q` is its platform's pose now. */
export function shove(ad, b, q) {
  if (ad.state !== 'up') return null;
  if (Math.abs(ad.lx) > ad.p.w / 2 + 0.05 || Math.abs(ad.lz) > ad.p.d / 2 + 0.05) { ad.state = 'off'; return 'off'; }
  if (b.y > q.y + AD.h + 0.05 || b.y + TALL < q.y || b.stun > 0) return null;
  const [lx, lz] = into(q, b.x, b.z), c = Math.cos(AD.turn), s = Math.sin(AD.turn), dx = lx - ad.lx, dz = lz - ad.lz;
  const u = dx * c - dz * s, v = dx * s + dz * c, ou = AD.w / 2 + R - Math.abs(u), ov = AD.d / 2 + R - Math.abs(v);
  if (ou <= 0 || ov <= 0) return null;
  if (b.vy < -1 && b.y > q.y + AD.h * 0.5) { ad.state = 'shut'; b.vy = AD.hop; b.on = null; b.peak = b.y; b.held = true; return 'shut'; }
  const over = Math.min(ou, ov), nu = ou < ov ? Math.sign(u) || 1 : 0, nv = ou < ov ? 0 : Math.sign(v) || 1, nx = nu * c + nv * s, nz = -nu * s + nv * c;
  /* It goes the way the body runs, whichever way it faces, at its own pace, and the body goes no faster. */
  let [hx, hz] = into(q, q.x + b.vx, q.z + b.vz); const fast = Math.hypot(hx, hz) || 1; hx /= fast; hz /= fast;
  const meets = -(hx * nx + hz * nz), go = fast > 0.5 && meets > 0.15 ? Math.min(over / meets, AD.push * STEP) : 0, back = over - go * meets;
  ad.lx += hx * go; ad.lz += hz * go; if (go) { ad.nx = hx; ad.nz = hz; }
  const at = outOf(q, lx + nx * back, lz + nz * back); b.x = at[0]; b.z = at[1];
  if (!go) return null;
  return 'shove';
}
