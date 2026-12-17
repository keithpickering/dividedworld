/**
 * Writes Divided World's play landing sounds (docs/plans/2026-12-16-play-landing-plan.md, Task 8; design section 1, item 2): the air of a card thrown and the hit of one
 * landing, for each flavor and for a card thrown face down, rendered offline from the bench's stings
 * (docs/research/2026-12-16-play-landing/bench.src.html, `STINGS`, `SALTY` and `sting`, which made the same sounds in the page with the Web Audio API) in the voices and
 * the room of the event band's sounds (ui/sounds/event/make.mjs, whose Scene this one copies). Mono 32,000 Hz 16-bit WAVs.
 *
 *   node instances/divided-world/ui/sounds/landing/make.mjs [output directory]     (default: this file's folder)
 *
 *   landing-throw-<flavor>.wav   air alone, 300 ms, swept by the flavor's `lead`: sweet 1400 to 5200 Hz, salty 3200 to 500, pepperoni 700 to 4200; the back's is salty's at half the level
 *   landing-hit-<flavor>.wav     the thump and the click at 0, then the flavor's strikes (sweet: `STINGS.sweet`, D major 7th in glass; salty: `SALTY['7b5']`, a low steel root
 *                                and a climb to the flat fifth; pepperoni: `STINGS.pepperoni`, the suspended fourth in steel under glass), then the chord's tones struck together in
 *                                glass an octave up one beat after the last strike (two octaves up for salty, whose root is D3); sweet's five sparkle strikes follow, their notes and
 *                                moments drawn from the file's seeded generator, where the bench drew them with Math.random
 *   landing-hit-back.wav         the thump and the click alone, a card face down having no flavor to sound
 *
 * The throw and the hit are two files: the bench played the air for as long as the cover took to shut and the hit after it, so the hit's first strike is at 0 and the
 * page starts it when the card lands. A strike is the bench's: a `beat` (a count of the flavor's `gap` seconds; strikes on one beat sound together), a `semi`tone above the
 * flavor's root, a `level` and a material, steel or glass; `ring` scales how long each strike rings, `bright` the upper partials of steel and glass strikes, `body` the thump's level. The bench's
 * levels are used as they are (thump .45, click .28, steel .24, glass .2, the chord .05, the sparkle .03, each strike's level times those), so the voices keep the bench's balance.
 *
 * The glass's pane takes `bright` here, unlike the event band's: the bench's `ping` scales the upper partials (index above 1) of either material by it, and sweet and pepperoni's glass
 * strikes carry it (the chord's tones 0.8, the sparkle none).
 *
 * The voices, the room, the compressor (settled, its look-ahead taken out), the tail cut where a file is 60 dB under its own peak, and the seed scheme are the event band's
 * (see its script); the seed is this set's. Every file is its signal times one constant, the same for all, chosen so the loudest of them peaks at -1 dBFS. The script has no
 * dependency but ui/sound-synth.mjs and the compressor, so the same script writes the same bytes every time: the test beside the sounds (ui/landing-sounds.test.ts) runs it into
 * a scratch folder and compares those bytes with the committed files. The files are committed with the script, and are made for Divided World in this repository
 * (ui/credits.ts; ui/sounds/sounds.json). To change a sound, change this script and run it, and commit the files with it.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compress } from '../../chromium-compressor/compressor.mjs';
import { mulberry32, wavBytes } from '../../sound-synth.mjs';

const RATE = 32000;
const SEED = 0x6c616e64;
const TAU = 2 * Math.PI;
/** The loudest file's peak, in dBFS; how far under its own peak a file's tail runs out; the longest a file is rendered, seconds. */
const TOP_DB = -1;
const TAIL_DB = -60;
const SPAN = 6;
/** The event band's bus gain and room (ui/sounds/event/make.mjs): `[seconds, feedback, low-pass Hz]` for each delay. */
const BUS = 0.5;
const ROOM = [[0.083, 0.42, 2400], [0.127, 0.36, 2400]];
/** The steel's six partials as [ratio, level], and the glass pane's five. */
const STEEL = [[1, 1], [2.76, 0.6], [5.4, 0.42], [8.93, 0.28], [13.34, 0.16], [18.64, 0.1]];
const PANE = [[1, 1], [2.32, 0.5], [4.25, 0.3], [6.63, 0.16], [9.38, 0.08]];

