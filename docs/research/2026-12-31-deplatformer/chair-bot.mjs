/* Where a thrown chair comes down, and who it hits. node chair-bot.mjs [throws] */
import { tower, body, step, pose, STEP } from './sim.js';
import { pick, fly, mark, wide, MARK, FLIGHT } from './chairs.js';
const N = +(process.argv[2] ?? 300), ways = { 'stands still': [0, 0, 9], 'jumps on the spot at the last': [0, 0, 0.35], 'walks off as it is thrown': [1, 0, 9], 'walks off 0.45 seconds late': [1, 0.45, 9], 'walks off 0.6 seconds late': [1, 0.6, 9] };
for (const [name, [go, late, leap]] of Object.entries(ways)) {
  let hit = 0, thrown = 0, off = 0, ring = 0; const spared = {};
  for (let i = 0; i < N; i++) {
    const w = tower(i + 1, 18), flat = w.platforms.filter((p) => ['slab', 'lift', 'slide', 'sink', 'belt', 'spin'].includes(p.kind) && p.id > 1), p = flat[i % flat.length], b = body(); let t = i * 0.37, c = pick(), q = pose(p, t);
    Object.assign(b, { x: q.x, z: q.z, y: q.y, on: p.id }); const a = i * 2.4;
    for (let k = 0; k < 900; k++) {
      const fl = c.state === 'fly' ? c.age : -1, run = go && fl >= late, want = { x: run ? Math.cos(a) : 0, z: run ? Math.sin(a) : 0, jump: fl > FLIGHT - leap };
      step(w, b, t, want); t += STEP; const last = c.state === 'fly' ? wide(c) : 0, did = fly(c, w, b, t, STEP, Math.atan2(b.z, b.x), 0.11);
      if (did === 'thrown') thrown++; if (did === 'hit' || did === 'missed') { const m = mark(c, w, t); off = Math.max(off, Math.hypot(c.p[0] - m[0], c.p[1] - 0.45 - m[1], c.p[2] - m[2])); ring = Math.max(ring, Math.abs(last - MARK)); if (did === 'hit') hit++; else spared[p.kind] = (spared[p.kind] ?? 0) + 1; break; } if (did === 'over') break;
    }
  }
  console.log(`${name}: hit ${hit} of ${thrown}; farthest it came down from its mark ${off.toFixed(4)}; the ring's last size is within ${ring.toFixed(3)} of the mark's${go || leap < 1 ? '' : `; missed on ${JSON.stringify(spared)}`}`);
}
