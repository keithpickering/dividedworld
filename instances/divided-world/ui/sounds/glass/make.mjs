/**
 * Writes Divided World's glass interface sounds (docs/plans/2026-12-14-glass-sounds-plan.md, Task 3): the ticks, pings, panes and seats
 * the glass makes as it is pressed, opened and crossed, rendered offline from the bench's synth (docs/research/2026-12-14-glass-sounds/bench.html,
 * which made the same sounds in the page with the Web Audio API). Mono 32,000 Hz 16-bit WAVs, and stereo for a screen's or a strip's pane,
 * which crosses the speakers.
 *
 *   node instances/divided-world/ui/sounds/glass/make.mjs [output directory]     (default: this file's folder)
 *
 * A press and a landing are each a chord gesture, one chord per quadrant (docs/research/2026-12-15-class-chords/bench.html; the owner's
 * decision of 2026-12-15): the landing strikes the chord's pitches across its gaps over the impact, the press its first two an octave up.
 * The landing's sparkle draws from the scene's seeded generator, so a re-run writes the same bytes.
 *
 * The voices are the bench's, rendered sample by sample: `ping` (a struck pane, five sine partials with its knock), `click`, `air`,
 * `sine`, `thump` and `pane`, and the play landing's `steel` for a card's arming, with the bench's envelopes (an exponential rise to the peak, an exponential fall to 0.0001), its biquad band-pass
 * and low-pass by the Web Audio formulas with the coefficients moved every sample along a sweep, a partial at or above 16,000 Hz left
 * out, and equal-power panning as Web Audio's panner does a mono input. The room is the bench's at its default (two feedback delays,
 * 61 ms at 0.30 and 97 ms at 0.26, each through a 3600 Hz low-pass, fed at 0.27, summed with the dry sound); a file runs until its tail
 * is 60 dB under its own peak. The bench's bus is rendered as the bench ran it (`menu-back` uses the band room (`BAND_ROOM`), not the bench's room, as before): the dry sound and the room summed at the bench's default bus level (BUS), through the
 * bench's dynamics compressor at Web Audio's defaults (ui/chromium-compressor/compressor.mjs, a port of Chromium's; the owner's answer of 2026-12-15 on
 * issue #1726). The compressor starts settled, as it is for every cue after the first of a page (the bench makes its compressor at its first cue, which meets it fresh); each file is a cue alone, and a cue that overlaps an earlier one's release meets a different state. Its 6 ms look-ahead delay is taken out.
 *
 * Every file is that signal times one constant, the same for all, chosen so the loudest of them peaks at -1 dBFS, so the files
 * keep the set's mix and no slot's gain need be taken from a measurement. The menu's opening is not a file of this set: the glass's
 * `menu-open` slot plays the event band's `event-open.wav` (sounds/event/make.mjs), one file for both (issue #1731). Noise is drawn from a generator seeded from SEED and the file's name, so adding a file
 * leaves the other files' noise alone; the one mix constant, and so every file's level, moves if the new file is the loudest. The script
 * has no dependency but ui/sound-synth.mjs and ui/chromium-compressor/compressor.mjs, so the same script writes the same bytes every time: the test beside the sounds (ui/glass-sounds.test.ts) runs it into a scratch folder and compares those bytes with the
 * committed files. The files are made for Divided World in this repository (ui/credits.ts; ui/sounds/sounds.json). To change a sound,
 * change this script and run it, and commit the files with it.
 *
 * The fill's ticks (docs/plans/2026-12-15-glass-entrances-plan.md, Task 6; the Type voice of docs/research/2026-12-15-glass-entrances/bench.js, `VOICES.type`):
 * `fill-text-0..3` (a 9 ms burst of noise through a band-pass, the four centered from 3200 to 5400 Hz), `fill-set-0..3` (noise at 1500 Hz for 16 ms over a sine
 * falling from 190 to 120 Hz in 30 ms) and `fill-count-0..9` (a 35 ms sine on the pentatonic scale from D6, then the same five an octave up), each at a low send
 * of the bench's room. They are levelled against the pane, not by the one constant: each is scaled after its render so its peak is the plan's number of dB under
 * `screen-smooth-right`'s (17, 14 and 25) and then takes the same constant as every other file; they are far quieter than the loudest file, so they do not move
 * that constant, and no other file's bytes change.
 *
 * The pane's open and close (docs/plans/2026-12-16-pane-sounds-plan.md, Task 2; docs/research/2026-12-16-pane-sounds/candidates.mjs, B): `pane-open-<feel>` and
 * `pane-close-<feel>` for `smooth`, `snappy` and `still`, a breath of air swept up (open) or down (close) over a small falling sub (`still` is the sub alone), in the band's two delays at a lower
 * send (`PANE_ROOM`). The files are mono; they are quieter than the loudest file, so they do not move the one constant, and no other file's bytes change.
 *
 * The arming of a card (docs/plans/2026-12-19-hand-sounds-plan.md, Task 2; docs/research/2026-12-19-hand-sounds/candidates.mjs, A): `arm-sweet`, `arm-salty` and `arm-pepperoni`, a latch's
 * click and the few notes of the flavor's own chord, cut short. Salty and pepperoni open on `steel`, the play landing's struck steel (sounds/landing/make.mjs), which the glass had no voice for.
 * They are quieter than the loudest file, so they do not move the one constant, and no other file's bytes change.
 *
 * The link's tap (docs/plans/2026-12-20-press-and-landing-sounds-plan.md, Task 2; docs/research/2026-12-20-link-and-post-sounds/candidates.mjs, E, Chit):
 * a click lower and longer than a fingertip, quieter than the loudest file, so it does not move the one constant and no other file's bytes change.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compress } from '../../chromium-compressor/compressor.mjs';
import { mulberry32, wavBytes } from '../../sound-synth.mjs';

const RATE = 32000;
const SEED = 0x676c6173;
/** The loudest file's peak, in dBFS; and how far under its own peak a file's tail runs out. */
const TOP_DB = -1;
const TAIL_DB = -60;
/** The bench's bus level at its defaults (bench.html `setLevels`: 0.9 times its volume slider, 60, squared), which is the level its compressor is fed. */
const BUS = 0.9 * 0.6 ** 2;
/** The longest a file is rendered, seconds, before its tail is cut. */
const SPAN = 4;
const TAU = 2 * Math.PI;

