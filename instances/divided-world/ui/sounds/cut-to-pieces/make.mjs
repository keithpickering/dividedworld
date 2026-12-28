/**
 * Writes Cut to Pieces' sounds (docs/plans/2026-12-28-cut-to-pieces-plan.md, Task 3): five mono 16-bit WAVs at 44,100 Hz, each through the board click's "sound card".
 *
 *   node instances/divided-world/ui/sounds/cut-to-pieces/make.mjs [output directory]     (default: this file's folder)
 *
 * The sketch is the bench's `blade`, `thud` and `click` (docs/research/2026-12-27-jigsaw/02-bench.html). Each sound's numbers are one object of `PARAMS`, named for it:
 *
 *   blade (0.8 s)     six short bright scrapes, an even beat apart, that keep pace with the cuts: noise through a band-pass that sweeps up, each scrape pitched above the last.
 *   burst (0.7 s)     a low thump, a sine that falls with low noise on it, then small wooden knocks scattered by the seed, fewer and quieter toward the end.
 *   click (0.1 s)     a dry double tick, high then low. A solve plays it up to 48 times, so its attack is soft.
 *   drop (0.15 s)     a dull knock: a low falling sine and a muffled tap.
 *   finish (0.8 s)    the click itself, then four rising triangle notes, the last ringing on.
 *
 * Every sound goes through `card`, AdFlock's (ui/sounds/adflock/make.mjs): its peak is brought to 0.85, it is put through `tanh(1.2 s)`, each pair of samples becomes their
 * mean rounded to a multiple of 1/127 and held for both. So all five play at one level, `CUT_LEVEL` in ui/sounds.ts, which the owner sets by ear. Noise is one
 * `mulberry32` generator for each sound (its seed is in its numbers), so a re-run writes the same bytes. The script has no dependency but ui/sound-synth.mjs's
 * `mulberry32` and `wavBytes`. The sounds are original to this repository: synthesized here, from numbers, and made for Divided World (ui/credits.ts;
 * ui/sounds/sounds.json). To change a sound, change its numbers, run this script and commit the files with it.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mulberry32, wavBytes } from '../../sound-synth.mjs';

const SR = 44100;

/** Every sound's numbers. */
const PARAMS = {
  blade: { dur: 0.8, count: 6, len: 0.11, f: 5200, step: 300, open: 0.85, close: 1.2, q: 0.35, attack: 0.004, dec: 0.032, seed: 17 },
  burst: { dur: 0.7, high: 150, low: 55, drop: 0.02, dec: 0.035, thump: 0.6, cut: 300, knocks: 10, first: 0.08, last: 0.6, f0: 700, f1: 1800, partial: 2.7, knockDec: 0.008, knock: 0.45, fade: 0.55, tick: 0.3, seed: 23 },
  click: { dur: 0.1, f1: 1400, f2: 500, gap: 0.025, attack: 0.0015, dec: 0.01, tick: 0.25, tickDec: 0.0015, seed: 29 },
  drop: { dur: 0.15, high: 260, low: 130, drop: 0.03, dec: 0.035, attack: 0.002, tap: 0.6, tapDec: 0.006, cut: 900, seed: 31 },
  finish: { dur: 0.8, freqs: [523, 659, 784, 1047], start: 0.1, step: 0.09, dec: 0.07, lastDec: 0.24, level: 0.6, release: 0.08 },
};

const nOf = (dur) => Math.floor(SR * dur);
const mix = (out, at, add) => { for (let i = 0; i < add.length && at + i < out.length; i++) out[at + i] += add[i]; };
const attack = (t, att) => Math.min(t / att, 1);
const tail = (t, dur, rel) => Math.min(1, Math.max(0, (dur - t) / rel));
const sine = (ph) => Math.sin(2 * Math.PI * ph);
const triangle = (ph) => 1 - 4 * Math.abs(ph - Math.floor(ph) - 0.5);

/** A state-variable band-pass over white noise, its center `fc(t)`. */
const sweptNoise = (n, fc, q, rand) => {
  const out = new Float32Array(n);
  let low = 0, band = 0;
  for (let i = 0; i < n; i++) {
    const f = 2 * Math.sin(Math.PI * fc(i / SR) / SR), x = rand() * 2 - 1;
    const high = x - low - q * band;
    band += f * high; low += f * band;
    out[i] = band;
  }
  return out;
};
/** A one-pole low-pass in place. */
const onePole = (buf, cut) => {
  const a = 1 - Math.exp(-2 * Math.PI * cut / SR);
  let y = 0;
  for (let i = 0; i < buf.length; i++) { y += a * (buf[i] - y); buf[i] = y; }
  return buf;
};
/** A tone falling from `high` to `low` Hz over about `drop` seconds, `t` seconds in: the phase it has run. */
const falling = (p, t) => p.low * t + (p.high - p.low) * (p.drop / 4) * (1 - Math.exp(-t / (p.drop / 4)));

