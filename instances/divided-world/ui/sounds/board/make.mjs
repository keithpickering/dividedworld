/**
 * Writes Divided World's board sounds, three mono 16-bit WAVs at 44,100 Hz: the board click (docs/plans/2026-12-16-board-click-plan.md, Task 3), the sound the board makes
 * as a page starts to open, `board-navigate.wav`, 0.21 s; and a post's stamp (docs/plans/2026-12-20-press-and-landing-sounds-plan.md, Task 4), `board-land.wav`, 0.63 s, and
 * its still form, `board-land-still.wav`, 0.35 s.
 *
 *   node instances/divided-world/ui/sounds/board/make.mjs [output directory]     (default: this file's folder)
 *
 * The click is the bench's Knock-knock (docs/research/2026-12-16-board-click/bench.html, `render` with `knock`, `lowpass` and `throughCard`) at the owner's values: a click that is
 * two small wooden knocks, a falling triangle with a snap of noise, low-passed, the second higher and softer than the first, and then put through the bench's "sound card" so
 * it sounds as a page click did on an old machine, which is the board's own sound as the glass's are the glass's. Each knock is one oscillator whose pitch falls from
 * 2000 Hz to 640 Hz (times the knock's pitch ratio) with a time constant of a quarter of 5 ms, under an envelope with no attack that reaches silence at 8 ms, with a 2 ms burst of
 * white noise at its start, all through a resonant low-pass at 5100 Hz, Q 1.7 (the cookbook biquad, run over the knock alone). The first knock is at 0 s at pitch 1 and level 1; the
 * second at 0.08 s at pitch 1.65 and level 0.25. They are summed at 0.8 times their level, through `tanh`, and then the card: each pair of samples becomes their mean, rounded to a
 * multiple of 1/127 and held for both (22 kHz, 8 bits).
 *
 * The stamp is the bench's "Stamped" (docs/research/2026-12-20-link-and-post-sounds/bench.src.html, `Scene` and `WHOOSHES`): air swept up from 500 Hz to 4200 Hz over 0.224 s, a
 * rubber stamp's end that is a low thump falling from 170 Hz to 58 Hz, a slap of low-passed noise and a short click, all at 0.224 s. The still form is the thump, slap and click
 * alone, at time 0, with no air. Each goes through `tanh`; the full sound is then scaled so its peak is -2.6 dBFS, the still one by that same number, so the two keep the
 * bench's mix (its noise is drawn apart, so its peak may come out a little above); then the same card. Their noise is `mulberry32(11)` and `mulberry32(12)`, drawn in the order
 * of the calls.
 *
 * The click's noise is one generator, `mulberry32(7)`, drawn once a sample by the first knock over its whole length and then by the second, so a re-run writes the same bytes; the test
 * beside the sound (ui/board-sounds.test.ts) runs this script into a scratch folder and compares those bytes with the committed files. The script has no dependency but
 * ui/sound-synth.mjs. The sounds are original to this repository: synthesized here, from numbers, and made for Divided World (ui/credits.ts; ui/sounds/sounds.json). The levels they
 * play at are `BOARD_LEVEL` and `LAND_LEVEL` in ui/sounds.ts, which the owner sets by ear. To change a sound, change this script and run it, and commit the files with it.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mulberry32, wavBytes } from '../../sound-synth.mjs';

const SR = 44100;

/** A resonant low-pass (the cookbook biquad), run over one knock in place. */
const lowpass = (buf, cutoff, q) => {
  const w = 2 * Math.PI * Math.min(cutoff, SR * 0.45) / SR, alpha = Math.sin(w) / (2 * q), cos = Math.cos(w), a0 = 1 + alpha;
  const b0 = (1 - cos) / 2 / a0, b1 = (1 - cos) / a0, a1 = -2 * cos / a0, a2 = (1 - alpha) / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < buf.length; i++) { const x = buf[i], y = b0 * x + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; buf[i] = y; }
};

/** The owner's values for the knock. */
const KNOCK = { high: 2000, low: 640, drop: 0.005, decay: 0.008, snap: 0.6, cut: 5100, q: 1.7 };

/** A knock at `at` seconds, at pitch ratio `ratio` and level `level`, added into `out`. */
const knock = (out, at, ratio, level, rand) => {
  const s = KNOCK;
  const start = Math.round(at * SR), n = Math.min(out.length - start, Math.round((s.decay + 0.04) * SR));
  const tmp = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const f = (s.low * ratio + (s.high * ratio - s.low * ratio) * Math.exp(-t / (s.drop / 4)));
    phase += f / SR;
    const turn = phase - Math.floor(phase);
    const osc = turn < 0.25 ? 4 * turn : turn < 0.75 ? 2 - 4 * turn : 4 * turn - 4;
    const env = t < s.decay ? (1 - t / s.decay) ** 2 : 0;
    tmp[i] = osc * env + s.snap * level * (rand() * 2 - 1) * Math.exp(-t / 0.002);
  }
  lowpass(tmp, s.cut, s.q);
  for (let i = 0; i < n; i++) out[start + i] += tmp[i] * 0.8 * level;
};

/** The sound card: half the samples a second (each pair held), at eight bits. */
const throughCard = (buf) => {
  for (let i = 0; i < buf.length; i += 2) {
    let sum = 0, c = 0;
    for (let j = i; j < i + 2 && j < buf.length; j++) { sum += buf[j]; c++; }
    const v = Math.round((sum / c) * 127) / 127;
    for (let j = i; j < i + 2 && j < buf.length; j++) buf[j] = v;
  }
  return buf;
};