/* ---- the bench's notes ---- */
/** D major pentatonic from D5: every pitched cue takes its note from here. */
const S = [587.33, 659.25, 739.99, 880, 987.77, 1174.66, 1318.51, 1479.98, 1760, 1975.53, 2349.32, 2637.02];
const D4 = 293.66;
/** Semitones above D4 to Hz. */
const hz = (semi) => D4 * 2 ** (semi / 12);
/**
 * One chord gesture per quadrant (docs/research/2026-12-15-class-chords/bench.html, the owner's decision of 2026-12-15): `strikes` are
 * [beat, semitones above D4, level], a beat being 55 ms times `gap`; `ring` scales how long each strike rings, `body` how much of the
 * landing's impact it keeps, `bright` the pane's upper partials; `tones` are the chord's own notes, which the landing's sparkle draws from.
 */
const CHORD = {
  excitedPositive: { strikes: [[0, 0, 1], [1, 7, 0.8], [2, 14, 0.8], [3, 16, 1.05]], gap: 1, ring: 1.15, body: 1, bright: 1.2, tones: [0, 4, 7, 14] },
  excitedNegative: { strikes: [[0, 11, 1.05], [1, 7, 0.8], [2, 3, 0.8], [3.2, -12, 1.2]], gap: 1.1, ring: 1.2, body: 1.3, bright: 1.5, tones: [0, 3, 7, 11] },
  calmPositive: { strikes: [[0, 0, 0.85], [1, 4, 0.85], [2, 9, 0.85], [3, 14, 0.85]], gap: 0.8, ring: 1, body: 0.6, bright: 0.8, tones: [0, 4, 9, 14] },
  boredNegative: { strikes: [[0, 0, 0.9], [1, 4, 0.9], [2, 7, 0.9], [3.7, 12, 0.9], [3.7, 13, 0.9]], gap: 0.85, ring: 0.8, body: 0.5, bright: 1, tones: [0, 1, 4, 7] },
};
/** A beat's length in seconds, before a chord's own `gap`. */
const BEAT = 0.055;
/** The play landing's struck steel (sounds/landing/make.mjs), which the glass set has no other voice for: partials as [ratio, level]. */
const STEEL = [[1, 1], [2.76, 0.6], [5.4, 0.42], [8.93, 0.28], [13.34, 0.16], [18.64, 0.1]];
/** The reaction's impact, in seconds into the file: the engine's LAND_LEAD_MS (engine/ui/glass/cues.ts). */
const LAND_LEAD = 0.15;
/** Snappy is the smooth sound with every time in its pane times this, and every frequency unchanged. */
const SNAP = 0.7;
/** The bench's glass: partials as [ratio, level], the share by which each upper partial dies quicker, its knock's low-pass and level. */
const GLASS = { parts: [[1, 1], [2.32, 0.5], [4.25, 0.3], [6.63, 0.16], [9.38, 0.08]], fall: 0.7, hammer: 2400, knock: 0.35 };