/** How long a throw's air runs, seconds, and its level, Q and swell (the bench's `air(0, lead[0], lead[1], ..., .07, 1.6, .85)`). */
const THROW = { dur: 0.3, peak: 0.07, q: 1.6, swell: 0.85 };
/**
 * The bench's three flavors: `root` in Hz, `tones` the chord's own notes in semitones above it, `gap` a beat in seconds, `lead` the throw's sweep, and `strikes` as
 * [beat, semitones, level, material]. Salty is the bench's chosen candidate, `SALTY['7b5']` (D dominant 7th flat 5).
 */
const FLAVORS = {
  sweet: { root: 293.66, tones: [0, 4, 7, 11], gap: 0.06, ring: 1.2, bright: 1.3, body: 0.5, lead: [1400, 5200], sparkle: true,
    strikes: [[0, 0, 1, 'glass'], [1, 4, 0.85, 'glass'], [2, 7, 0.85, 'glass'], [3, 11, 1.1, 'glass']] },
  salty: { root: 146.83, tones: [0, 4, 6, 10], gap: 0.07, ring: 1.3, bright: 1.1, body: 1.3, lead: [3200, 500],
    strikes: [[0, -12, 1.2, 'steel'], [0, 0, 0.9, 'steel'], [1, 4, 0.85, 'steel'], [2, 10, 0.85, 'steel'], [3, 18, 1.15, 'steel']] },
  pepperoni: { root: 293.66, tones: [0, 5, 7, 10], gap: 0.065, ring: 1, bright: 1.2, body: 0.9, lead: [700, 4200],
    strikes: [[0, -12, 1, 'steel'], [0, 7, 0.8, 'glass'], [1, 5, 0.85, 'glass'], [1.6, 10, 0.9, 'steel'], [3, 17, 1, 'glass'], [3, 12, 0.7, 'glass']] },
};
/** A card thrown face down has no flavor: the thump of salty's weight and the click, no strike. */
const BACK_BODY = FLAVORS.salty.body;

/* ---- filters, by the Web Audio specification's formulas ---- */
/** A biquad's normalized coefficients for a band-pass (Q linear) or a low-pass (Q in dB, as Web Audio's low-pass reads it). */
function coefficients(type, f, q) {
  const w = (TAU * Math.min(f, RATE / 2 - 1)) / RATE;
  const cos = Math.cos(w), sin = Math.sin(w);
  if (type === 'bandpass') {
    const alpha = sin / (2 * q);
    const a0 = 1 + alpha;
    return [alpha / a0, 0, -alpha / a0, (-2 * cos) / a0, (1 - alpha) / a0];
  }
  const alpha = sin / (2 * 10 ** (q / 20));
  const a0 = 1 + alpha;
  return [(1 - cos) / 2 / a0, (1 - cos) / a0, (1 - cos) / 2 / a0, (-2 * cos) / a0, (1 - alpha) / a0];
}

/** A biquad run sample by sample over `x`, its frequency given by `hzAt(i)` so a sweep moves the coefficients every sample. */
function biquad(x, type, hzAt, q) {
  const y = new Float64Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0, last = NaN, c = null;
  for (let i = 0; i < x.length; i++) {
    const f = hzAt(i);
    if (f !== last) { c = coefficients(type, f, q); last = f; }
    const v = c[0] * x[i] + c[1] * x1 + c[2] * x2 - c[3] * y1 - c[4] * y2;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v;
    y[i] = v;
  }
  return y;
}

/** The bench's `env`: 0.0001 at `t`, an exponential rise to `peak` over `attack`, an exponential fall to 0.0001 at `t + dur`, held there. */
function envelope(tau, peak, dur, attack) {
  const lo = 0.0001, hi = Math.max(peak, 0.0002);
  if (tau < attack) return lo * (hi / lo) ** (tau / attack);
  if (tau < dur) return hi * (lo / hi) ** ((tau - attack) / (dur - attack));
  return lo;
}

const triangle = (phase) => 2 * Math.abs(2 * (phase - Math.floor(phase + 0.5))) - 1;
const hash = (s) => { let h = 0x811c9dc5; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193) >>> 0; return h; };

/* ---- a scene: one file's bus, its noise and its voices ---- */
class Scene {
  constructor(name) {
    this.rand = mulberry32((SEED ^ hash(name)) >>> 0);
    this.dry = new Float64Array(SPAN * RATE);
  }

