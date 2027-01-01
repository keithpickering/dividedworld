/*
 * Record, written 2026-12-31. The climb in words: the same tower (sim.js), one beat to a press. Pure: no DOM, no clock but the one passed in.
 *
 * Nothing waits on how fast anyone presses. What it asks is what the 3D asks: see where the next platform is, judge where it will be when you come down, and pick the jump for that. A miss goes to the ground.
 * The next platform is two numbers, from the tower's own shape: steps off and steps up. A hop makes 3 off and 2 up. A leap makes 6 off and 3 up; where a hop would have done, it
 * skids to the far edge and costs a beat to get up from. A hop comes down on the near side and a leap on the far side, so the jump also picks which reactions are run into.
 */
import { pose, chance, PATH, COLUMN } from './sim.js';
/** How long a beat is in the tower's time: a lift goes round in six. */
export const BEAT = 0.91;
/** How long a jump is in the air, as the 3D's is. */
export const AIR = 0.5;
export const HOP = { off: 3, up: 2 }, LEAP = { off: 6, up: 3 };
/** How many beats can be spent on one that does not keep a reader: one more, and they are off it. */
const HOLD = { beats: 4, ms: 5000 }, STAYS = { belt: 2, sink: 3, bridge: 2, roll: 3, tick: 3 };
const OFF = { belt: 'The belt carries you off the end.', sink: 'It sinks out from under you.', bridge: 'The bridge falls out from under you.', roll: 'It rolls you off.', tick: 'It turns over and tips you off.' };
export const NAMES = { slab: 'a still one', belt: 'a conveyor belt', lift: 'a lift', slide: 'a slider', sink: 'one that sinks', spin: 'one that turns', roll: 'a roller with pegs', tick: 'a block that turns over', bridge: 'a bridge of falling blocks', top: 'the top' };
const makes = (j, d) => d.off <= j.off && d.up <= j.up;
/** Half of how wide a platform is along the way round, as it is turned now. */
const half = (p, t) => { if (p.kind !== 'spin') return p.w / 2; const s = p.dir * t * 0.65 + p.phase; return Math.abs(Math.cos(s)) * p.w / 2 + Math.abs(Math.sin(s)) * p.d / 2; };

/**
 * `at(i)` is what is on platform i: { said, item: { kind, near } | null, ad: words | null, wet: [landing in it, any of it] }. `can(kind)` is whether a reaction can be taken, `send(kind)` sends one, `wash(i)` washes a platform's goop,
 * `chairs` whether they fly, `now` the clock a held reaction's five seconds are told by.
 */