/* ---- filters, by the Web Audio specification's formulas ---- */
/** A biquad's normalized coefficients for a band-pass (Q linear) or a low-pass (Q in dB, as Web Audio's low-pass reads it). */
function coefficients(type, hz, q) {
  const w = (TAU * Math.min(hz, RATE / 2 - 1)) / RATE;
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
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  let lastHz = NaN, c = null;
  for (let i = 0; i < x.length; i++) {
    const hz = hzAt(i);
    if (hz !== lastHz) { c = coefficients(type, hz, q); lastHz = hz; }
    const v = c[0] * x[i] + c[1] * x1 + c[2] * x2 - c[3] * y1 - c[4] * y2;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v;
    y[i] = v;
  }
  return y;
}

/** The bench's `env`: 0.0001 at `t`, an exponential rise to `peak` over `attack`, an exponential fall to 0.0001 at `t + dur`, held there. */
function envelope(tau, t, peak, dur, attack) {
  const lo = 0.0001, hi = Math.max(peak, 0.0002);
  if (tau < t) return lo;
  if (tau < t + attack) return lo * (hi / lo) ** ((tau - t) / attack);
  if (tau < t + dur) return hi * (lo / hi) ** ((tau - t - attack) / (dur - attack));
  return lo;
}

/* ---- a scene: one file's bus, its noise and its voices ---- */
const hash = (s) => { let h = 0x811c9dc5; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193) >>> 0; return h; };

class Scene {
  constructor(name) {
    this.rand = mulberry32((SEED ^ hash(name)) >>> 0);
    this.l = new Float64Array(SPAN * RATE);
    this.r = new Float64Array(SPAN * RATE);
  }

  /** A mono voice into both sides, or panned (`gl`, `gr` per frame) across them. */
  put(t, voice, pan) {
    const from = Math.round(t * RATE);
    for (let i = 0; i < voice.length && from + i < this.l.length; i++) {
      if (pan) { const [gl, gr] = pan(from + i); this.l[from + i] += voice[i] * gl; this.r[from + i] += voice[i] * gr; }
      else { this.l[from + i] += voice[i]; this.r[from + i] += voice[i]; }
    }
  }

  /** The bench's noiseSrc: `dur` seconds of white noise from the scene's generator. */
  noise(dur) {
    const n = Math.ceil(dur * RATE);
    const x = new Float64Array(n);
    for (let i = 0; i < n; i++) x[i] = this.rand() * 2 - 1;
    return x;
  }

  /** A struck pane: root in Hz, `dur` seconds to silence, `bright` scales the upper partials. */
  ping(at, root, dur = 0.3, peak = 0.12, bright = 1) {
    const stop = dur + 0.05;
    const n = Math.ceil(stop * RATE);
    const sum = new Float64Array(n);
    GLASS.parts.forEach(([ratio, level], i) => {
      if (root * ratio > 16000) return;
      const hz = root * ratio * (1 + (i % 2 ? 0.003 : -0.002));
      const d = dur / (1 + i * GLASS.fall);
      const p = peak * level * (i > 1 ? bright : 1);
      for (let k = 0; k < n; k++) sum[k] += Math.sin(TAU * hz * (k / RATE)) * envelope(k / RATE, 0, p, d, 0.003);
    });
    const knock = this.noise(0.03);
    const lp = biquad(knock, 'lowpass', () => GLASS.hammer, 1);
    for (let k = 0; k < lp.length; k++) sum[k] += lp[k] * envelope(k / RATE, 0, peak * GLASS.knock, 0.025, 0.001);
    this.put(at, sum);
  }

