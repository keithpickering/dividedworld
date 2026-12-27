/**
 * The short ad's opening, heard: `node sound.mjs <out.wav>` writes twelve seconds of 48 kHz stereo and the four its last chord rings on for, every sound worked out here from arithmetic and
 * seeded noise. It reads the same timeline.mjs as the picture, so the mouse is heard sliding exactly as fast as the cursor moves.
 * The bells lead in G, the song's key as measured, and the last chord but one leans on its fifth. The last is G itself: it lands with the
 * song's first beat and dies away under its first bars, so the one runs into the other with no gap between them.
 */
import { writeFileSync } from 'node:fs';
import { mulberry32, wavBytes } from '../../../instances/divided-world/ui/sound-synth.mjs';
import { LENGTH, CLICKS, BOOM, NOVA, quiver, speedAt, cursorAt, span, smooth, mix } from './timeline.mjs';

const SR = 48000, TAIL = 4, N = (LENGTH + TAIL) * SR, TAU = Math.PI * 2;
const dry = [new Float32Array(N), new Float32Array(N)], wet = [new Float32Array(N), new Float32Array(N)];
const rnd = mulberry32(2003); const noise = () => rnd() * 2 - 1;
const hz = (m) => 440 * 2 ** ((m - 69) / 12);
/** Adds a voice: `f(t, i)` for `len` seconds from `at`, at a level, a place from -1 to 1 (or a function of t), and a share sent to the room. */
const add = (at, len, level, pan, room, f) => {
  const a = Math.round(at * SR), n = Math.round(len * SR);
  for (let i = 0; i < n; i++) {
    const k = a + i; if (k < 0 || k >= N) continue; const t = i / SR, p = typeof pan === 'function' ? pan(t) : pan;
    const edge = Math.min(1, i / 48, (n - i) / 240), s = f(t, i) * level * edge, l = Math.cos((p + 1) * Math.PI / 4), r = Math.sin((p + 1) * Math.PI / 4);
    dry[0][k] += s * l * (1 - room * 0.4); dry[1][k] += s * r * (1 - room * 0.4); wet[0][k] += s * l * room; wet[1][k] += s * r * room;
  }
};
/** A state-variable filter: low, band and high of what goes through it, its corner free to move. */
const filter = () => { let lo = 0, ba = 0; return (x, f, q = 0.7) => { const g = Math.tan(Math.PI * Math.min(f, 20000) / SR), k = 1 / q, h = (x - (g + k) * ba - lo) / (1 + g * (g + k)); const b = g * h + ba, l = g * b + lo; ba = g * h + b; lo = g * b + l; return { l, b, h }; }; };
const osc = () => { let p = 0; return (f) => { p = (p + f / SR) % 1; return p; }; };
const bell = (at, note, level, pan = 0, len = 1.1, room = 0.45, bright = 1) => { const f = hz(note), parts = [[1, 1, 1], [2, 0.42, 1.5], [3.01, 0.26 * bright, 2.3], [5.43, 0.16 * bright, 4.2], [8.2, 0.08 * bright, 7]]; add(at, len, level, pan, room, (t) => { let s = 0; for (const [r, a, d] of parts) if (f * r < 19000) s += a * Math.sin(TAU * f * r * t) * Math.exp(-t * d * 4.2 / len); return s; }); };

/* ---- the room: a fan, a bird outside, the desk ------------------------------------------------------------------------------------------------ */
{ const a = filter(), b = filter(), o = osc(), o2 = osc(); add(0, BOOM + 0.3, 0.05, -0.15, 0.15, (t) => { const x = noise(), fade = Math.min(1, t / 0.5) * (1 - span(t, BOOM + 0.02, BOOM + 0.28)); return (a(x, 210, 0.6).l * 1.6 + b(x, 620, 4).b * 0.18 + Math.sin(TAU * o(118.4)) * 0.16 + Math.sin(TAU * o2(236.1)) * 0.05) * fade; }); }
for (const [at, base, k] of [[0.55, 3300, 3], [2.55, 3500, 4], [6.02, 3200, 2]]) for (let i = 0; i < k; i++) { const o = osc(); add(at + i * 0.13, 0.085, 0.030, 0.62, 0.8, (t) => { const u = t / 0.085; return Math.sin(TAU * o(base + 900 * Math.sin(u * Math.PI) - 300 * i + 160 * Math.sin(t * 260))) * Math.sin(u * Math.PI); }); }
/* The mouse on the desk: grit and a low drag, both as loud and as bright as the hand is fast. */
{ const a = filter(), b = filter(), c = filter(); let v = 0, step = 0, cx = cursorAt(0).x;
  add(0, BOOM, 1.15, (t) => (cx - 330) / 170, 0.10, (t, i) => { if (i % 64 === 0) { step = speedAt(Math.max(0.01, t)); cx = cursorAt(t).x; } v += (step - v) * 0.0022; const s = Math.min(1, v / 420), x = noise(), grit = 0.75 + 0.25 * Math.sin(t * 173 + 3 * Math.sin(t * 41)); return (a(x, 900 + 2600 * s, 1.1).b * 0.40 + b(x, 230, 1).b * 0.45 + c(x, 5200, 0.8).b * 0.12 * s) * Math.pow(s, 0.8) * grit; }); }
