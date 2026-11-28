/**
 * Writes Laugh Track's chip sounds, the crowd the Console Slog terminal murmurs and cheers with
 * (docs/plans/2026-11-28-slog-forms-design.md, section 3; plan Task 5): four mono 22,050 Hz 16-bit WAVs made from a seeded synth,
 * after the bench's (docs/research/2026-11-28-slog-forms/01-forms.html), which made the same sounds in the page.
 *
 *   node instances/divided-world/ui/sounds/chip/make.mjs [output directory]     (default: this file's folder)
 *
 *   chip-murmur.wav  a 2 s loop of band-passed noise swelling like a crowd; its ends are cross-faded so it loops without a click
 *   chip-laugh.wav   a few "ha"s, square waves falling in pitch, in a crowd of three
 *   chip-cheer.wav   a rising whoop with a swell of noise under it, in a crowd of three
 *   chip-boo.wav     the sad trombone: a sawtooth falling from 180 to 120 Hz over 1.2 s
 *
 * Every sound is quantized to 5 bits, which is what makes it a chip's and keeps the files short. The only source of chance is the
 * seeded generator below and the script has no dependency, so the same script writes the same bytes every time: the test beside
 * the sounds (ui/chip-sounds.test.ts) runs it into a scratch folder and compares those bytes with the committed files. The files
 * are made for Divided World in this repository, so they are credited as that (ui/credits.ts) and are not in `sounds.json`,
 * which lists the shipped MP3s. To change a sound, change this script and run it, and commit the files with it.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RATE = 22050;
const SEED = 0x6b617966;
/** The levels a chip's quantizer holds, a side. */
const STEPS = 16;
/** The loudest sample of every file, as a share of full scale: the slots' gains (ui/sounds.ts) leave the rest to the mix. */
const PEAK = 0.5;

/** mulberry32: a small, fixed generator, so the noise is the same on every machine. */
const prng = (seed) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
const rand = prng(SEED);
const noise = () => rand() * 2 - 1;
const samples = (seconds) => new Float64Array(Math.round(seconds * RATE));

/** A biquad band-pass (the audio cookbook's, constant 0 dB peak gain) over `x`. */
function bandpass(x, hz, q) {
  const w = (2 * Math.PI * hz) / RATE;
  const alpha = Math.sin(w) / (2 * q);
  const a0 = 1 + alpha;
  const b0 = alpha / a0, b2 = -alpha / a0, a1 = (-2 * Math.cos(w)) / a0, a2 = (1 - alpha) / a0;
  const y = new Float64Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    y[i] = b0 * x[i] + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = y[i];
  }
  return y;
}

const square = (phase, duty) => ((phase % 1) < duty ? 1 : -1);
const saw = (phase) => 2 * (phase % 1) - 1;

/** Adds `voice` into `into` from `at` seconds, scaled by `amount`. */
function mix(into, voice, at, amount) {
  const from = Math.round(at * RATE);
  for (let i = 0; i < voice.length && from + i < into.length; i++) into[from + i] += voice[i] * amount;
}

/** Scales a sound so its loudest sample is PEAK, and rounds it to the chip's levels as 16-bit samples. */
function toPcm(x) {
  let top = 0;
  for (const v of x) top = Math.max(top, Math.abs(v));
  const out = new Int16Array(x.length);
  for (let i = 0; i < x.length; i++) {
    const q = Math.round(((x[i] / top) * PEAK) * STEPS) / STEPS;
    out[i] = Math.round(q * 32767);
  }
  return out;
}

/** A mono 16-bit PCM WAV file. */
function wav(pcm) {
  const data = Buffer.alloc(pcm.length * 2);
  pcm.forEach((v, i) => data.writeInt16LE(v, i * 2));
  const head = Buffer.alloc(44);
  head.write('RIFF', 0); head.writeUInt32LE(36 + data.length, 4); head.write('WAVE', 8);
  head.write('fmt ', 12); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22);
  head.writeUInt32LE(RATE, 24); head.writeUInt32LE(RATE * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34);
  head.write('data', 36); head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}

