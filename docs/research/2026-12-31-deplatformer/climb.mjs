/* A plain-jumping bot climbs seeded towers, to show each can be won. node climb.mjs [towers] [platforms] [first seed] [ads] */
import { tower, body, step, pose, into, STEP, COLUMN, R, chance } from './sim.js';
import { flock, shove } from './ads.js';
const ADS = process.argv.includes('ads');
const N = +(process.argv[2] ?? 60), COUNT = +(process.argv[3] ?? 18), FIRST = +(process.argv[4] ?? 1);
const lost = []; const times = []; let falls = 0; const missed = {};
for (let seed = FIRST; seed < FIRST + N; seed++) {
  const w = tower(seed, COUNT), b = body(), ads = ADS ? flock(w, chance(seed + 9)) : []; let t = 0, jump = 0, won = false, high = -1, aim = 0;
  while (t < 240) {
    if (typeof b.on === 'number') { aim = b.on + 1; high = Math.max(high, b.on); } else if (b.on === 'floor') { if (aim > 1) { falls++; const k = (w.platforms[aim] ?? { kind: 'top' }).kind; missed[k] = (missed[k] ?? 0) + 1; } aim = 0; } else if (b.on === 'top') { won = true; break; }
    const p = w.platforms[aim], air = b.on === null;
    const to = p ? pose(p, t + (air ? 0.15 : 0.45)) : { x: 0, z: 0, y: w.top };
    let dx = to.x - b.x, dz = to.z - b.z; const far = Math.hypot(dx, dz);
    let go = { x: dx / (far || 1), z: dz / (far || 1) }; if (far < 0.35) go = { x: go.x * far * 2, z: go.z * far * 2 };
    /* From the floor, come at the first one from outside; round the column, not through it. */
    if (b.on === 'floor' && far < 3.2 && far > 2.6) jump = 0.4;
    if (typeof b.on === 'number') {
      const q = pose(w.platforms[b.on], t), me = w.platforms[b.on];
      const [lx, lz] = into(q, b.x + go.x * 0.35, b.z + go.z * 0.35), edge = Math.abs(lx) > me.w / 2 || Math.abs(lz) > me.d / 2;
      const rise = to.y - b.y, near = far - (p ? Math.min(p.w, p.d) / 2 : COLUMN);
      if (edge && rise < 1.95 && near < 3.6) jump = 0.4; else if (edge) go = { x: 0, z: 0 };
    }
    jump -= STEP;
    step(w, b, t, { ...go, jump: jump > 0 }); t += STEP; for (const a of ads) shove(a, b, pose(a.p, t));
  }
  if (won) times.push(t); else lost.push([seed, high]);
}
times.sort((x, y) => x - y);
console.log(`${times.length} of ${N} towers of ${COUNT} climbed; median ${times[times.length >> 1]?.toFixed(0)} s, longest ${times.at(-1)?.toFixed(0)} s; ${falls} falls to the floor`, missed, 'not climbed (seed, highest):', JSON.stringify(lost));