  /**
   * A struck steel, the play landing's (sounds/landing/make.mjs): six partials, the first two triangle waves, a low thud of noise under them.
   * `bright` scales the partials above the third.
   */
  steel(at, root, dur = 0.4, peak = 0.1, bright = 1) {
    const tri = (p) => 2 * Math.abs(2 * (p - Math.floor(p + 0.5))) - 1;
    const x = new Float64Array(Math.ceil((dur + 0.1) * RATE));
    STEEL.forEach(([ratio, level], i) => {
      const f = root * ratio * (1 + (i % 2 ? 0.004 : -0.003));
      if (f >= RATE / 2) return;
      const d = dur / (1 + i * 0.55), p = peak * level * (i > 2 ? bright : 1);
      for (let k = 0; k < x.length && k / RATE < d; k++) x[k] += (i < 2 ? tri(f * (k / RATE)) : Math.sin(TAU * f * (k / RATE))) * envelope(k / RATE, 0, p, d, 0.004);
    });
    const thud = biquad(this.noise(0.12), 'lowpass', () => 900, 1);
    for (let k = 0; k < thud.length; k++) x[k] += thud[k] * envelope(k / RATE, 0, peak * 1.2, 0.08, 0.002);
    this.put(at, x);
  }

  /** One half of the band's latch: a dry click. */
  click(at, freq = 2600, q = 6, peak = 0.2, dur = 0.025) {
    const x = biquad(this.noise(dur + 0.01), 'bandpass', () => freq, q);
    for (let k = 0; k < x.length; k++) x[k] *= envelope(k / RATE, 0, peak, dur, 0.001);
    this.put(at, x);
  }

  /** Air: a band of noise swept up or down; `swell` is how far in the loudest moment comes; `pan` is [from, to] across the speakers. */
  air(at, from, to, dur, peak = 0.06, q = 1.4, swell = 0.5, pan = null) {
    const sweep = (i) => from * (to / from) ** (Math.min(i / RATE, dur) / dur);
    const x = biquad(this.noise(dur + 0.05), 'bandpass', sweep, q);
    for (let k = 0; k < x.length; k++) x[k] *= envelope(k / RATE, 0, peak, dur, dur * swell);
    let law = null;
    if (pan) {
      const first = Math.round(at * RATE);
      law = (frame) => {
        const p = pan[0] + (pan[1] - pan[0]) * Math.min(Math.max((frame - first) / RATE / dur, 0), 1);
        const angle = ((p + 1) / 2) * (Math.PI / 2);
        return [Math.cos(angle), Math.sin(angle)];
      };
    }
    this.put(at, x, law);
  }

  /** A sine falling or rising: `hz(τ)` its frequency, `peak` its level, for `stop` seconds. */
  sine(at, hz, peak, dur, attack, stop) {
    const n = Math.ceil(stop * RATE);
    const x = new Float64Array(n);
    let phase = 0;
    for (let k = 0; k < n; k++) {
      x[k] = Math.sin(phase) * envelope(k / RATE, 0, peak, dur, attack);
      phase += (TAU * hz(k / RATE)) / RATE;
    }
    this.put(at, x);
  }

  /** The sub, as a thump: short, and never as low as the band's. It takes 60% of `dur` to fall from `f0` to `f1`. */
  thump(at, f0 = 150, f1 = 60, dur = 0.2, peak = 0.35) {
    this.sine(at, (s) => f0 * (f1 / f0) ** (Math.min(s, dur * 0.6) / (dur * 0.6)), peak, dur, 0.003, dur + 0.05);
  }

  /** A pane moving through the air (the bench's): a wide low band for its body and a narrow high one for its edge; `speed` scales its times. */
  pane(at, dur, weight = 1, arrive = true, pan = null, depth = 1, speed = 1) {
    at *= speed; dur *= speed;
    const k = depth, sw = arrive ? 0.78 : 0.18;
    const [b0, b1] = arrive ? [140 * k, 620 * k] : [620 * k, 140 * k];
    const [e0, e1] = arrive ? [900 * k, 4200 * k] : [4200 * k, 900 * k];
    this.air(at, b0, b1, dur, 0.2 * weight, 0.6, sw, pan);
    this.air(at, e0, e1, dur, 0.07 * weight, 2.2, sw, pan);
    if (k < 1) this.sine(at, (s) => 48 + (66 - 48) * Math.min(s / dur, 1), 0.22 * weight, dur * 1.15, dur * sw, dur * 1.2 + 0.05);
    if (arrive) this.thump(at + dur * 0.86, 130 * k, 52 * Math.max(k, 0.7), (0.16 / k) * speed, 0.3 * weight);
  }

