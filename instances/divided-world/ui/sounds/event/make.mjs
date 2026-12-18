/**
 * Writes Divided World's event band sounds (docs/plans/2026-12-14-event-band-plan.md, Task 5; design section 7): the window opening, a latch,
 * a blade, an arrival, the empty ring and the hit of each of the six classes, rendered offline from the bench's synth
 * (docs/research/2026-12-14-event-band/hype-card.html, which made the same sounds in the page with the Web Audio API). Mono 32,000 Hz 16-bit WAVs.
 *
 *   node instances/divided-world/ui/sounds/event/make.mjs [output directory]     (default: this file's folder)
 *
 *   event-open.wav        the sub drop (120 Hz to 36) and the air rising under it
 *   event-latch.wav       two dry clicks
 *   event-blade.wav       a bright scrape that rises, and a thin ring after it
 *   event-arrive.wav      air falling from 3000 to 400 Hz
 *   event-empty.wav       the low sub (80 Hz to 28, 1.4 s) and the 61 Hz steel
 *   event-hit-debut.wav   the debut's hit, a hit with no class: the bench's open fifth (docs/research/2026-12-15-debut-band/bench.html, "Open fifth"), D A D with no third, the
 *                         same voices and room as a class's hit (docs/plans/2026-12-15-debut-band-plan.md, Task 6)
 *   event-hit-move-<story>.wav  the move band's six (docs/plans/2026-12-17-move-band-design.md, section 6; shapes from docs/research/2026-12-17-move-band/bench.html, `HITS`), each with no third so none
 *                         is heard as a class's chord, written by the same `hit`: land (a power chord on D), met (rising, D G A D), drain (the bench's `expired`: falling and fading),
 *                         struck (one heavy D over its octave), short (a minor-second clang), handover (two soft strikes). The landing's strikes are the bench's levels
 *                         times 0.75: at the bench's, it was louder than the Heel's hit, and the one scale would have changed the other twelve files' bytes
 *   event-hit-<class>.wav the class's shape struck in steel on D3 over the sub, with its chord struck together in glass, an octave up, one beat
 *                         after the last strike (docs/research/2026-12-15-class-chords/bench.html, its steel panel with "Over the steel" set to
 *                         the chord struck together); the file starts on the first strike, so the hit is at 0
 *
 * The voices are the bench's, rendered sample by sample: `sub`, `whoosh`, `steel` (the six inharmonic partials of a struck plate, with its
 * thud), `latch` and `blade`, and the glass pane's five partials for the chord, with the bench's envelopes (an exponential rise to the peak, an
 * exponential fall to 0.0001), its biquads by the Web Audio formulas, and a partial at or above half the sample rate left out. The room is the
 * band's: two feedback delays (83 ms at 0.42 and 127 ms at 0.36, each through a 2400 Hz low-pass) summed with the dry sound at the bench's bus
 * level (BUS), through the bench's dynamics compressor at Web Audio's defaults (ui/chromium-compressor/compressor.mjs, a port of Chromium's).
 * The compressor starts settled, as it is for every cue after the first of a page (the bench makes its compressor at its first cue, which
 * meets it fresh); each file is a cue alone, and a cue that overlaps an earlier one's release meets a different state. Its 6 ms look-ahead
 * is taken out: the gain is found from the signal as it arrives and applied to it 6 ms later, so each file keeps the length of its signal
 * and its first sample is at 0. A file ends where its tail is 60 dB under its own peak, and each is under 300 KB.
 *
 * Every file is that signal times one constant, the same for all, chosen so the loudest of them peaks at -1 dBFS, so the files keep the
 * set's mix. Noise is drawn from a generator seeded from SEED and the file's name. The script has no dependency but ui/sound-synth.mjs and
 * the compressor, so the same script writes the same bytes every time: the test beside the sounds (ui/event-sounds.test.ts) runs it into a
 * scratch folder and compares those bytes with the committed files. The files are committed with the script, and are made for Divided World
 * in this repository (ui/credits.ts; ui/sounds/sounds.json). To change a sound, change this script and run it, and commit the files with it.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compress } from '../../chromium-compressor/compressor.mjs';
import { mulberry32, wavBytes } from '../../sound-synth.mjs';

const RATE = 32000;
const SEED = 0x6576656e;
const TAU = 2 * Math.PI;
/** The loudest file's peak, in dBFS; how far under its own peak a file's tail runs out; the longest a file is rendered, seconds. */
const TOP_DB = -1;
const TAIL_DB = -60;
const SPAN = 6;
/** The bench's bus gain (hype-card.html `audio`). */
const BUS = 0.5;
/** The band's room: `[seconds, feedback, low-pass Hz]` for each delay. */
const ROOM = [[0.083, 0.42, 2400], [0.127, 0.36, 2400]];

