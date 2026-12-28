/**
 * Writes AdFlock's sounds (docs/plans/2026-12-19-adflock-toys-plan.md, Task 4): thirteen mono 16-bit WAVs at 44,100 Hz, each through the board click's "sound card".
 *
 *   node instances/divided-world/ui/sounds/adflock/make.mjs [output directory]     (default: this file's folder)
 *
 * It is the bench's synthesis (docs/research/2026-12-19-adflock-toys/bench.html) at the owner's values: the block between the two `synthesis` markers below is the bench's
 * block character for character (ui/adflock-sounds.test.ts holds that), so a sound tuned on the bench is the sound written here once its numbers are copied into `PARAMS`. Each sound's
 * numbers are one object of `PARAMS`, named for the file it writes:
 *
 *   chord, ding, chimes, error   the four pop-up alerts, a port of docs/research/2026-12-19-adflock-toys/sounds/sketch.py at its values exactly (the owner approved those,
 *                                2026-12-19): an FM chord struck with a short strum, one bell, four falling bells, and a dull low double thunk.
 *   squeak (0.18 s)              the Wiggler's rubbery squeak: a rising tone with a wobble; played at rates 1 to 1.4 by the count of pink segments.
 *   growl (0.6 s)                his low rising growl: a sawtooth that climbs, chopped at 28 Hz, rubbed with noise and low-passed.
 *   stomp (0.5 s)                a seamless loop of four stomps, a sine that falls and a thump of noise, each fully decayed before the next, so the file's end meets its start.
 *   whoosh (0.5 s)               his launch: noise through a band-pass that sweeps up.
 *   blip (60 ms)                 the keygen's tracker blip: a square wave.
 *   bonk (0.2 s), whiff (0.3 s)  a hollow knock, and a miss: noise through a band-pass that sweeps down.
 *   fanfare (0.8 s)              a rising four-note arpeggio of pulse waves.
 *   wahwah (0.9 s)               two falling muted notes: a sawtooth through a low-pass that opens and shuts.
 *
 * Every sound goes through `card`: its peak is brought to 0.85, it is put through `tanh(1.2 s)`, each pair of samples becomes their mean rounded to a multiple of 1/127 and
 * held for both (22 kHz, 8 bits), as the board's click is. Noise is one `mulberry32` generator for each sound (its seed is in its numbers), drawn once a sample, so a re-run
 * writes the same bytes. The script has no dependency but ui/sound-synth.mjs's `mulberry32` and `wavBytes`. The sounds are original to this repository: synthesized here,
 * from numbers, and made for Divided World (ui/credits.ts; ui/sounds/sounds.json). The level they play at is `ADFLOCK_LEVEL` in ui/sounds.ts, which the owner sets by ear.
 * To change a sound, tune it on the bench, copy its line into `PARAMS` here, run this script and commit the files with it.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mulberry32, wavBytes } from '../../sound-synth.mjs';

const SR = 44100;

// ---- synthesis begins (the bench carries this block unchanged; it needs `SR` and `mulberry32` from outside it)
/** Every sound's numbers. The alerts' are sketch.py's, exactly. */
const PARAMS = {
  chord: { freqs: [392, 493.9, 587.3, 784], dur: 1.3, dec: 0.45, idx: 2.4, strum: 0.012, taper: 0.1 },
  ding: { f: 1318.5, dur: 1.0, dec: 0.35, f2: 2637, dec2: 0.15, amp2: 0.3 },
  chimes: { freqs: [1568, 1318.5, 1046.5, 784], dur: 1.0, noteDur: 0.65, dec: 0.32, step: 0.11, taper: 0.9 },
  error: { freqs: [220, 164.8], dur: 0.6, noteDur: 0.5, dec: 0.12, idx: 3.0, step: 0.09 },
  squeak: { dur: 0.18, f0: 700, f1: 1900, curve: 0.55, wobble: 38, wobbleDepth: 0.07, harm: 0.3, dec: 0.08 },
  growl: { dur: 0.6, f0: 62, f1: 120, chop: 28, chopDepth: 0.45, noise: 0.35, cut: 650, attack: 0.04, release: 0.16, seed: 11 },
  stomp: { dur: 0.5, count: 4, high: 150, low: 48, drop: 0.018, dec: 0.035, accent: 0.82, thump: 0.5, thumpDec: 0.006, cut: 900, seed: 5 },
  whoosh: { dur: 0.5, f0: 250, f1: 3200, q: 0.35, peak: 0.72, seed: 3 },
  blip: { dur: 0.06, f: 1180, duty: 0.5, attack: 0.002 },
  bonk: { dur: 0.22, high: 520, low: 190, drop: 0.03, dec: 0.07, over: 0.35, overRatio: 2.4, click: 0.5, seed: 9 },
  whiff: { dur: 0.3, f0: 2600, f1: 800, q: 0.5, peak: 0.4, seed: 13 },
  fanfare: { freqs: [523.25, 659.25, 783.99, 1046.5], dur: 0.8, step: 0.12, dec: 0.16, lastDec: 0.3, duty: 0.25 },
  wahwah: { dur: 0.9, f1: 294, f2: 208, glide: 0.1, len1: 0.4, len2: 0.5, lo: 260, hi: 1500, wah: 1.5 },
};