  /** The signal before the mix: the dry bus summed with `room`'s feedback delays, `[seconds, feedback, low-pass Hz]` each, fed at `feed`. */
  render(room, feed) {
    return [this.l, this.r].map((dry) => {
      const sum = Float64Array.from(dry);
      for (const [dt, fb, hz] of room) {
        const d = Math.round(dt * RATE);
        const [b0, b1, b2, a1, a2] = coefficients('lowpass', hz, 1);
        const v = new Float64Array(dry.length);
        let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
        for (let i = 0; i < dry.length; i++) {
          const delayed = i >= d ? v[i - d] : 0;
          const y = b0 * delayed + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
          x2 = x1; x1 = delayed; y2 = y1; y1 = y;
          v[i] = dry[i] * feed + y * fb;
          sum[i] += y * fb;
        }
      }
      return sum;
    });
  }
}

/** The bench's room at its default, and the event band's. */
const ROOM = { delays: [[0.061, 0.3, 3600], [0.097, 0.26, 3600]], feed: 0.27 };
const BAND_ROOM = { delays: [[0.083, 0.42, 2400], [0.127, 0.36, 2400]], feed: 1 };

/**
 * The sound of a scene as the bench's speakers get it, both sides: the bus at the bench's level, with its room, through the bench's compressor
 * (the dry bus and the room both go into it, as in the bench), cut where its tail is TAIL_DB under its own peak, with its last few milliseconds faded out.
 */
function rendered(scene, { delays, feed } = ROOM) {
  const sides = compress(scene.render(delays, feed).map((s) => s.map((v) => v * BUS)), RATE);
  let top = 0;
  for (const s of sides) for (const v of s) top = Math.max(top, Math.abs(v));
  const floor = top * 10 ** (TAIL_DB / 20);
  let end = 0;
  for (const s of sides) for (let i = s.length - 1; i >= end; i--) if (Math.abs(s[i]) > floor) { end = i + 1; break; }
  const fade = Math.min(end, Math.round(0.01 * RATE));
  for (const s of sides) for (let i = 0; i < fade; i++) s[end - 1 - i] *= i / fade;
  return sides.map((s) => s.subarray(0, end));
}