/** The hit's root, D3, and one beat's length in seconds before a class's gap (the glass's 55 ms times the steel's 1.7). */
const ROOT = 146.83;
const BEAT = 0.055 * 1.7;
const hz = (semitones) => ROOT * 2 ** (semitones / 12);
/** The steel's six partials as [ratio, level], and the glass pane's five. */
const STEEL = [[1, 1], [2.76, 0.6], [5.4, 0.42], [8.93, 0.28], [13.34, 0.16], [18.64, 0.1]];
const PANE = [[1, 1], [2.32, 0.5], [4.25, 0.3], [6.63, 0.16], [9.38, 0.08]];
/**
 * One shape and one chord for each class (design section 7): `strikes` are [beat, semitones above the root, level], a beat being BEAT times `gap`,
 * and strikes on one beat sound together; `tones` are the chord's own notes; `ring` scales how long each strike rings, `body` how much of the sub it
 * keeps (none at 0), `bright` the steel's upper partials.
 */
const CLASSES = {
  face: { tones: [0, 4, 7, 14], strikes: [[0, 0, 1], [1, 7, 0.8], [2, 14, 0.8], [3, 16, 1.05]], gap: 1, ring: 1.15, body: 1, bright: 1.2 },
  heel: { tones: [0, 3, 7, 11], strikes: [[0, 11, 1.05], [1, 7, 0.8], [2, 3, 0.8], [3.2, -12, 1.2]], gap: 1.1, ring: 1.2, body: 1.3, bright: 1.5 },
  jabroni: { tones: [0, 1, 4, 7], strikes: [[0, 0, 0.9], [1, 4, 0.9], [2, 7, 0.9], [3.7, 12, 0.9], [3.7, 13, 0.9]], gap: 0.85, ring: 0.8, body: 0.5, bright: 1 },
  technician: { tones: [0, 4, 9, 14], strikes: [[0, 0, 0.85], [1, 4, 0.85], [2, 9, 0.85], [3, 14, 0.85]], gap: 0.8, ring: 1, body: 0.6, bright: 0.8 },
  tweener: { tones: [0, 4, 10, 15], strikes: [[0, 0, 1], [1, 10, 0.85], [2, 4, 0.95], [2, 15, 0.95]], gap: 1.15, ring: 1.1, body: 1, bright: 1.3 },
  lurker: { tones: [0, 4, 8], strikes: [[0, 0, 0.7], [1, 4, 0.6], [2, 8, 0.5], [3.4, 16, 0.32]], gap: 1.5, ring: 1.7, body: 0, bright: 0.5 },
};
/** The debut's open fifth, a shape beside the classes' (a hit with no class takes it), at the bench's levels: it is not the loudest file (the Heel's is), so the other eleven keep their bytes. */
const SHAPES = {
  ...CLASSES,
  debut: { tones: [0, 7, 12], strikes: [[0, 0, 1], [1, 7, 0.85], [2.2, 12, 1.1]], gap: 1.1, ring: 1.3, body: 1.1, bright: 1 },
  /** The move band's six, at the bench's levels (none is the loudest file, so the other twelve keep their bytes; the landing's strikes are the bench's levels times 0.75, because at the bench's levels, and still at 0.8, it was louder than the Heel's hit, the loudest of the twelve, and the script's one scale would have moved all of theirs). */
  'move-land': { tones: [0, 7, 12], strikes: [[0, 0, 0.9], [0, 7, 0.675], [0, -12, 0.75]], gap: 1, ring: 1.3, body: 1.35, bright: 1.1 },
  'move-met': { tones: [0, 5, 7, 12], strikes: [[0, 0, 1], [1, 5, 0.8], [2, 7, 0.85], [3, 12, 1.15]], gap: 0.9, ring: 1.2, body: 1, bright: 1.3 },
  'move-drain': { tones: [0, 7], strikes: [[0, 12, 0.55], [1.4, 7, 0.45], [3, 0, 0.4]], gap: 1.3, ring: 1.6, body: 0.25, bright: 0.5 },
  'move-struck': { tones: [0, 12], strikes: [[0, 0, 1.25], [0, -12, 1.05]], gap: 1, ring: 1.4, body: 1.4, bright: 1.1 },
  'move-short': { tones: [0, 1], strikes: [[0, 0, 1.1], [0, 1, 0.9], [1.3, -12, 1]], gap: 1, ring: 1.2, body: 1.2, bright: 1.4 },
  'move-handover': { tones: [0, 7], strikes: [[0, 7, 0.6], [1.6, 0, 0.6]], gap: 1.2, ring: 1.3, body: 0.2, bright: 0.6 },
};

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

  /** The bench's `whoosh`: band-passed noise swept from `from` to `to`, loudest half way in. */
  whoosh(at, from, to, dur, peak = 0.25, q = 1.2) {
    const x = biquad(this.noise(dur + 0.05), 'bandpass', (i) => from * (to / from) ** (Math.min(i / RATE, dur) / dur), q);
    for (let k = 0; k < x.length; k++) x[k] *= envelope(k / RATE, peak, dur, dur * 0.5);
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

  blade(at) { this.whoosh(at, 2200, 9000, 0.22, 0.3, 3); this.steel(at + 0.16, 2093, 0.9, 0.12, 1.4); }

  /** The glass's pane, struck: five sine partials each dying quicker than the one under it, with its knock. */
  pane(at, root, dur, peak) {
    const n = Math.ceil((dur + 0.05) * RATE);
    const x = new Float64Array(n);
    PANE.forEach(([ratio, level], i) => {
      const f = root * ratio * (1 + (i % 2 ? 0.003 : -0.002));
      if (f >= RATE / 2) return;
      const d = dur / (1 + i * 0.7), p = peak * level;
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
/** The hit: the sub on the first strike, the shape struck in steel, then the chord struck together in glass one beat after the last strike. */
const hit = (s, key) => {
  const c = SHAPES[key], beat = BEAT * c.gap;
  if (c.body > 0) s.sub(0, 140, 30, 0.9, Math.min(1, 0.35 + 0.65 * c.body));
  c.strikes.forEach(([b, semi, level], i) => {
    const first = i === 0;
    s.steel(b * beat, hz(semi), (first ? 2 : 1.5) * c.ring, (first ? 0.5 : 0.34) * level, c.bright * 0.8);
  });
  const chordAt = (Math.max(...c.strikes.map((k) => k[0])) + 1) * beat;
  for (const tone of c.tones) s.pane(chordAt, hz(tone + 12), 1.4 * c.ring, 0.05);
};

const cues = {
  'event-open.wav': (s) => { s.sub(0, 120, 36, 0.8, 0.8); s.whoosh(0, 300, 2400, 0.5, 0.16); },
  'event-latch.wav': (s) => s.latch(0),
  'event-blade.wav': (s) => s.blade(0),
  'event-arrive.wav': (s) => s.whoosh(0, 3000, 400, 0.24, 0.2),
  'event-empty.wav': (s) => { s.sub(0, 80, 28, 1.4, 0.9); s.steel(0, 61, 2.8, 0.32, 0.4); },
  ...Object.fromEntries(Object.keys(SHAPES).map((k) => [`event-hit-${k}.wav`, (s) => hit(s, k)])),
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
