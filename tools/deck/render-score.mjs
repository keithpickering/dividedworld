/** Stub (acceptance pack): renderScore writes a WAV of the wrong format and no sound. */
import { writeFileSync } from 'node:fs';

export async function renderScore(score, { length, out }) {
  const frames = Math.round(length * 44100);
  const data = Buffer.alloc(frames * 2);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8); h.write('fmt ', 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(44100, 24);
  h.writeUInt32LE(88200, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(data.length, 40);
  writeFileSync(out, Buffer.concat([h, data]));
}