const nOf = (dur) => Math.floor(SR * dur);
const mix = (out, at, add) => { for (let i = 0; i < add.length && at + i < out.length; i++) out[at + i] += add[i]; };
const attack = (t, att) => Math.min(t / att, 1);
const tail = (t, dur, rel) => Math.min(1, Math.max(0, (dur - t) / rel));
const sine = (ph) => Math.sin(2 * Math.PI * ph);
const saw = (ph) => 2 * (ph - Math.floor(ph)) - 1;
const pulse = (ph, duty) => (ph - Math.floor(ph) < duty ? 1 : -1);

/** sketch.py's `bell`: four sine partials, each its own decay. */
const bell = (f, dur, dec) => {
  const ratios = [1, 2.76, 5.4, 8.93], amps = [1, 0.5, 0.25, 0.12], n = nOf(dur), s = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    let v = 0;
    for (let k = 0; k < 4; k++) v += amps[k] * Math.sin(2 * Math.PI * f * ratios[k] * t) * Math.exp(-t / (dec / Math.sqrt(ratios[k])));
    s[i] = v * Math.min(t / 0.002, 1);
  }
  return s;
};
/** sketch.py's `fm`: a sine whose phase is bent by a sine at twice its pitch, the bend dying away. */
const fm = (f, dur, dec, idx) => {
  const n = nOf(dur), s = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SR, m = idx * Math.exp(-t / (dec * 0.6)) * Math.sin(2 * Math.PI * f * 2 * t);
    s[i] = Math.sin(2 * Math.PI * f * t + m) * Math.min(t / 0.004, 1) * Math.exp(-t / dec);
  }
  return s;
};

/** A state-variable band-pass over white noise, its center `fc(t)`. */
const sweptNoise = (n, fc, q, rand) => {
  const out = new Float32Array(n);
  let low = 0, band = 0;
  for (let i = 0; i < n; i++) {
    const f = 2 * Math.sin(Math.PI * Math.min(fc(i / SR), SR * 0.2) / SR), x = rand() * 2 - 1;
    const high = x - low - q * band;
    band += f * high; low += f * band;
    out[i] = band;
  }
  return out;
};
/** One-pole low-pass in place, its cutoff `cut(t)`. */
const onePole = (buf, cut) => {
  let y = 0;
  for (let i = 0; i < buf.length; i++) { y += (1 - Math.exp(-2 * Math.PI * cut(i / SR) / SR)) * (buf[i] - y); buf[i] = y; }
};