  put(at, voice) {
    const from = Math.round(at * RATE);
    for (let i = 0; i < voice.length && from + i < this.dry.length; i++) this.dry[from + i] += voice[i];
  }

  noise(dur) {
    const x = new Float64Array(Math.ceil(dur * RATE));
    for (let i = 0; i < x.length; i++) x[i] = this.rand() * 2 - 1;
    return x;
  }

  /** The bench's `sub`: a sine falling from `f0` to `f1` over 60% of `dur`, then held. */
  sub(at, f0 = 110, f1 = 34, dur = 0.7, peak = 0.9) {
    const x = new Float64Array(Math.ceil((dur + 0.05) * RATE));
    let phase = 0;
    for (let k = 0; k < x.length; k++) {
      const s = Math.min(k / RATE, dur * 0.6) / (dur * 0.6);
      x[k] = Math.sin(phase) * envelope(k / RATE, peak, dur, 0.004);
      phase += (TAU * f0 * (f1 / f0) ** s) / RATE;
    }
    this.put(at, x);
  }

  /** The bench's `whoosh`: band-passed noise swept from `from` to `to`, loudest `swell` of the way in. */
  whoosh(at, from, to, dur, peak = 0.25, q = 1.2, swell = 0.5) {
    const x = biquad(this.noise(dur + 0.05), 'bandpass', (i) => from * (to / from) ** (Math.min(i / RATE, dur) / dur), q);
    for (let k = 0; k < x.length; k++) x[k] *= envelope(k / RATE, peak, dur, dur * swell);
    this.put(at, x);
  }

  /** The bench's `steel`: a plate's six partials over `root`, the first two triangles, with a hammer's thud under them; `bright` scales the upper partials. */
  steel(at, root, dur = 1.6, peak = 0.5, bright = 1) {
    const n = Math.ceil((dur + 0.1) * RATE);
    const x = new Float64Array(n);
    STEEL.forEach(([ratio, level], i) => {
      const f = root * ratio * (1 + (i % 2 ? 0.004 : -0.003));
      if (f >= RATE / 2) return;
      const d = dur / (1 + i * 0.55), p = peak * level * (i > 2 ? bright : 1);
      for (let k = 0; k < n; k++) {
        const t = k / RATE;
        if (t >= d) break;
        x[k] += (i < 2 ? triangle(f * t) : Math.sin(TAU * f * t)) * envelope(t, p, d, 0.004);
      }
    });
    const thud = biquad(this.noise(0.12), 'lowpass', () => 900, 1);
    for (let k = 0; k < thud.length; k++) x[k] += thud[k] * envelope(k / RATE, peak * 1.6, 0.11, 0.002);
    this.put(at, x);
  }

  /** The bench's `latch`: two dry clicks, 55 ms apart. */
  latch(at) {
    for (const d of [0, 0.055]) {
      const x = biquad(this.noise(0.04), 'bandpass', () => (d ? 1700 : 2600), 6);
      for (let k = 0; k < x.length; k++) x[k] *= envelope(k / RATE, 0.5, 0.035, 0.001);
      this.put(at + d, x);
    }
  }

  /** The bench's `click`: one band-passed burst of noise. */
  click(at, freq, q, peak, dur) {
    const x = biquad(this.noise(dur + 0.01), 'bandpass', () => freq, q);
    for (let k = 0; k < x.length; k++) x[k] *= envelope(k / RATE, peak, dur, 0.001);
    this.put(at, x);
  }

  /** The glass's pane, struck: five sine partials each dying quicker than the one under it, with its knock. */
  pane(at, root, dur, peak, bright = 1) {
    const n = Math.ceil((dur + 0.05) * RATE);
    const x = new Float64Array(n);
    PANE.forEach(([ratio, level], i) => {
      const f = root * ratio * (1 + (i % 2 ? 0.003 : -0.002));
      if (f >= RATE / 2) return;
      const d = dur / (1 + i * 0.7), p = peak * level * (i > 1 ? bright : 1);
      for (let k = 0; k < n; k++) {
        const t = k / RATE;
        if (t >= d) break;
        x[k] += Math.sin(TAU * f * t) * envelope(t, p, d, 0.003);
      }
    });
    const knock = biquad(this.noise(0.03), 'lowpass', () => 2400, 1);
    for (let k = 0; k < knock.length; k++) x[k] += knock[k] * envelope(k / RATE, peak * 0.35, 0.025, 0.001);
    this.put(at, x);
  }