/* The hand shaking: the mouse's shell rattling on the desk, faster and louder. */
{ let next = 6.8; while (next < 8.08) { const q = quiver(next); const f0 = 1500 + rnd() * 1100, f1 = 480 + rnd() * 90, l = 0.10 * q * (0.6 + rnd() * 0.6); add(next, 0.03, l, 0.05 + noise() * 0.2, 0.15, (t) => (Math.sin(TAU * f0 * t) * 0.6 + Math.sin(TAU * f1 * t) + noise() * 0.5) * Math.exp(-t * 190)); next += mix(0.085, 0.036, q) * (0.75 + rnd() * 0.5); } }
/* The chair, leaning in. */
{ const o = osc(), a = filter(); add(7.05, 0.75, 0.085, -0.3, 0.45, (t) => { const u = t / 0.75, f = 210 + 120 * u * u + 22 * Math.sin(t * 23); const p = o(f * 0.25); const stick = Math.pow(1 - p, 9); return (a(stick * (0.6 + 0.4 * noise()), 900 + 900 * u, 5).b * 2.2) * Math.sin(Math.PI * u) * (0.6 + 0.4 * Math.sin(t * 31)); }); }
/* The spirited arc. */
{ const a = filter(), o = osc(); add(8.22, 0.66, 0.34, (t) => mix(0.45, -0.1, t / 0.66), 0.3, (t) => { const u = t / 0.66, e = Math.pow(Math.sin(Math.PI * Math.pow(u, 1.25)), 1.7); return (a(noise(), 380 + 3300 * Math.sin(Math.PI * Math.pow(u, 1.1)), 2.4).b * 1.1 + Math.sin(TAU * o(300 + 900 * Math.sin(Math.PI * u))) * 0.13) * e; }); }
{ const o = osc(); add(8.84, 0.12, 0.22, 0, 0.12, (t) => Math.sin(TAU * o(190 * Math.exp(-t * 14) + 70)) * Math.exp(-t * 38) + noise() * Math.exp(-t * 320) * 0.4); }

/* ---- two clicks ------------------------------------------------------------------------------------------------------------------------------ */
const click = (at, up, k) => add(at, 0.05, up ? 0.30 : 0.55, 0, 0.10, (t) => Math.sin(TAU * (up ? 3300 : 2350) * k * t) * Math.exp(-t * 420) * 0.7 + Math.sin(TAU * 1080 * k * t) * Math.exp(-t * 260) * 0.45 + noise() * Math.exp(-t * 900) * 0.9 + (up ? 0 : Math.sin(TAU * 170 * t) * Math.exp(-t * 90) * 0.5));
CLICKS.forEach((c, i) => { click(c.down, false, 1 + i * 0.03); click(c.up, true, 1 + i * 0.03); });

