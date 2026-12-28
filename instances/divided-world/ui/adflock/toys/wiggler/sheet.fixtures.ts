/**
 * The Wiggler's sheet as the tests read it (sprites.test.tsx, contact.test.tsx): an 8-bit RGBA PNG decoded with node's zlib, and a pixel of it.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { inflateSync } from 'node:zlib';
import { SHEET_URL } from './sprites.ts';

export interface Png { readonly width: number; readonly height: number; readonly colorType: number; readonly bitDepth: number; readonly rgba: Uint8Array }

export const SIGNATURE = '89504e470d0a1a0a';

/** Decodes an 8-bit RGBA PNG; for any other file it says what it found and has no pixels. */
export function decode(file: Buffer): Png {
  const found = file.subarray(0, 8).toString('hex');
  if (found !== SIGNATURE) return { width: 0, height: 0, colorType: -1, bitDepth: 0, rgba: new Uint8Array(0) };
  const width = file.readUInt32BE(16), height = file.readUInt32BE(20), bitDepth = file[24]!, colorType = file[25]!;
  const idat: Buffer[] = [];
  for (let at = 8; at < file.length;) {
    const len = file.readUInt32BE(at), type = file.toString('latin1', at + 4, at + 8);
    if (type === 'IDAT') idat.push(file.subarray(at + 8, at + 8 + len));
    at += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * 4;
  const rgba = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    for (let i = 0; i < stride; i++) {
      const x = raw[y * (stride + 1) + 1 + i]!;
      const a = i >= 4 ? rgba[y * stride + i - 4]! : 0, b = y > 0 ? rgba[(y - 1) * stride + i]! : 0, c = i >= 4 && y > 0 ? rgba[(y - 1) * stride + i - 4]! : 0;
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      const paeth = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      rgba[y * stride + i] = (x + [0, a, b, (a + b) >> 1, paeth][filter]!) & 255;
    }
  }
  return { width, height, colorType, bitDepth, rgba };
}

/** The file the toy imports: its URL is the path from the repository root. */
export const sheet = (): Buffer => readFileSync(resolve(process.cwd(), SHEET_URL.replace(/[?#].*$/, '').replace(/^\//, '')));
export const px = (png: Png, x: number, y: number): [number, number, number, number] => { const i = (y * png.width + x) * 4; return [png.rgba[i]!, png.rgba[i + 1]!, png.rgba[i + 2]!, png.rgba[i + 3]!]; };
