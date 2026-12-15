/**
 * Chromium's DynamicsCompressor, ported to plain JavaScript so the glass sounds' render can run its signal through what the sound bench
 * ran it through (docs/research/2026-12-14-glass-sounds/bench.html sends its bus through `createDynamicsCompressor()` at Web Audio's defaults;
 * the owner's decision of 2026-12-15 on issue #1726 is that the files match the bench, so the compressor is rendered into them).
 *
 * This is a port of blink's `dynamics_compressor.cc` (third_party/blink/renderer/platform/audio/ in the Chromium source,
 * https://chromium.googlesource.com/chromium/src, mirrored at https://github.com/chromium/chromium), which is
 *
 *   Copyright (C) 2011 Google Inc. All rights reserved.
 *
 *   Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following
 *   conditions are met:
 *
 *   1.  Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.
 *   2.  Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer
 *       in the documentation and/or other materials provided with the distribution.
 *   3.  Neither the name of Apple Computer, Inc. ("Apple") nor the names of its contributors may be used to endorse or promote products
 *       derived from this software without specific prior written permission.
 *
 *   THIS SOFTWARE IS PROVIDED BY APPLE AND ITS CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED
 *   TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL APPLE OR ITS
 *   CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT
 *   LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND
 *   ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY
 *   OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
 *
 * What is ported: the soft-knee static curve (an exponential knee found by bisection for the slope 1/ratio, then a constant ratio), the
 * detector (a peak taken over both channels, so the channels are linked, that releases over 2.5 ms), the gain envelope (an exponential
 * attack off the deepest reduction so far, an adaptive release by a fourth-order polynomial of the reduction, a sine warp), the 6 ms
 * look-ahead (the gain is found from the signal as it arrives and applied to it 6 ms later), and the automatic makeup gain
 * (1 / curve(1)) ** 0.6. What is not: the metering that feeds the node's `reduction` reading, which touches no sample, and the 32-bit
 * float arithmetic, which this does in doubles; the port is checked against Chromium itself (docs/research/2026-12-14-glass-sounds/README.md).
 * The rest is plain arithmetic on arrays and imports nothing, like ui/sound-synth.mjs. Its license, Chromium's BSD terms, is in LICENSE beside it.
 */

/** Web Audio's defaults, which are what the bench ran: dB, dB, unitless, seconds, seconds. */
export const DEFAULTS = { threshold: -24, knee: 30, ratio: 12, attack: 0.003, release: 0.25 };

const PRE_DELAY = 0.006;
const SAT_RELEASE = 0.0025;
const DIVISION = 32;

/** The release polynomial's coefficients, from its four zones (Chromium's kABase to kEBase). */
const Z = [0.09, 0.16, 0.42, 0.98];
const BASE = [
  [0.9999999999999998, 1.8432219684323923e-16, -1.9373394351676423e-16, 8.824516011816245e-18],
  [-1.5788320352845888, 2.3305837032074286, -0.9141194204840429, 0.1623677525612032],
  [0.5334142869106424, -1.272736789213631, 0.9258856042207512, -0.18656310191776226],
  [0.08783463138207234, -0.1694162967925622, 0.08588057951595272, -0.00429891410546283],
  [-0.042416883008123074, 0.1115693827987602, -0.09764676325265872, 0.028494263462021576],
].map((row) => row.reduce((sum, c, i) => sum + c * Z[i], 0));

const toLinear = (db) => 10 ** (0.05 * db);
const toDb = (x) => 20 * Math.log10(x);