/** The crowd's murmur: noise through a band-pass near the bench's 700 Hz, swelling twice in the loop. */
function murmur() {
  const length = 2 * RATE;
  /* Longer than the loop by the cross-fade, so the tail can be laid over the head: the loop's last sample then runs into its first as the noise runs on. */
  const fade = Math.round(0.25 * RATE);
  const raw = new Float64Array(length + fade);
  for (let i = 0; i < raw.length; i++) raw[i] = noise();
  const band = bandpass(raw, 700, 0.8);
  const out = new Float64Array(length);
  for (let i = 0; i < length; i++) {
    /* The bench's swell is a sine; a whole number of cycles in the loop is one that meets itself. */
    const swell = 0.6 + 0.4 * Math.sin((2 * Math.PI * 2 * i) / length);
    let v = band[i];
    if (i < fade) {
      const t = i / fade;
      v = v * Math.sin((t * Math.PI) / 2) + band[length + i] * Math.cos((t * Math.PI) / 2);
    }
    out[i] = v * swell;
  }
  return out;
}

/** One voice's "ha": a square wave with a breath of noise, falling in pitch, with a short envelope. */
function ha(startHz, seconds) {
  const x = samples(seconds);
  let phase = 0;
  for (let i = 0; i < x.length; i++) {
    const t = i / x.length;
    phase += (startHz * (1 - 0.35 * t)) / RATE;
    const env = Math.min(1, i / (0.01 * RATE)) * (1 - t) ** 1.5;
    x[i] = (0.8 * square(phase, 0.25) + 0.2 * noise()) * env;
  }
  return x;
}

function laugh() {
  const out = samples(0.9);
  for (let voice = 0; voice < 3; voice++) {
    const hz = 260 + voice * 70 + rand() * 30;
    for (let k = 0; k < 4; k++) mix(out, ha(hz * (1 - 0.04 * k), 0.13), 0.02 * voice + k * 0.17 + rand() * 0.02, 1 - 0.15 * k);
  }
  return out;
}

/** The cheer: a whoop climbing in pitch over a swell of band-passed noise, a crowd of three a little apart. */
function cheer() {
  const seconds = 1.1;
  const out = samples(seconds);
  for (let voice = 0; voice < 3; voice++) {
    const x = samples(0.8);
    let phase = 0;
    const base = 330 + voice * 55;
    for (let i = 0; i < x.length; i++) {
      const t = i / x.length;
      phase += (base * (1 + 0.9 * t)) / RATE;
      const env = Math.min(1, t / 0.15) * (1 - t) ** 0.8;
      x[i] = square(phase, 0.5 - 0.2 * t) * env;
    }
    mix(out, x, 0.05 * voice + rand() * 0.02, 1);
  }
  const hush = new Float64Array(out.length);
  for (let i = 0; i < hush.length; i++) hush[i] = noise();
  const band = bandpass(hush, 1200, 0.7);
  for (let i = 0; i < out.length; i++) {
    const t = i / out.length;
    out[i] += band[i] * 1.6 * Math.sin(Math.PI * t) ** 2;
  }
  return out;
}

/** The sad trombone, as the bench plays it: a sawtooth falling 180 to 120 Hz over 1.2 s, in and out of a short envelope. */
function boo() {
  const x = samples(1.4);
  let phase = 0;
  for (let i = 0; i < x.length; i++) {
    const s = i / RATE;
    phase += (s < 1.2 ? 180 - 60 * (s / 1.2) : 120) / RATE;
    const env = s < 0.1 ? s / 0.1 : Math.max(0, 1 - (s - 0.1) / 1.3) ** 2;
    x[i] = saw(phase) * env;
  }
  return x;
}

const sounds = { 'chip-murmur.wav': murmur, 'chip-laugh.wav': laugh, 'chip-cheer.wav': cheer, 'chip-boo.wav': boo };

const out = path.resolve(process.argv[2] ?? path.dirname(fileURLToPath(import.meta.url)));
fs.mkdirSync(out, { recursive: true });
for (const [name, make] of Object.entries(sounds)) fs.writeFileSync(path.join(out, name), wav(toPcm(make())));