/* ---- the cues: each a function of a scene, as the bench's play functions are ---- */
/** The press: the latch's click and the chord's first two strikes an octave up, no more than 60 ms apart. */
const press = (s, quad) => {
  const c = CHORD[quad], gap = Math.min(BEAT * c.gap, 0.06);
  s.click(0, 3200, 5, 0.22, 0.02);
  for (const [beat, semi, level] of c.strikes.slice(0, 2)) s.ping(Math.min(beat, 1) * gap, hz(semi + 12), 0.22, 0.13 * level);
};
const primary = (s) => { s.click(0, 2200, 5, 0.28, 0.025); s.ping(0, S[0], 0.35, 0.16, 1.2); s.ping(0, S[3], 0.3, 0.08); };
const refusal = (s) => { s.thump(0, 120, 70, 0.16, 0.4); s.click(0, 500, 2, 0.3, 0.05); s.ping(0, 233, 0.16, 0.14, 0.3); s.ping(0.11, 196, 0.2, 0.12, 0.3); };
const tab = (s, i) => { s.click(0, 2600, 6, 0.18, 0.02); s.ping(0, S[i], 0.16, 0.09); };
const subtab = (s, i) => { s.click(0, 3400, 8, 0.12, 0.015); s.ping(0, S[7 + i], 0.09, 0.06); };
/** The landing: the impact (scaled by the chord's body), the chord across its gaps, and five sparkle pings from its own notes over the tail. */
const land = (s, quad) => {
  const c = CHORD[quad], at = LAND_LEAD, w = c.body, gap = BEAT * c.gap;
  s.air(Math.max(0, at - 0.2), 3000, 900, 0.2, 0.06 * Math.min(w, 1));
  s.thump(at, 170, 60, 0.2, 0.45 * w);
  s.click(at, 1800, 4, 0.32 * Math.min(w, 1), 0.03);
  for (const [beat, semi, level] of c.strikes) s.ping(at + beat * gap, hz(semi), 0.8 * c.ring, 0.2 * level, c.bright);
  const last = at + c.strikes.at(-1)[0] * gap;
  for (let i = 0; i < 5; i++) {
    const f = hz(c.tones[Math.floor(s.rand() * c.tones.length)] + 36);
    s.ping(last + 0.05 + s.rand() * 0.22, Math.min(f, 5200), 0.14, 0.035);
  }
};
/** A screen's pane (the menu tab's, alone from time 0) or a strip's, travelling right; a left file is this with its sides swapped. */
const screen = (s, speed) => s.pane(0, 0.34, 1.35, true, [-0.6, 0.15], 0.55, speed);
const strip = (s, speed) => s.pane(0, 0.13, 0.3, true, [-0.5, 0.2], 1, speed);
/** The dialog: its pane arriving, the seat (the pane's thump, the band's two latch clicks and one low D), and its leaving. Times in `speed`. */
const dialogOpen = (s, speed) => {
  s.pane(0, 0.26, 1, true, null, 1, speed);
  s.click(0.225 * speed, 2600, 6, 0.2, 0.02); s.click(0.28 * speed, 1700, 6, 0.2, 0.02); s.ping(0.225 * speed, D4, 0.7, 0.05, 0.6);
};
const dialogClose = (s, speed) => {
  s.click(0, 1700, 6, 0.18, 0.02); s.click(0.045 * speed, 2600, 6, 0.16, 0.02);
  s.pane(0.03, 0.24, 0.8, false, null, 1, speed);
};
/** The seat alone, from time 0: the pane's thump, the two latch clicks and the low D, with the pane's air left out. */
const dialogSeat = (s) => {
  const t = 0.26 * 0.86;
  s.thump(0, 130, 52, 0.16, 0.3);
  s.click(0.225 - t, 2600, 6, 0.2, 0.02); s.click(0.28 - t, 1700, 6, 0.2, 0.02); s.ping(0.225 - t, D4, 0.7, 0.05, 0.6);
};

/** The files: name, the cue, and the room it sounds in. */
const cues = [];
const add = (name, cue, room) => cues.push({ name, cue, room });
for (const q of Object.keys(CHORD)) add(`press-${q}`, (s) => press(s, q));
add('undo', (s) => { s.ping(0, S[3], 0.14, 0.1); s.ping(0.07, S[0], 0.22, 0.1); s.air(0, 2400, 700, 0.16, 0.05); });
add('picker-open', (s) => { s.air(0, 800, 3200, 0.16, 0.05); s.ping(0.03, S[5], 0.25, 0.07); });
add('picker-close', (s) => s.air(0, 3200, 800, 0.14, 0.04));
add('confirm', (s) => { primary(s); s.ping(0.09, S[5], 0.55, 0.1); });
add('primary', primary);
add('secondary', (s) => { s.click(0, 2400, 5, 0.2, 0.02); s.ping(0, S[2], 0.16, 0.08); });
add('quiet', (s) => s.click(0, 1900, 5, 0.16, 0.02));
add('link', (s) => s.click(0, 2800, 7, 0.12, 0.016));
add('dead', (s) => s.click(0, 900, 3, 0.16, 0.03));
add('toggle-on', (s) => { s.click(0, 2600, 6, 0.16, 0.02); s.ping(0, S[0], 0.12, 0.1); s.ping(0.06, S[3], 0.22, 0.11); });
add('toggle-off', (s) => { s.click(0, 1900, 6, 0.14, 0.02); s.ping(0, S[3], 0.1, 0.08); s.ping(0.06, S[0], 0.18, 0.08); });
add('toast', (s) => { s.ping(0, S[5], 0.6, 0.09); s.ping(0.11, S[8], 0.8, 0.07); });
add('refusal', refusal);
for (let i = 0; i < 12; i++) add(`tab-${i}`, (s) => tab(s, i));
for (let i = 0; i < 2; i++) add(`subtab-${i}`, (s) => subtab(s, i));
for (let i = 0; i < 12; i++) add(`step-${i}`, (s) => { s.click(0, 3000, 8, 0.1, 0.015); s.ping(0, S[i], 0.1, 0.07); });
for (let i = 1; i <= 3; i++) add(`tick-${i}`, (s) => { s.click(0, 2400, 8, 0.1, 0.015); s.ping(0, S[i], 0.09, 0.05); });
for (const q of Object.keys(CHORD)) add(`land-${q}`, (s) => land(s, q));
/* A pane that crosses is written travelling right; its left file is its sides swapped. */
for (const [kind, make] of [['screen', screen], ['strip', strip]]) {
  for (const [feel, speed] of [['smooth', 1], ['snappy', SNAP]]) {
    add(`${kind}-${feel}-right`, (s) => make(s, speed));
    cues.push({ name: `${kind}-${feel}-left`, swapOf: `${kind}-${feel}-right` });
  }
}
for (const [feel, speed] of [['smooth', 1], ['snappy', SNAP]]) {
  add(`dialog-open-${feel}`, (s) => dialogOpen(s, speed));
  add(`dialog-close-${feel}`, (s) => dialogClose(s, speed));
}
add('dialog-open-still', dialogSeat);
add('dialog-close-still', (s) => { s.click(0, 1700, 6, 0.18, 0.02); s.click(0.045, 2600, 6, 0.16, 0.02); });
/* Back to the board, through the band's room. The menu's opening is the event band's own file (sounds/event/event-open.wav), not made here. */
add('menu-back', (s) => { s.air(0, 2400, 300, 0.45, 0.12, 1.2); s.thump(0.1, 90, 34, 0.6, 0.5); }, BAND_ROOM);