/* ---- the supernova --------------------------------------------------------------------------------------------------------------------------- */
const at = (s) => BOOM + s;
/* Squashed: a rubber "bwomp", and its wobble. */
{ const o = osc(), o2 = osc(); add(at(0.01), 0.32, 0.50, 0, 0.18, (t) => { const f = 330 * Math.exp(-t * 11) + 82 + 26 * Math.sin(TAU * 10 * t) * span(t, 0.1, 0.16); return (Math.sin(TAU * o(f)) + 0.35 * Math.sin(TAU * o2(f * 2.01))) * Math.exp(-t * 6.5); }); }
/* Stretched: a slide whistle's worth of rising, straight into the burst. */
{ const o = osc(), o2 = osc(), a = filter(); add(at(0.27), 0.27, 0.30, 0, 0.3, (t) => { const u = t / 0.27, f = 170 * 2 ** (3.1 * Math.pow(u, 1.5)) * (1 + 0.02 * Math.sin(t * 190)); return (Math.sin(TAU * o(f)) * 0.7 + (o2(f * 0.5) < 0.5 ? 0.22 : -0.22) + a(noise(), 700 + 7000 * u * u, 2).b * 0.5 * u) * (0.35 + 0.65 * u); }); }
/* The burst: a crack, a chest, a boom that falls, and glass going everywhere. */
{ const b = at(NOVA.burst), o = osc(), a = filter(), c = filter(), d = filter();
  add(b, 1.7, 0.95, 0, 0.12, (t) => Math.tanh(1.7 * Math.sin(TAU * o(34 + 150 * Math.exp(-t * 13)))) * Math.exp(-t * 2.9));
  add(b, 1.5, 0.75, 0, 0.55, (t) => { const x = noise(); return a(x, 200 + 9500 * Math.exp(-t * 5.5), 0.7).l * Math.exp(-t * 4.2) + c(x, 5200, 0.7).h * Math.exp(-t * 22) * 0.8; });
  add(b, 0.03, 0.8, 0, 0.2, (t) => noise() * Math.exp(-t * 180)); 
  add(b, 2.3, 0.10, -0.6, 0.7, (t) => d(noise(), 7600, 1.4).b * Math.exp(-t * 1.9)); { const e = filter(); add(b, 2.3, 0.10, 0.6, 0.7, (t) => e(noise(), 8600, 1.4).b * Math.exp(-t * 1.9)); }
  for (let i = 0; i < 46; i++) { const u = Math.pow(rnd(), 1.6); bell(b + 0.02 + u * 1.5, [91, 93, 95, 98, 99, 102, 103, 107][Math.floor(rnd() * 8)] + (rnd() < 0.3 ? 12 : 0), 0.030 * (1 - u * 0.6), noise() * 0.95, 0.35 + rnd() * 0.3, 0.7); }
  for (const [n, p] of [[55, 0], [62, -0.4], [67, 0.4], [71, -0.7], [74, 0.7], [79, 0]]) bell(b, n, 0.115, p, 1.6, 0.5); }
/* The stars' run: a harp of bells that starts at a walk and ends as a blur, up through G to the D7 the song answers. */
{ const G = [67, 71, 74, 76, 79, 83, 86, 88], D7 = [66, 69, 72, 74, 78, 81, 84, 86]; let t = NOVA.burst + 0.10, i = 0; const end = NOVA.black - 0.10;
  while (t < end) { const u = span(t, NOVA.burst, end), chord = u < 0.55 ? G : D7, note = chord[i % 8] + (u > 0.72 ? 12 : 0); bell(at(t), note, mix(0.150, 0.125, u), Math.sin(i * 0.9) * 0.75, mix(0.7, 0.28, u), 0.4); if (i % 2 === 0) bell(at(t), note + 12, 0.048, -Math.sin(i * 0.9) * 0.8, 0.35, 0.5); t += mix(0.092, 0.030, Math.pow(u, 0.8)); i++; } }
/* Each theme arriving: a rush of air through its ring, and one bright chord, climbing. */
const CHORDS = [[67, 74, 79, 83], [69, 76, 81, 84], [71, 78, 83, 86], [72, 79, 84, 88], [74, 81, 86, 90], [74, 78, 84, 93]];
NOVA.rings.forEach((r, k) => { const a = filter(), side = k % 2 ? 1 : -1, dur = NOVA.ring + 0.1;
  add(at(r) - 0.03, dur, 0.42, (t) => side * mix(0.1, 0.85, t / dur), 0.35, (t) => { const u = t / dur; return a(noise(), 500 + 5200 * Math.pow(u, 1.4), 1.6).b * Math.sin(Math.PI * Math.pow(u, 0.62)) ; });
  const lp = filter(), os = CHORDS[k].map(() => [osc(), osc()]); add(at(r), 0.42, 0.235, side * 0.25, 0.45, (t) => { let s = 0; CHORDS[k].forEach((n, j) => { s += (os[j][0](hz(n) * 1.004) * 2 - 1) + (os[j][1](hz(n) * 0.996) < 0.25 ? 0.7 : -0.23); }); return lp(s * 0.3, 900 + 7000 * Math.exp(-t * 9), 1.1).l * Math.exp(-t * 6.5); });
  const o = osc(); add(at(r), 0.26, 0.42, 0, 0.08, (t) => Math.sin(TAU * o(46 + 100 * Math.exp(-t * 26))) * Math.exp(-t * 12)); });