export function climb(w, { at, can, send, wash, chairs, seed, now }) {
  const rnd = chance(seed + 31), N = w.platforms.length;
  const s = { t: 0, on: -1, stay: 0, slide: false, chair: chairs ? 6 : Infinity, held: [], falls: 0, hits: 0, beats: 0, won: false, high: -1 };
  const here = () => w.platforms[s.on];
  const y = (i, t, stay = 0) => (i < 0 ? 0 : i >= N ? w.top : pose(w.platforms[i], t).y - (w.platforms[i].kind === 'sink' ? stay * 0.5 : 0));
  /** Where the next one is at a time, from where the reader stands (as it stands at `from`). */
  function gap(t, from = t) {
    const i = s.on, n = i + 1; if (i < 0) return { off: 2, up: 2 };
    const p = w.platforms[i], a = pose(p, from), rise = y(n, t) - y(i, from, s.stay);
    let d; if (n >= N) d = Math.hypot(a.x, a.z) - COLUMN - p.d / 2; else { const q = w.platforms[n], b = pose(q, t); d = Math.hypot(a.x - b.x, a.z - b.z) - half(p, from) - half(q, t); }
    return { off: Math.max(1, Math.round(d / 0.4)), up: Math.max(0, Math.round(rise / 0.55)) };
  }
  function next() {
    const n = s.on + 1, d = gap(s.t), e = gap(s.t + AIR), kind = n >= N ? 'top' : w.platforms[n].kind, way = [];
    if (e.off < d.off) way.push('coming closer'); if (e.off > d.off) way.push('moving away'); if (e.up > d.up) way.push('rising'); if (e.up < d.up) way.push('dropping');
    return `Next, ${NAMES[kind]}: ${d.off} off, ${d.up} up${way.length ? `, ${way.join(' and ')}` : ''}.`;
  }
  /** The one thing that can be done where the reader stands, or null. */
  function use() {
    if (s.on < 0 || s.won) return null; const x = at(s.on);
    /* What would stop or drop the reader comes first. */
    if (s.slide) return { key: 'wash', label: 'Wash the goop' };
    if (x.ad) return { key: 'shove', label: 'Shove the ad' };
    if (x.wet[1]) return { key: 'wash', label: 'Wash the goop' };
    if (x.item && can(x.item.kind) && !s.held.some((h) => h.kind === x.item.kind)) return { key: 'take', label: `Take ${x.item.kind}` };
    return null;
  }
  const reads = () => { const x = at(s.on); return x.said ? `It reads: “${x.said}”` : ''; };
  function perils() {
    const out = []; if (s.chair === 0) out.push('A chair is coming at you!');
    if (s.slide) out.push('You’re sliding!');
    const p = here(), left = p && p.kind in STAYS ? STAYS[p.kind] - s.stay : null, when = left > 0 ? `in ${left + 1} beats` : 'next beat';
    if (left !== null) out.push({ belt: `The belt drops you ${when}.`, sink: left > 0 ? 'You’re sinking.' : 'It goes under next beat.', bridge: left > 0 ? 'The blocks are falling.' : 'The last block goes next beat.', roll: `It rolls you off ${when}.`, tick: `It turns over ${when}.` }[p.kind]);
    return out;
  }
  const look = (all) => [...perils(), next(), ...(all && s.on >= 0 ? extras() : [])].join(' ');
  function extras() { const x = at(s.on), out = []; if (x.ad) out.push(`An ad is in your way: “${x.ad}”`); if (x.item && use()?.key !== 'take' && !s.held.some((h) => h.kind === x.item.kind) && can(x.item.kind)) out.push(`${x.item.kind} is on the other side.`); else if (use()?.key === 'take') out.push(`${x.item.kind} is on the other side.`); if (reads()) out.push(reads()); return out; }
  function fall(why) { s.falls++; const lost = s.held.map((h) => h.kind); s.held = []; s.on = -1; s.stay = 0; s.slide = false; if (chairs) s.chair = 6; return `${why} You fall to the ground.${lost.length ? ` ${lost.join(' ')} got away.` : ''}`; }
  function grab(kind) { s.held.push({ kind, beats: HOLD.beats, at: now() }); return `${kind} is circling you. It sends in ${HOLD.beats} beats.`; }
  function jump(j, name) {
    const x = s.on < 0 ? {} : at(s.on);
    if (x.ad) return ['You bounce off the ad.'];
    const chaired = s.chair === 0, d = gap(s.t + AIR, s.t), said = [];
    if (!makes(j, d)) { const high = d.up > j.up; return [fall(`It was ${high ? `${d.up} up` : `${d.off} off`} by the time you got there, too ${high ? 'high' : 'far'} for a ${name}.`)]; }
    const skid = j === LEAP && makes(HOP, d);
    s.on++; s.stay = 0; s.slide = false; s.high = Math.max(s.high, s.on); s.landed = true;
    if (skid) { s.t += BEAT; }
    if (chaired) said.push('The chair hits where you were standing.');
    if (s.on >= N) { s.won = true; for (const h of s.held) send(h.kind); s.held = []; return [...said, 'You made the top. The star is yours!']; }
    said.push(`Platform ${s.on + 1} of ${N}, ${NAMES[here().kind]}.`);
    if (skid && s.on < N) said.push('You come in too fast, skid to the far edge and lose a beat.');
    const l = at(s.on);
    if (l.ad && j === LEAP) { said.push(`You land on an ad and it shuts: “${l.ad}”`); l.shut(); }
    if (l.wet[0]) { s.slide = true; said.push('You land in goop.'); }
    if (l.peel) said.push(l.peel());
    if (l.item && l.item.near === (j === HOP) && can(l.item.kind) && !s.held.some((h) => h.kind === l.item.kind)) said.push(`You run into it: ${grab(l.item.kind)}`);
    return said;
  }
  function press(key) {
    if (s.won) return '';
    if (key === 'again') return look(true);
    if (key === 'letgo') { const h = s.held.pop(); return h ? `You let go of ${h.kind}.` : 'You aren’t holding anything.'; }
    const was = s.on, chaired = s.chair === 0, slid = s.slide, u = use(); let said = [], washed = false; s.landed = false; s.beats++;
    if (key === 'hop') said = jump(HOP, 'hop'); else if (key === 'leap') said = jump(LEAP, 'leap');
    else if (key === 'duck') said = [chaired ? 'You duck. The chair goes over your head.' : 'You duck.'];
    else if (key === 'use' && u) { if (u.key === 'wash') { wash(s.on); s.slide = false; said = ['You wash the goop away.']; washed = true; } if (u.key === 'shove') { at(s.on).shut(); said = ['You shove the ad over the edge.']; } if (u.key === 'take') said = [grab(at(s.on).item.kind)]; }
    s.t += BEAT;
    const moved = s.on !== was;
    if (!moved && s.on >= 0) {
      s.stay++;
      if (chaired && key !== 'duck') { s.hits++; said.push(fall('The chair hits you.')); }
      else if (slid && s.slide) said.push(fall('You slide off the edge.'));
      else if (s.stay > (STAYS[here().kind] ?? Infinity)) said.push(fall(OFF[here().kind]));
    }
    if (s.won) return said.join(' ');
    for (const h of [...s.held]) { h.beats--; if (h.beats <= 0 && now() - h.at >= HOLD.ms) { s.held = s.held.filter((o) => o !== h); send(h.kind); said.push(`${h.kind} sent.`); } }
    if (chairs) s.chair = s.chair === 0 ? 5 + Math.floor(rnd() * 5) : s.on > 0 ? Math.max(s.slide || s.stay >= (STAYS[here()?.kind] ?? Infinity) ? 1 : 0, s.chair - 1) : Math.max(s.chair, 3); /* Never the beat another thing has to be answered on. */
    said.push(look(s.landed && s.on >= 0)); if (washed && s.on === was && reads()) said.push(reads());
    return said.join(' ');
  }
  return { s, press, use, gap: () => gap(s.t), comes: () => gap(s.t + AIR, s.t), start: () => `You’re on the ground, ${N} platforms below the star. ${next()}` };
}