  /** The dry bus summed with the room's feedback delays, as the bench's graph sums them. */
  render() {
    const sum = Float64Array.from(this.dry, (v) => v * BUS);
    const bus = sum.slice();
    for (const [dt, fb, f] of ROOM) {
      const d = Math.round(dt * RATE);
      const [b0, b1, b2, a1, a2] = coefficients('lowpass', f, 1);
      const v = new Float64Array(bus.length);
      let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
      for (let i = 0; i < bus.length; i++) {
        const delayed = i >= d ? v[i - d] : 0;
        const y = b0 * delayed + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
        x2 = x1; x1 = delayed; y2 = y1; y1 = y;
        v[i] = bus[i] + y * fb;
        sum[i] += y * fb;
      }
    }
    return sum;
  }
}

/* ---- the cues ---- */
/** The thump and the click at `at`, as the bench's `sting` plays them (`body` scaling both). */
const knock = (s, body) => {
  s.sub(0, 170, 55, 0.22, 0.45 * body);
  s.click(0, 1800, 4, 0.28 * Math.min(body, 1), 0.03);
};

/** A throw: air swept from the flavor's `lead[0]` to `lead[1]`, at `k` of the bench's level. */
const air = (s, lead, k = 1) => s.whoosh(0, lead[0], lead[1], THROW.dur, THROW.peak * k, THROW.q, THROW.swell);

/** A hit: the thump and click, each strike in its material, then the chord's tones together in glass one beat after the last strike, then the sparkle. */
const hit = (s, key) => {
  const c = FLAVORS[key], hz = (semi) => c.root * 2 ** (semi / 12);
  knock(s, c.body);
  for (const [beat, semi, level, mat] of c.strikes) {
    if (mat === 'steel') s.steel(beat * c.gap, hz(semi), 1.1 * c.ring, 0.24 * level, c.bright);
    else s.pane(beat * c.gap, hz(semi), 0.8 * c.ring, 0.2 * level, c.bright);
  }
  const end = (Math.max(...c.strikes.map((k) => k[0])) + 1) * c.gap;
  for (const tone of c.tones) s.pane(end, hz(tone + 12) * (c.root < 200 ? 2 : 1), 1.1 * c.ring, 0.05, 0.8);
  if (c.sparkle) for (let i = 0; i < 5; i++) {
    const at = end + 0.04 + s.rand() * 0.24, tone = c.tones[Math.floor(s.rand() * 4)];
    s.pane(at, Math.min(hz(tone + 36), 5200), 0.14, 0.03);
  }
};

const cues = {
  ...Object.fromEntries(Object.entries(FLAVORS).map(([k, c]) => [`landing-throw-${k}.wav`, (s) => air(s, c.lead)])),
  'landing-throw-back.wav': (s) => air(s, FLAVORS.salty.lead, 0.5),
  ...Object.fromEntries(Object.keys(FLAVORS).map((k) => [`landing-hit-${k}.wav`, (s) => hit(s, k)])),
  'landing-hit-back.wav': (s) => knock(s, BACK_BODY),
};

/** A scene as the bench's speakers get it: the bus and its room through the compressor, cut where its tail is TAIL_DB under its own peak, its last few milliseconds faded. */
function rendered(scene) {
  const [x] = compress([scene.render()], RATE);
  let top = 0;
  for (const v of x) top = Math.max(top, Math.abs(v));
  const floor = top * 10 ** (TAIL_DB / 20);
  let end = x.length;
  while (end > 0 && Math.abs(x[end - 1]) <= floor) end--;
  const fade = Math.min(end, Math.round(0.01 * RATE));
  for (let i = 0; i < fade; i++) x[end - 1 - i] *= i / fade;
  return x.subarray(0, end);
}

const out = path.resolve(process.argv[2] ?? path.dirname(fileURLToPath(import.meta.url)));
const files = Object.entries(cues).map(([name, cue]) => { const s = new Scene(name); cue(s); return [name, rendered(s)]; });
let top = 0;
for (const [, x] of files) for (const v of x) top = Math.max(top, Math.abs(v));
const scale = 10 ** (TOP_DB / 20) / top;
fs.mkdirSync(out, { recursive: true });
for (const [name, x] of files) fs.writeFileSync(path.join(out, name), wavBytes([Int16Array.from(x, (v) => Math.round(Math.max(-1, Math.min(1, v * scale)) * 32767))], RATE));
