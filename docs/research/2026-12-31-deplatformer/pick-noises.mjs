/*
 * Record, written 2027-01-02. Writes the takes the bench plays (bench.js's FIRST, else the first) out of sounds.js, which holds them trimmed and brought to one loudness by make-sounds.py:
 * the fifteen one-shots byte for byte, and the hose and the gears as loops with no seam (the bench's `seamless`, on the decoded samples). Needs ffmpeg with libmp3lame.
 *
 *   node pick-noises.mjs <output folder>
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import takes from './sounds.js';

const FIRST = { slip: 2, flop: 1, get: 3, send: 2, away: 3, chair: 1, squash: 3 };
const LOOPS = ['hose', 'gears'];
const SR = 44100;
const out = process.argv[2];
if (!out) { console.error('usage: node pick-noises.mjs <output folder>'); process.exit(1); }

const ffmpeg = (args, input) => {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args], { input, maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error(`ffmpeg: ${r.stderr}`);
  return r.stdout;
};
const decode = (file) => {
  const b = ffmpeg(['-i', file, '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-']);
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
};
/** The bench's: trims near silence, then folds the last quarter second into the first. */
function seamless(d) {
  let a = 0, z = d.length;
  while (a < z && Math.abs(d[a]) < 0.002) a++;
  while (z > a && Math.abs(d[z - 1]) < 0.002) z--;
  const n = Math.round(SR * 0.25), len = z - a - n;
  return Float32Array.from({ length: len }, (_, i) => (i < n ? d[a + i] * Math.sin(((i / n) * Math.PI) / 2) + d[a + len + i] * Math.cos(((i / n) * Math.PI) / 2) : d[a + i]));
}

fs.mkdirSync(out, { recursive: true });
for (const [kind, list] of Object.entries(takes)) {
  const bytes = Buffer.from(list[FIRST[kind] ?? 0], 'base64');
  const file = path.join(out, `deplatformer-${kind}${LOOPS.includes(kind) ? '-loop' : ''}.mp3`);
  fs.writeFileSync(file, bytes);
  if (!LOOPS.includes(kind)) continue;
  const take = `${file}.take.mp3`;
  fs.renameSync(file, take);
  const loop = seamless(decode(take));
  fs.rmSync(take);
  /* To a file and not a pipe: the encoder goes back to write the header that gives a decoder the exact length. */
  ffmpeg(['-f', 'f32le', '-ar', String(SR), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '96k', file], Buffer.from(loop.buffer));
  const back = decode(file);
  const steps = Float32Array.from({ length: back.length - 1 }, (_, i) => Math.abs(back[i + 1] - back[i])).sort();
  const wrap = Math.abs(back[0] - back.at(-1)), p99 = steps[Math.floor(steps.length * 0.99)];
  console.log(`${kind}: encoded ${loop.length} samples, decoded ${back.length}; wrap step ${wrap.toFixed(5)}, 99th percentile step ${p99.toFixed(5)}`);
  if (back.length !== loop.length || wrap > p99) throw new Error(`${kind}: the loop has a seam`);
}
