/** A rendered score, read back (tools/deck/render-score.mjs writes 16-bit PCM RIFF): kept apart from the shooter so a segment can import it (the shooter imports the segment). */
import { readFileSync } from 'node:fs';

/** What a rendered WAV (16-bit PCM, stereo, written by `renderScore`) says: its peak (0 to 1), and `rms(from, to)` over a span in seconds, the two channels summed. */
export function readWav(file) {
  const wav = readFileSync(file);
  const rate = wav.readUInt32LE(24), channels = wav.readUInt16LE(22);
  const n = Math.floor((wav.length - 44) / (2 * channels));
  const mono = new Float32Array(n);
  let peak = 0;
  for (let i = 0; i < n; i++) {
    let sum = 0;
    for (let c = 0; c < channels; c++) { const v = wav.readInt16LE(44 + (i * channels + c) * 2) / 32768; sum += v; peak = Math.max(peak, Math.abs(v)); }
    mono[i] = sum / channels;
  }
  const rms = (from, to) => {
    const a = Math.max(0, Math.floor(from * rate)), b = Math.min(n, Math.floor(to * rate));
    let sum = 0;
    for (let i = a; i < b; i++) sum += mono[i] * mono[i];
    return b > a ? Math.sqrt(sum / (b - a)) : 0;
  };
  return { rate, mono, peak, rms };
}