/* The pane's open and close, for a place a player opens to look or to pick, which has no dialog's seat. */
/** The pane's room: the band's two delays at a lower send, so a pane stands in the menu's space without the menu's size. */
const PANE_ROOM = { delays: BAND_ROOM.delays, feed: 0.55 };
/** The menu's sub, small: a sine falling from `f0` to `f1` over 60% of `dur`, swelling in over `attack`, so nothing strikes. */
const drop = (s, at, f0, f1, dur, peak, attack) => s.sine(at, (t) => f0 * (f1 / f0) ** (Math.min(t, dur * 0.6) / (dur * 0.6)), peak, dur, attack, dur + 0.05);
const paneOpen = (s, speed) => { s.air(0, 400, 2000, 0.34 * speed, 0.08, 1.2, 0.5); drop(s, 0, 110, 48, 0.45 * speed, 0.18, 0.06 * speed); };
const paneClose = (s, speed) => { s.air(0, 2000, 400, 0.3 * speed, 0.06, 1.2); drop(s, 0.04 * speed, 80, 44, 0.32 * speed, 0.1, 0.06 * speed); };
for (const [feel, speed] of [['smooth', 1], ['snappy', SNAP]]) {
  add(`pane-open-${feel}`, (s) => paneOpen(s, speed), PANE_ROOM);
  add(`pane-close-${feel}`, (s) => paneClose(s, speed), PANE_ROOM);
}
/* Still: the sub alone, from time 0. */
add('pane-open-still', (s) => drop(s, 0, 110, 48, 0.45, 0.18, 0.06), PANE_ROOM);
add('pane-close-still', (s) => drop(s, 0, 80, 44, 0.32, 0.1, 0.06), PANE_ROOM);

/* Arming a card (docs/plans/2026-12-19-hand-sounds-plan.md, Task 2; docs/research/2026-12-19-hand-sounds/candidates.mjs, A): a latch's click and the few notes
   that name the flavor's own chord, quick and cut short, so the play's landing is the rest of it. Salty's and pepperoni's roots are the landing's steel. */
add('arm-sweet', (s) => { s.click(0, 3000, 5, 0.2, 0.02); [0, 7, 11].forEach((n, i) => s.ping(i * 0.05, hz(n + 12), 0.3, 0.12 * [0.8, 0.8, 1.05][i], 1.2)); });
add('arm-salty', (s) => { s.click(0, 1800, 5, 0.24, 0.025); s.steel(0, hz(-12), 0.45, 0.11); s.steel(0.06, hz(6), 0.4, 0.1, 1.1); });
add('arm-pepperoni', (s) => { s.click(0, 2400, 5, 0.22, 0.02); s.steel(0, hz(0), 0.35, 0.07); s.ping(0.045, hz(17), 0.3, 0.1, 1.2); s.ping(0.1, hz(22), 0.32, 0.12, 1.2); });