const SYNTH = {
  blade: (p) => {
    const s = new Float32Array(nOf(p.dur)), rand = mulberry32(p.seed), n = nOf(p.len);
    for (let k = 0; k < p.count; k++) {
      const f = p.f + p.step * k, scrape = sweptNoise(n, (t) => f * (p.open + (p.close - p.open) * (t / p.len)), p.q, rand);
      mix(s, Math.floor(SR * p.dur * k / p.count), scrape.map((v, i) => v * attack(i / SR, p.attack) * Math.exp(-i / SR / p.dec) * tail(i / SR, p.len, 0.02)));
    }
    return s;
  },
  burst: (p) => {
    const n = nOf(p.dur), rand = mulberry32(p.seed);
    const low = onePole(Float32Array.from({ length: n }, () => rand() * 2 - 1), p.cut);
    const s = Float32Array.from({ length: n }, (_, i) => {
      const t = i / SR;
      return (sine(falling(p, t)) + p.thump * 3 * low[i]) * attack(t, 0.002) * Math.exp(-t / p.dec);
    });
    for (let k = 0; k < p.knocks; k++) {
      /* One knock to each tenth of the scatter, by the seed: they never heap up, and the curve thins them toward the end. */
      const u = (k + rand()) / p.knocks, at = p.first + (p.last - p.first) * u ** 1.3;
      const f = p.f0 + (p.f1 - p.f0) * rand(), level = p.knock * (1 - p.fade * u);
      mix(s, Math.floor(SR * at), Float32Array.from({ length: nOf(0.05) }, (_, i) => {
        const t = i / SR;
        const tone = sine(f * t) + 0.4 * sine(f * p.partial * t) * Math.exp(-t / (p.knockDec / 2));
        return level * (tone * Math.exp(-t / p.knockDec) + p.tick * (rand() * 2 - 1) * Math.exp(-t / 0.001)) * attack(t, 0.0008) * tail(t, 0.05, 0.01);
      }));
    }
    return s.map((v, i) => v * tail(i / SR, p.dur, 0.03));
  },
  click: (p) => {
    const s = new Float32Array(nOf(p.dur)), rand = mulberry32(p.seed);
    [p.f1, p.f2].forEach((f, k) => {
      const from = Math.floor(SR * p.gap * k);
      for (let i = from; i < s.length; i++) {
        const t = (i - from) / SR;
        s[i] += (sine(f * t) * Math.exp(-t / p.dec) + p.tick * (rand() * 2 - 1) * Math.exp(-t / p.tickDec)) * attack(t, p.attack);
      }
    });
    return s.map((v, i) => v * tail(i / SR, p.dur, 0.02));
  },
  drop: (p) => {
    const n = nOf(p.dur), rand = mulberry32(p.seed);
    const tap = onePole(Float32Array.from({ length: n }, (_, i) => (rand() * 2 - 1) * Math.exp(-i / SR / p.tapDec)), p.cut);
    return Float32Array.from({ length: n }, (_, i) => {
      const t = i / SR;
      return (sine(falling(p, t)) * Math.exp(-t / p.dec) + p.tap * tap[i]) * attack(t, p.attack) * tail(t, p.dur, 0.02);
    });
  },
  finish: (p) => {
    const s = new Float32Array(nOf(p.dur));
    mix(s, 0, SYNTH.click(PARAMS.click));
    p.freqs.forEach((f, k) => {
      const from = Math.floor(SR * (p.start + p.step * k)), dec = k === p.freqs.length - 1 ? p.lastDec : p.dec;
      for (let i = from; i < s.length; i++) {
        const t = (i - from) / SR;
        s[i] += p.level * triangle(f * t) * attack(t, 0.004) * Math.exp(-t / dec);
      }
    });
    return s.map((v, i) => v * tail(i / SR, p.dur, p.release));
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

/** The file each sound is written to. */
const FILES = {
  blade: 'cut-to-pieces-blade.wav', burst: 'cut-to-pieces-burst.wav', click: 'cut-to-pieces-click.wav', drop: 'cut-to-pieces-drop.wav', finish: 'cut-to-pieces-finish.wav',
};

const dir = process.argv[2] ?? path.dirname(fileURLToPath(import.meta.url));
fs.mkdirSync(dir, { recursive: true });
for (const [name, file] of Object.entries(FILES)) {
  const pcm = Int16Array.from(card(SYNTH[name](PARAMS[name])), (v) => Math.round(v * 32767));
  fs.writeFileSync(path.join(dir, file), wavBytes([pcm], SR));
}
