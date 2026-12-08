/**
 * Tune It Out's sounds, made in the page (docs/plans/2026-11-27-season-two-cards-design.md, section 4.3; the plan's Task 10): the static's hiss and, until the owner's clips arrive,
 * the three placeholder channels' sounds (a steady tone, a beep and a chord). Each is a WAV the mixer decodes as it would a file (`SoundSlot.bytes`), so nothing ships and nothing
 * is fetched. A loop is a whole number of cycles in whole seconds, so its end meets its start and the seam is never heard. Pure: no DOM, and the noise is seeded, so the same hiss
 * is made each time.
 */

/** The rate every sound here is made at. */
export const RATE = 22050;

/** A WAV file, mono, 16-bit, of these samples (each held to -1 to 1). */
export function wav(samples: Float32Array, rate: number): ArrayBuffer {
  const bytes = samples.length * 2;
  const out = new ArrayBuffer(44 + bytes);
  const v = new DataView(out);
  const word = (at: number, s: string): void => { for (let i = 0; i < s.length; i++) v.setUint8(at + i, s.charCodeAt(i)); };
  word(0, 'RIFF'); v.setUint32(4, 36 + bytes, true); word(8, 'WAVE');
  word(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  word(36, 'data'); v.setUint32(40, bytes, true);
  for (let i = 0; i < samples.length; i++) v.setInt16(44 + i * 2, Math.round(Math.min(1, Math.max(-1, samples[i]!)) * 32767), true);
  return out;
}

/** A small seeded generator (mulberry32), so a made sound is the same each time. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Two seconds of static: white noise with its lows taken off, so it hisses and does not rumble, brought to a steady level. */
export function hissBytes(): ArrayBuffer {
  const random = seeded(0x7157a71c);
  const n = RATE * 2;
  const s = new Float32Array(n);
  let was = 0;
  for (let i = 0; i < n; i++) {
    const white = random() * 2 - 1;
    s[i] = white - 0.9 * was;
    was = white;
  }
  const rms = Math.sqrt(s.reduce((a, v) => a + v * v, 0) / n);
  for (let i = 0; i < n; i++) s[i] = (s[i]! / rms) * 0.3;
  return wav(s, RATE);
}

/** A second of sines at whole numbers of hertz, so each completes whole cycles and the loop's seam is silent. */
function chord(hz: readonly number[], level: number): Float32Array {
  const s = new Float32Array(RATE);
  for (let i = 0; i < RATE; i++) {
    let sum = 0;
    for (const f of hz) sum += Math.sin((2 * Math.PI * f * i) / RATE);
    s[i] = (sum / hz.length) * level;
  }
  return s;
}

/** The color bars' steady tone. */
export const barsBytes = (): ArrayBuffer => wav(chord([1000], 0.5), RATE);

/** The test card's beep: a tone for a fifth of a second, eased in and out over 8 ms, and the rest of the second silent. */
export function cardBytes(): ArrayBuffer {
  const s = new Float32Array(RATE);
  const beep = Math.floor(RATE * 0.2);
  const ease = Math.floor(RATE * 0.008);
  for (let i = 0; i < beep; i++) s[i] = Math.sin((2 * Math.PI * 660 * i) / RATE) * 0.5 * Math.min(1, i / ease, (beep - 1 - i) / ease);
  return wav(s, RATE);
}

/** The weather map's lounge chord. */
export const weatherBytes = (): ArrayBuffer => wav(chord([220, 275, 330], 0.6), RATE);
