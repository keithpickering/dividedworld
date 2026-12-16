/**
 * Writes Divided World's board click (docs/plans/2026-12-16-board-click-plan.md, Task 3): the sound the board makes as a page starts to open, one mono 16-bit WAV at
 * 44,100 Hz, `board-navigate.wav`, 0.21 s.
 *
 *   node instances/divided-world/ui/sounds/board/make.mjs [output directory]     (default: this file's folder)
 *
 * It is the bench's Knock-knock (docs/research/2026-12-16-board-click/bench.html, `render` with `knock`, `lowpass` and `throughCard`) at the owner's values: a click that is
 * two small wooden knocks, a falling triangle with a snap of noise, low-passed, the second higher and softer than the first, and then put through the bench's "sound card" so
 * it sounds as a page click did on an old machine, which is the board's own sound as the glass's are the glass's. Each knock is one oscillator whose pitch falls from
 * 2000 Hz to 640 Hz (times the knock's pitch ratio) with a time constant of a quarter of 5 ms, under an envelope with no attack that reaches silence at 8 ms, with a 2 ms burst of
 * white noise at its start, all through a resonant low-pass at 5100 Hz, Q 1.7 (the cookbook biquad, run over the knock alone). The first knock is at 0 s at pitch 1 and level 1; the
 * second at 0.08 s at pitch 1.65 and level 0.25. They are summed at 0.8 times their level, through `tanh`, and then the card: each pair of samples becomes their mean, rounded to a
 * multiple of 1/127 and held for both (22 kHz, 8 bits).
 *
 * The noise is one generator, `mulberry32(7)`, drawn once a sample by the first knock over its whole length and then by the second, so a re-run writes the same bytes; the test
 * beside the sound (ui/board-sounds.test.ts) runs this script into a scratch folder and compares those bytes with the committed file. The script has no dependency but
 * ui/sound-synth.mjs. The sound is original to this repository: synthesized here, from numbers, and made for Divided World (ui/credits.ts; ui/sounds/sounds.json). The level it
 * plays at is `BOARD_LEVEL` in ui/sounds.ts, which the owner sets by ear. To change the sound, change this script and run it, and commit the file with it.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mulberry32, wavBytes } from '../../sound-synth.mjs';

const SR = 44100;
const NAME = 'board-navigate.wav';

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

const dir = process.argv[2] ?? path.dirname(fileURLToPath(import.meta.url));
fs.mkdirSync(dir, { recursive: true });
const pcm = Int16Array.from(render(), (v) => Math.round(v * 32767));
fs.writeFileSync(path.join(dir, NAME), wavBytes([pcm], SR));
