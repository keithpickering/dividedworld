/**
 * The parts every generated sound folder shares (sounds/chip/make.mjs, sounds/glass/make.mjs): a small seeded generator and the WAV
 * writer. Nothing here imports anything, so a folder's script stays one file and a module, and the same script writes the same bytes
 * on every machine. Each script keeps its own voices and its own levels; only what could not differ between them is here.
 */

/** mulberry32: a small, fixed generator, so the noise is the same on every machine. Returns a function giving a number in [0, 1). */
export const mulberry32 = (seed) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** A 16-bit PCM WAV file of one or two channels (an array of Int16Arrays of one length) at `rate` Hz. */
export function wavBytes(channels, rate) {
  const n = channels.length;
  const frames = channels[0].length;
  const data = Buffer.alloc(frames * n * 2);
  for (let i = 0; i < frames; i++) for (let c = 0; c < n; c++) data.writeInt16LE(channels[c][i], (i * n + c) * 2);
  const head = Buffer.alloc(44);
  head.write('RIFF', 0); head.writeUInt32LE(36 + data.length, 4); head.write('WAVE', 8);
  head.write('fmt ', 12); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(n, 22);
  head.writeUInt32LE(rate, 24); head.writeUInt32LE(rate * n * 2, 28); head.writeUInt16LE(n * 2, 32); head.writeUInt16LE(16, 34);
  head.write('data', 36); head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}