const SYNTH = {
  chord: (p) => {
    const n = nOf(p.dur), c = new Float32Array(n);
    p.freqs.forEach((f, i) => mix(c, Math.floor(SR * p.strum * i), fm(f, p.dur, p.dec, p.idx).map((v) => v * (1 - p.taper * i))));
    return c;
  },
  ding: (p) => {
    const a = bell(p.f, p.dur, p.dec), b = bell(p.f2, p.dur, p.dec2);
    return a.map((v, i) => v + p.amp2 * b[i]);
  },
  chimes: (p) => {
    const c = new Float32Array(nOf(p.dur));
    p.freqs.forEach((f, i) => mix(c, Math.floor(SR * p.step * i), bell(f, p.noteDur, p.dec).map((v) => v * p.taper ** i)));
    return c;
  },
  error: (p) => {
    const e = new Float32Array(nOf(p.dur));
    p.freqs.forEach((f, i) => mix(e, Math.floor(SR * p.step * i), fm(f, p.noteDur, p.dec, p.idx)));
    return e;
  },
  squeak: (p) => {
    const n = nOf(p.dur), s = new Float32Array(n);
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR, f = (p.f0 + (p.f1 - p.f0) * (t / p.dur) ** p.curve) * (1 + p.wobbleDepth * sine(p.wobble * t));
      ph += f / SR;
      s[i] = (sine(ph) + p.harm * sine(2 * ph)) * attack(t, 0.004) * Math.exp(-t / p.dec) * tail(t, p.dur, 0.01);
    }
    return s;
  },
  growl: (p) => {
    const n = nOf(p.dur), s = new Float32Array(n), rand = mulberry32(p.seed);
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      ph += (p.f0 + (p.f1 - p.f0) * (t / p.dur)) / SR;
      const chop = 1 - p.chopDepth + p.chopDepth * (0.5 + 0.5 * sine(p.chop * t));
      s[i] = (saw(ph) + p.noise * (rand() * 2 - 1)) * chop * attack(t, p.attack) * tail(t, p.dur, p.release);
    }
    onePole(s, () => p.cut);
    return s;
  },
  stomp: (p) => {
    const n = nOf(p.dur), s = new Float32Array(n), rand = mulberry32(p.seed), gap = Math.floor(n / p.count), thump = new Float32Array(n);
    for (let k = 0; k < p.count; k++) {
      const level = k % 2 === 1 ? p.accent : 1;
      let ph = 0;
      for (let i = 0; i < gap; i++) {
        const t = i / SR;
        ph += (p.low + (p.high - p.low) * Math.exp(-t / (p.drop / 4))) / SR;
        s[k * gap + i] += level * sine(ph) * Math.exp(-t / p.dec) * tail(t, gap / SR, 0.02) * attack(t, 0.001);
        thump[k * gap + i] = level * p.thump * (rand() * 2 - 1) * Math.exp(-t / p.thumpDec) * attack(t, 0.001);
      }
    }
    onePole(thump, () => p.cut);
    return s.map((v, i) => v + thump[i]);
  },
  whoosh: (p) => {
    const n = nOf(p.dur), s = sweptNoise(n, (t) => p.f0 * (p.f1 / p.f0) ** (t / p.dur), p.q, mulberry32(p.seed));
    for (let i = 0; i < n; i++) { const u = i / n; s[i] *= u < p.peak ? (u / p.peak) ** 2 : Math.cos(((u - p.peak) / (1 - p.peak)) * Math.PI / 2) ** 2; }
    return s;
  },
  blip: (p) => {
    const n = nOf(p.dur), s = new Float32Array(n);
    for (let i = 0; i < n; i++) { const t = i / SR; s[i] = pulse(p.f * t, p.duty) * attack(t, p.attack) * (1 - t / p.dur); }
    return s;
  },
  bonk: (p) => {
    const n = nOf(p.dur), s = new Float32Array(n), rand = mulberry32(p.seed);
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      ph += (p.low + (p.high - p.low) * Math.exp(-t / (p.drop / 4))) / SR;
      s[i] = (sine(ph) + p.over * sine(ph * p.overRatio) * Math.exp(-t / (p.dec / 2)) + p.click * (rand() * 2 - 1) * Math.exp(-t / 0.002)) * attack(t, 0.0005) * Math.exp(-t / p.dec) * tail(t, p.dur, 0.02);
    }
    return s;
  },
  whiff: (p) => {
    const n = nOf(p.dur), s = sweptNoise(n, (t) => p.f0 * (p.f1 / p.f0) ** (t / p.dur), p.q, mulberry32(p.seed));
    for (let i = 0; i < n; i++) { const u = i / n; s[i] *= u < p.peak ? Math.sin((u / p.peak) * Math.PI / 2) ** 2 : Math.cos(((u - p.peak) / (1 - p.peak)) * Math.PI / 2) ** 2; }
    return s;
  },
  fanfare: (p) => {
    const n = nOf(p.dur), s = new Float32Array(n);
    p.freqs.forEach((f, k) => {
      const at = Math.floor(SR * p.step * k), last = k === p.freqs.length - 1, dec = last ? p.lastDec : p.dec;
      for (let i = at; i < n; i++) {
        const t = (i - at) / SR;
        s[i] += (pulse(f * t, p.duty) + 0.5 * sine(f * t)) * attack(t, 0.003) * Math.exp(-t / dec) * (last ? 1 : 0.8);
      }
    });
    return s.map((v, i) => v * tail(i / SR, p.dur, 0.05));
  },
  wahwah: (p) => {
    const n = nOf(p.dur), s = new Float32Array(n), x = new Float32Array(n);
    const notes = [[0, p.len1, p.f1], [p.len1, p.len2, p.f2]];
    for (const [at, len, f0] of notes) {
      let ph = 0;
      for (let i = Math.floor(SR * at); i < Math.min(n, Math.floor(SR * (at + len))); i++) {
        const t = i / SR - at, u = t / len;
        ph += f0 * (1 - p.glide * u) / SR;
        x[i] = saw(ph) * attack(t, 0.012) * tail(t, len, 0.05);
        s[i] = Math.pow(Math.sin(Math.PI * Math.min(1, u)), p.wah);
      }
    }
    const cut = new Float32Array(n).map((_, i) => p.lo + (p.hi - p.lo) * s[i]);
    let y1 = 0, y2 = 0;
    for (let i = 0; i < n; i++) { const a = 1 - Math.exp(-2 * Math.PI * cut[i] / SR); y1 += a * (x[i] - y1); y2 += a * (y1 - y2); s[i] = y2; }
    return s;
  },
};

