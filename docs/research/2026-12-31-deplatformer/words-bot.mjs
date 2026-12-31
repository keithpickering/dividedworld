/* Four readers climb in words, to show it can be won by reading and not by mashing. node words-bot.mjs [towers] [platforms] */
import { tower, chance } from './sim.js';
import { climb, HOP, LEAP } from './words.js';
const N = +(process.argv[2] ?? 100), COUNT = +(process.argv[3] ?? 17), ALL = process.argv.includes('all');
const pick = (d) => (d.off <= HOP.off && d.up <= HOP.up ? 'hop' : d.off <= LEAP.off && d.up <= LEAP.up ? 'leap' : 'wait');
const readers = {
  /* Knows where it will be: shows each tower can be won, and how few presses it takes. */
  perfect: (line, d, was, rnd, comes) => pick(comes),
  /* Reads the two numbers, and where they were a beat ago, and jumps for where they are going. */
  careful: (line, d, was, rnd) => { const e = was ? { off: Math.max(1, Math.round(1.5 * d.off - was.off / 2)), up: Math.max(0, Math.round(1.5 * d.up - was.up / 2)) } : d, moves = /closer|away|rising|dropping/.test(line); return moves && !was && !/sinking|belt drops|sliding/.test(line) ? 'wait' : pick(e); },
  /* Jumps for where it is now, as if nothing moved. */
  hasty: (line, d) => pick(d),
  /* Presses anything. */
  masher: (line, d, was, rnd) => ['hop', 'leap', 'wait', 'duck', 'use'][Math.floor(rnd() * 5)],
};
for (const [name, think] of Object.entries(readers)) {
  const beats = []; let falls = 0, lost = 0;
  for (let seed = 1; seed <= N; seed++) {
    const w = tower(seed, COUNT), rnd = chance(seed), on = new Map(); let ms = 0;
    const at = (i) => { if (!on.has(i)) { const k = { said: 'words', item: i % 3 ? { kind: '🔥', near: i % 2 === 0 } : null, ad: ALL && i % 3 === 2 ? 'ad' : null, wet: [ALL && i % 4 === 1, ALL && i % 4 === 1] }; k.shut = () => { k.ad = null; }; on.set(i, k); } return on.get(i); };
    const g = climb(w, { at, can: () => false, send() {}, wash: (i) => { at(i).wet = [false, false]; }, chairs: ALL, seed, now: () => ms });
    let line = g.start(), was = null, stood = -1;
    while (!g.s.won && g.s.beats < 600) { const d = g.gap(); if (g.s.on !== stood) { was = null; stood = g.s.on; } let k = think(line, d, was, rnd, g.comes()); if (name !== 'masher') { if (/chair is coming/.test(line)) k = 'duck'; if (g.use() && (g.s.slide || g.use().key === 'shove') && k !== 'duck') k = 'use'; } was = d; line = g.press(k); ms += 3000; }
    if (g.s.won) beats.push(g.s.beats); else lost++; falls += g.s.falls;
  }
  beats.sort((a, b) => a - b);
  console.log(`${name}: ${beats.length} of ${N} reached the top; median ${beats[beats.length >> 1] ?? '-'} presses, longest ${beats.at(-1) ?? '-'}; ${(falls / N).toFixed(1)} falls each`);
}