const render = () => {
  const out = new Float32Array(Math.round((0.08 + 0.13) * SR));
  const rand = mulberry32(7);
  knock(out, 0, 1, 1, rand);
  knock(out, 0.08, 1.65, 0.25, rand);
  for (let i = 0; i < out.length; i++) out[i] = Math.tanh(out[i]);
  return throughCard(out);
};

/* The bench's voices for the stamp (bench.src.html's `biquad`, `env` and `Scene`), with its arithmetic, its Float32Array storage and its order of noise draws. */

/** A biquad (the cookbook's) whose frequency `hzAt(i)` may move every sample. */
const biquad = (x, type, hzAt, q) => {
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const w = 2 * Math.PI * Math.min(hzAt(i), SR * 0.45) / SR, cos = Math.cos(w), alpha = Math.sin(w) / (2 * q), a0 = 1 + alpha;
    const c = type === 'bandpass' ? [alpha / a0, 0, -alpha / a0] : [(1 - cos) / 2 / a0, (1 - cos) / a0, (1 - cos) / 2 / a0];
    const v = c[0] * x[i] + c[1] * x1 + c[2] * x2 - (-2 * cos / a0) * y1 - ((1 - alpha) / a0) * y2;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
  }
  return y;
};

/** The envelope: an exponential rise to `peak` over `attack`, an exponential fall to nothing at `dur`. */
const env = (t, peak, dur, attack) => {
  const lo = 0.0001, hi = Math.max(peak, 0.0002);
  if (t < 0) return 0;
  if (t < attack) return lo * (hi / lo) ** (t / attack);
  if (t < dur) return hi * (lo / hi) ** ((t - attack) / (dur - attack));
  return 0;
};

class Scene {
  constructor(len, seed) { this.out = new Float32Array(Math.round(len * SR)); this.rand = mulberry32(seed); }
  put(at, x) { const s = Math.round(at * SR); for (let i = 0; i < x.length && s + i < this.out.length; i++) this.out[s + i] += x[i]; }
  noise(dur) { const x = new Float32Array(Math.ceil(dur * SR)); for (let i = 0; i < x.length; i++) x[i] = this.rand() * 2 - 1; return x; }
  /** Air: noise through a band-pass swept from `from` to `to` (geometrically), loudest at `swell` of its length. */
  air(at, from, to, dur, peak, q, swell) {
    const x = biquad(this.noise(dur + 0.03), 'bandpass', (i) => from * (to / from) ** Math.min(i / SR / dur, 1), q);
    for (let i = 0; i < x.length; i++) x[i] *= env(i / SR, peak, dur, dur * swell);
    this.put(at, x);
  }
  /** A sine whose pitch falls from f0 to f1 over 60% of `dur`. */
  thump(at, f0, f1, dur, peak) {
    const x = new Float32Array(Math.ceil((dur + 0.03) * SR));
    let ph = 0;
    for (let i = 0; i < x.length; i++) { const t = i / SR; ph += 2 * Math.PI * f0 * (f1 / f0) ** (Math.min(t, dur * 0.6) / (dur * 0.6)) / SR; x[i] = Math.sin(ph) * env(t, peak, dur, 0.003); }
    this.put(at, x);
  }
  /** A slap: a short burst of low-passed noise, paper or card meeting something. */
  slap(at, cutoff, dur, peak) {
    const x = biquad(this.noise(dur + 0.01), 'lowpass', () => cutoff, 0.9);
    for (let i = 0; i < x.length; i++) x[i] *= env(i / SR, peak, dur, 0.001);
    this.put(at, x);
  }
  /** A click: a burst of band-passed noise. */
  click(at, freq, q, peak, dur) {
    const x = biquad(this.noise(dur + 0.01), 'bandpass', () => freq, q);
    for (let i = 0; i < x.length; i++) x[i] *= env(i / SR, peak, dur, 0.001);
    this.put(at, x);
  }
}

/** The stamp's end, at `at` seconds. */
const stamp = (s, at) => {
  s.thump(at, 170, 58, 0.16, 0.42);
  s.slap(at, 700, 0.05, 0.42);
  s.click(at, 1300, 3, 0.21, 0.02);
};

/** A scene through `tanh`, in place. */
const squashed = (s) => {
  for (let i = 0; i < s.out.length; i++) s.out[i] = Math.tanh(s.out[i]);
  return s.out;
};

/** The full stamp and its still form, both scaled by the number that brings the full one's peak to -2.6 dBFS, then the card. */
const renderStamps = () => {
  const full = new Scene(0.63, 11);
  full.air(0, 500, 4200, 0.224, 0.45, 1.2, 0.45);
  stamp(full, 0.224);
  const still = new Scene(0.35, 12);
  stamp(still, 0);
  const a = squashed(full), b = squashed(still);
  const C = 10 ** (-2.6 / 20) / a.reduce((top, v) => Math.max(top, Math.abs(v)), 0);
  return [a, b].map((out) => {
    for (let i = 0; i < out.length; i++) out[i] *= C;
    return throughCard(out);
  });
};

const dir = process.argv[2] ?? path.dirname(fileURLToPath(import.meta.url));
fs.mkdirSync(dir, { recursive: true });
const [land, landStill] = renderStamps();
for (const [name, samples] of [['board-navigate.wav', render()], ['board-land.wav', land], ['board-land-still.wav', landStill]]) {
  fs.writeFileSync(path.join(dir, name), wavBytes([Int16Array.from(samples, (v) => Math.round(v * 32767))], SR));
}