/* The fill's ticks: the bench's Type voice (VOICES.type). The send of the room is low, so a tick sits in the pane's space without a tail of its own. */
const FILL_ROOM = { delays: ROOM.delays, feed: 0.1 };
/** The count's scale: D6 E6 F#6 A6 B6, and the same five an octave up. */
const COUNT_HZ = [1174.66, 1318.51, 1479.98, 1760, 1975.53];
/** How far under `screen-smooth-right`'s peak each family's peak sits, in dB. */
const FILL_UNDER_DB = { text: 17, set: 14, count: 25 };
const fillText = (s, i) => {
  const x = biquad(s.noise(0.039), 'bandpass', () => 3200 + (i / 3) * 2200, 5);
  for (let k = 0; k < x.length; k++) x[k] *= envelope(k / RATE, 0, 0.075, 0.009, 0.001);
  s.put(0, x);
};
const fillSet = (s) => {
  const x = biquad(s.noise(0.046), 'bandpass', () => 1500, 3);
  for (let k = 0; k < x.length; k++) x[k] *= envelope(k / RATE, 0, 0.11, 0.016, 0.001);
  s.put(0, x);
  s.sine(0, (t) => 190 * (120 / 190) ** (Math.min(t, 0.03) / 0.03), 0.05, 0.03, 0.002, 0.05);
};
const fillCount = (s, i) => s.sine(0, () => COUNT_HZ[i % 5] * (i >= 5 ? 2 : 1), 0.03, 0.035, 0.002, 0.055);
const fills = [];
for (let i = 0; i < 4; i++) fills.push({ name: `fill-text-${i}`, family: 'text', cue: (s) => fillText(s, i) });
for (let i = 0; i < 4; i++) fills.push({ name: `fill-set-${i}`, family: 'set', cue: fillSet });
for (let i = 0; i < 10; i++) fills.push({ name: `fill-count-${i}`, family: 'count', cue: (s) => fillCount(s, i) });

/* ---- the mix and the files ---- */
const peakOf = (sides) => { let top = 0; for (const s of sides) for (const v of s) top = Math.max(top, Math.abs(v)); return top; };
const pcm = (x, gain) => Int16Array.from(x, (v) => Math.max(-32767, Math.min(32767, Math.round(v * gain * 32767))));

const made = new Map();
for (const c of cues) {
  if (c.swapOf) continue;
  const scene = new Scene(c.name + '.wav');
  c.cue(scene);
  made.set(c.name, rendered(scene, c.room));
}
for (const c of cues) if (c.swapOf) made.set(c.name, [...made.get(c.swapOf)].reverse());

/* The ticks, each at its level against the pane's file (the pane's peak before the one constant is the reference, and the constant is common to both). */
const paneTop = peakOf(made.get('screen-smooth-right'));
for (const f of fills) {
  const scene = new Scene(f.name + '.wav');
  f.cue(scene);
  const sides = rendered(scene, FILL_ROOM);
  const gain = (paneTop * 10 ** (-FILL_UNDER_DB[f.family] / 20)) / peakOf(sides);
  made.set(f.name, sides.map((side) => side.map((v) => v * gain)));
}

/** The one constant: the loudest file of the set at TOP_DB. */
let loudest = 0;
for (const [name, sides] of made) loudest = Math.max(loudest, peakOf(sides));
const MIX = 10 ** (TOP_DB / 20) / loudest;

const out = path.resolve(process.argv[2] ?? path.dirname(fileURLToPath(import.meta.url)));
fs.mkdirSync(out, { recursive: true });
for (const [name, sides] of made) {
  /* A file with one voice for both sides is mono; a pane that crosses is the two. */
  const channels = /^(screen|strip)-/.test(name) ? sides : [sides[0]];
  fs.writeFileSync(path.join(out, `${name}.wav`), wavBytes(channels.map((s) => pcm(s, MIX)), RATE));
}