/* The coin turning: a chop that slows as the coin does, and then the rush at the camera. */
{ const a = filter(); let ph = 0; const T = NOVA.black - NOVA.burst; add(at(NOVA.burst), T, 0.27, (t) => Math.sin(ph) * 0.5, 0.2, (t) => { const u = span(t, 0, T - 0.28); ph += TAU * 10 * 0.95 * Math.pow(1 - u, 0.9) / (T - 0.28) * 1 / SR; const chop = Math.pow(0.5 + 0.5 * Math.cos(ph), 3); return a(noise(), 1300 + 900 * chop, 2.2).b * chop * (1 - u); }); }
{ const d = LENGTH - at(NOVA.rush - 0.25), out = 0.9, a = filter(), o = [osc(), osc(), osc(), osc()], lp = filter(); add(at(NOVA.rush - 0.25), d + out, 0.95, 0, 0.12, (t) => { const u = Math.min(1, t / d), e = Math.pow(u, 2.6) * Math.exp(-Math.max(0, t - d) * 13); const n = a(noise(), 300 + 9000 * Math.pow(u, 2.2), 1.3).b * 0.75; const s = lp([50, 57, 62, 66].reduce((k, m, j) => k + (o[j](hz(m) * 2 ** (u * u) * (1 + (j - 1.5) * 0.003)) * 2 - 1), 0) * 0.3, 300 + 6500 * e, 1.6).l; return (n + s) * e; }); }

/* The song's own chord, landing on its first beat and ringing out under it: soft saws whose brightness closes as they fade, and a few bells high above. */
{ const lp = [filter(), filter()], notes = [43, 50, 55, 59, 62, 67, 74], len = TAIL - 0.1;
  for (const side of [0, 1]) { const os = notes.map(() => osc()); add(LENGTH - 0.03, len, 0.42, side ? 0.75 : -0.75, 0.5, (t) => { const e = Math.min(1, t / 0.05) * Math.exp(-t * 0.75) * (1 - smooth(span(t, len * 0.45, len))); return lp[side](notes.reduce((k, n, j) => k + (os[j](hz(n) * (1 + (side ? 1 : -1) * (0.0012 + j * 0.0003))) * 2 - 1), 0) * 0.16, 500 + 4200 * Math.exp(-t * 1.5), 0.8).l * e; }); }
  for (const [n, p, wait] of [[79, -0.4, 0], [83, 0.5, 0.02], [86, -0.7, 0.05], [91, 0.7, 0.09]]) bell(LENGTH - 0.02 + wait, n, 0.10, p, 3, 0.6, 0.6); }

/* ---- the room's echo, the end, and the level ------------------------------------------------------------------------------------------------ */
{ const L = [1557, 1617, 1491, 1422, 1277, 1356, 1188, 1116], A = [225, 556, 441, 341], k48 = SR / 44100;
  for (let c = 0; c < 2; c++) { const combs = L.map((n) => ({ b: new Float32Array(Math.round((n + c * 23) * k48)), i: 0, l: 0 })), alls = A.map((n) => ({ b: new Float32Array(Math.round((n + c * 23) * k48)), i: 0 })); const hp = filter();
    for (let i = 0; i < N; i++) { const x = hp(wet[c][i], 220, 0.7).h * 0.05; let s = 0; for (const q of combs) { const y = q.b[q.i]; q.l = y * 0.72 + q.l * 0.28; q.b[q.i] = x + q.l * 0.83; q.i = (q.i + 1) % q.b.length; s += y; } for (const q of alls) { const y = q.b[q.i]; q.b[q.i] = s + y * 0.5; q.i = (q.i + 1) % q.b.length; s = y - s; } dry[c][i] += s * 1.6; } } }
/* Nothing is cut off: the echo is only let down to silence by the file's end. */
let peak = 0;
for (const ch of dry) for (let i = 0; i < N; i++) { const t = i / SR; ch[i] = Math.tanh(ch[i] * 1.1) * (1 - smooth(span(t, LENGTH + TAIL - 1.2, LENGTH + TAIL - 0.02))); peak = Math.max(peak, Math.abs(ch[i])); }
const gain = 0.89 / peak; writeFileSync(process.argv[2] ?? 'open.wav', wavBytes(dry.map((ch) => Int16Array.from(ch, (v) => Math.round(v * gain * 32767))), SR));
console.log(`peak ${peak.toFixed(2)}, gain ${gain.toFixed(2)}`);