/** The sound card, as sketch.py's `card()`: peak to 0.85, `tanh(1.2 s)`, each pair of samples their mean rounded to 1/127 and held for both. */
const card = (s) => {
  let peak = 0;
  for (const v of s) peak = Math.max(peak, Math.abs(v));
  const out = new Float32Array(Math.floor(s.length / 2) * 2);
  for (let i = 0; i < out.length; i += 2) {
    const a = Math.tanh(s[i] / peak * 0.85 * 1.2), b = Math.tanh(s[i + 1] / peak * 0.85 * 1.2);
    out[i] = out[i + 1] = Math.round((a + b) / 2 * 127) / 127;
  }
  return out;
};
/** A sound's samples, from `params` (the bench's sliders) or `PARAMS`' own. */
const renderSound = (name, params = PARAMS[name]) => card(SYNTH[name](params));
// ---- synthesis ends

/** The file each sound is written to. */
const FILES = {
  chord: 'adflock-chord.wav', ding: 'adflock-ding.wav', chimes: 'adflock-chimes.wav', error: 'adflock-error.wav', squeak: 'adflock-squeak.wav', growl: 'adflock-growl.wav',
  stomp: 'adflock-stomp-loop.wav', whoosh: 'adflock-whoosh.wav', blip: 'adflock-blip.wav', bonk: 'adflock-bonk.wav', whiff: 'adflock-whiff.wav', fanfare: 'adflock-fanfare.wav', wahwah: 'adflock-wahwah.wav',
};

const dir = process.argv[2] ?? path.dirname(fileURLToPath(import.meta.url));
fs.mkdirSync(dir, { recursive: true });
for (const [name, file] of Object.entries(FILES)) {
  const pcm = Int16Array.from(renderSound(name), (v) => Math.round(v * 32767));
  fs.writeFileSync(path.join(dir, file), wavBytes([pcm], SR));
}