/** The static curve for a threshold, knee and ratio: `knee(x, k)`, `saturate(x, k)` and the exponent `k` that gives the knee its end slope. */
function curve(threshold, knee, ratio) {
  const slope = 1 / ratio;
  const lin = toLinear(threshold);
  const kneeCurve = (x, k) => (x < lin ? x : lin + (1 - Math.exp(-k * (x - lin))) / k);
  /* k at which the knee curve's slope, in dB against dB, at the knee's far end is the wanted slope: a bisection, 15 steps, on the geometric mean. */
  const x = toLinear(threshold + knee), x2 = x * 1.001;
  let min = 0.1, max = 10000, k = 5;
  for (let i = 0; i < 15; i++) {
    const s = x < lin ? 1 : (toDb(kneeCurve(x2, k)) - toDb(kneeCurve(x, k))) / (toDb(x2) - toDb(x));
    if (s < slope) max = k; else min = k;
    k = Math.sqrt(min * max);
  }
  const dbKnee = threshold + knee, kneeAt = toLinear(dbKnee), dbY = toDb(kneeCurve(kneeAt, k));
  const saturate = (v) => (v < kneeAt ? kneeCurve(v, k) : toLinear(dbY + slope * (toDb(v) - dbKnee)));
  return { saturate, makeup: (1 / saturate(1)) ** 0.6 };
}

/**
 * The signal through Chromium's compressor. `channels` is one or two Float64Arrays of one length at `rate` Hz (two are linked: one
 * detector over both, one gain for both), and the result is the same shape. The 6 ms look-ahead's delay is taken out, so a sound
 * keeps its place in time: what came out of Chromium 6 ms later comes out here at the time it went in.
 *
 * It starts settled, as the bench's compressor was when a cue reached it: fed silence its detector rests at 1 and its gain at 1, so the
 * first cue of a file is not ducked. A node new from the factory starts at 0 and ducks its first few milliseconds by up to 10 dB, which the
 * bench never played; `options.fresh` starts it that way, for the check against Chromium.
 * @param {Float64Array[]} channels
 * @param {number} rate
 * @param {Partial<typeof DEFAULTS> & { fresh?: boolean }} [options]
 */
export function compress(channels, rate, options = {}) {
  const { threshold, knee, ratio, attack, release, fresh } = { ...DEFAULTS, ...options };
  const { saturate, makeup } = curve(threshold, knee, ratio);
  const delay = Math.floor(PRE_DELAY * rate);
  const frames = channels[0].length;
  const total = frames + delay;
  const attackFrames = Math.max(0.001, attack) * rate;
  const releaseFrames = rate * release;
  const satReleaseFrames = SAT_RELEASE * rate;
  const [a, b, c, d, e] = BASE.map((v) => v * releaseFrames);
  const out = channels.map(() => new Float64Array(frames));
  let detector = fresh ? 0 : 1, gain = 1, maxAttackDiff = -1;

  for (let at = 0; at < total; at += DIVISION) {
    const desired = detector;
    const scaled = Math.asin(desired) / (Math.PI / 2);
    const releasing = scaled > gain;
    let diff = scaled === 0 ? (releasing ? -1 : 1) : toDb(gain / scaled);
    let step;
    if (releasing) {
      maxAttackDiff = -1;
      if (!Number.isFinite(diff)) diff = -1;
      const x = 0.25 * (Math.min(0, Math.max(-12, diff)) + 12);
      const span = a + b * x + c * x * x + d * x ** 3 + e * x ** 4;
      step = toLinear(5 / span);
    } else {
      if (!Number.isFinite(diff)) diff = 1;
      if (maxAttackDiff === -1 || maxAttackDiff < diff) maxAttackDiff = diff;
      step = 1 - (0.25 / Math.max(0.5, maxAttackDiff)) ** (1 / attackFrames);
    }
    for (let i = at; i < Math.min(at + DIVISION, total); i++) {
      let peak = 0;
      for (const ch of channels) peak = Math.max(peak, Math.abs(i < frames ? ch[i] : 0));
      const attenuation = peak <= 0.0001 ? 1 : saturate(peak) / peak;
      const satRate = toLinear(Math.max(2, -toDb(attenuation)) / satReleaseFrames) - 1;
      detector += (attenuation - detector) * (attenuation > detector ? satRate : 1);
      detector = Math.min(1, Number.isFinite(detector) ? detector : 1);
      if (step < 1) gain += (scaled - gain) * step;
      else gain = Math.min(1, gain * step);
      const applied = makeup * Math.sin((Math.PI / 2) * gain);
      /* the gain is found from the signal as it arrives and applied to it `delay` frames later; that frame is output frame i - delay */
      if (i >= delay) channels.forEach((ch, j) => { out[j][i - delay] = ch[i - delay] * applied; });
    }
  }
  return out;
}
