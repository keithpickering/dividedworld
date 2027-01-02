/**
 * The one-frame PNGs a picture comes apart into, read to RGBA, and the canvas written back out. The file is a
 * stranger's, so the size it states is judged before anything is allocated from it.
 */
import { Readable } from 'node:stream';
import { createDeflate } from 'node:zlib';
import { PIXELS, join, pngChunk } from '../../../../engine/ui/profile-edit/moving/split.ts';
import { fourcc } from '../../../../engine/rules/moving-avatar.ts';

export interface Picture { readonly width: number; readonly height: number; readonly rgba: Uint8Array }

/** A size worth allocating. One that could not be read is NaN, which is none. */
export const fits = (width: number, height: number, most = PIXELS) => width * height > 0 && width * height <= most;

export const be32 = (b: Uint8Array, at: number) => ((b[at]! << 24) | (b[at + 1]! << 16) | (b[at + 2]! << 8) | b[at + 3]!) >>> 0;
/** By arithmetic, so a color that is not there is NaN, which none matches. */
const be16 = (b: Uint8Array, at: number) => b[at]! * 256 + b[at + 1]!;

/** Bytes a pixel for each color type read here: gray, RGB, palette, gray with alpha, RGBA. */
const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

/** `most` is the pixels it may have, more than PIXELS only for a caller that has bounded its work. */
export async function decodePng(b: Uint8Array, most = PIXELS): Promise<Picture | null> {
  /* The header comes first, where whoever asks a PNG's size looks for it. */
  if (b.length < 29 || fourcc(b, 12) !== 'IHDR') return null;
  const [width, height, type] = [be32(b, 16), be32(b, 20), b[25]!];
  const n = CHANNELS[type];
  /* Bits a sample, then, after the color type, the compression, filter and interlace methods. */
  if (!fits(width, height, most) || b[24] !== 8 || !n || b[26] !== 0 || b[27] !== 0 || b[28] !== 0) return null;
  let palette: Uint8Array | undefined;
  let trns: Uint8Array | undefined;
  /* A file can be nothing but hundreds of thousands of empty chunks, so none is kept: the data is run together here. */
  const packed = new Uint8Array(b.length);
  let size = 0;
  for (let at = 8; at + 8 <= b.length; at += 12 + be32(b, at)) {
    const kind = fourcc(b, at + 4);
    const data = b.subarray(at + 8, at + 8 + be32(b, at));
    if (kind === 'PLTE') palette ??= data;
    else if (kind === 'tRNS') trns ??= data;
    else if (kind === 'IDAT') {
      packed.set(data, size);
      size += data.length;
    }
  }
  if (type === 3 && !palette) return null;
  const line = width * n;
  const raw = await inflate(packed.subarray(0, size), (line + 1) * height).catch(() => null);
  if (!raw || !unfilter(raw, line, height, n)) return null;
  return { width, height, rgba: toRgba(raw, width, height, type, palette, trns ?? new Uint8Array(0)) };
}

/**
 * The first `need` bytes that `packed` inflates to, or null where it holds fewer. A small file can inflate to
 * gigabytes, and Deno inflates the whole of each chunk it is given before it hands any of it on. So it is given the
 * data in small slices, each pulled only when the last is used up, and no more once the picture is full. A slice
 * inflates to about a thousand times its size at most, so a small picture is given smaller slices.
 */
async function inflate(packed: Uint8Array, need: number): Promise<Uint8Array | null> {
  const slice = Math.min(4096, 64 + (need >> 10));
  let at = 0;
  const source = new ReadableStream<Uint8Array<ArrayBuffer>>({
    pull(controller) {
      controller.enqueue(new Uint8Array(packed.subarray(at, (at += slice))));
      if (at >= packed.length) controller.close();
    },
  }, { highWaterMark: 0 });
  const reader = source.pipeThrough(new DecompressionStream('deflate')).getReader();
  const out = new Uint8Array(need);
  for (let got = 0; got < need;) {
    const { done, value } = await reader.read();
    if (done) return null;
    const part = value.subarray(0, need - got);
    out.set(part, got);
    got += part.length;
  }
  reader.cancel().catch(() => {});
  return out;
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

/** Undoes each row's filter where it lies; false for a filter there is none of. */
function unfilter(raw: Uint8Array, line: number, height: number, n: number): boolean {
  for (let y = 0; y < height; y++) {
    const start = y * (line + 1);
    const filter = raw[start]!;
    if (filter > 4) return false;
    if (filter === 0) continue;
    for (let at = start + 1; at <= start + line; at++) {
      const left = at - start > n;
      const a = left ? raw[at - n]! : 0;
      const b = y > 0 ? raw[at - line - 1]! : 0;
      const c = left && y > 0 ? raw[at - line - 1 - n]! : 0;
      raw[at] = raw[at]! + (filter === 1 ? a : filter === 2 ? b : filter === 3 ? (a + b) >> 1 : paeth(a, b, c));
    }
  }
  return true;
}

function toRgba(raw: Uint8Array, width: number, height: number, type: number, palette: Uint8Array | undefined, trns: Uint8Array): Uint8Array {
  const rgba = new Uint8Array(width * height * 4);
  const gray = type === 0 || type === 4;
  /* The one gray or RGB color that is clear, where there is one: 16 bits a sample, whatever the depth. */
  const key = [be16(trns, 0), be16(trns, 2), be16(trns, 4)];
  let p = 0;
  for (let y = 0; y < height; y++) {
    let o = y * (width * CHANNELS[type]! + 1) + 1;
    for (let x = 0; x < width; x++, o += CHANNELS[type]!, p += 4) {
      if (type === 3) {
        /* An index beyond the palette is left clear. */
        const i = raw[o]! * 3;
        if (i >= palette!.length) continue;
        rgba[p] = palette![i]!;
        rgba[p + 1] = palette![i + 1]!;
        rgba[p + 2] = palette![i + 2]!;
        rgba[p + 3] = trns[raw[o]!] ?? 255;
        continue;
      }
      const r = raw[o]!;
      const g = gray ? r : raw[o + 1]!;
      const b = gray ? r : raw[o + 2]!;
      rgba[p] = r;
      rgba[p + 1] = g;
      rgba[p + 2] = b;
      if (type === 4) rgba[p + 3] = raw[o + 1]!;
      else if (type === 6) rgba[p + 3] = raw[o + 3]!;
      else rgba[p + 3] = r === key[0] && (gray || (g === key[1] && b === key[2])) ? 0 : 255;
    }
  }
  return rgba;
}

/** The bytes of a PNG beside its packed data: the signature, the header, and the ends of its data chunk and the last. */
const AROUND = 57;
const SIGNATURE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const word = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];

/**
 * An opaque canvas as an RGB PNG, each of its pixels a block `by` on a side. A block's first row is written out and
 * the rest say "as above", so enlarging costs little. The rows are made as the compressor asks for them. It throws once
 * the file would be more than `most` bytes, since packing on would be for nothing.
 */
export async function encodePng(rgba: Uint8Array, width: number, height: number, by: number, most = Infinity): Promise<Uint8Array> {
  const line = 1 + width * by * 3;
  function* rows() {
    const many = Math.ceil(65_536 / (line * by));
    for (let y = 0; y < height;) {
      const out = new Uint8Array(Math.min(height - y, many) * line * by);
      for (let at = 0; at < out.length; at += line * by, y++) {
        let o = at + 1;
        for (let p = y * width * 4; p < (y + 1) * width * 4; p += 4) {
          for (let i = 0; i < by; i++) {
            out[o++] = rgba[p]!;
            out[o++] = rgba[p + 1]!;
            out[o++] = rgba[p + 2]!;
          }
        }
        /* Filter 2, "Up", over zeros. */
        for (let row = 1; row < by; row++) out[at + row * line] = 2;
      }
      yield out;
    }
  }
  const packed: Uint8Array[] = [];
  let size = AROUND;
  /* CompressionStream has no level, and at its own a noisy picture takes up to five times as long for a tenth fewer bytes. */
  for await (const part of Readable.from(rows(), { objectMode: false }).pipe(createDeflate({ level: 4 })) as AsyncIterable<Uint8Array>) {
    packed.push(part);
    size += part.length;
    if (size > most) throw new RangeError('the picture packs to too much');
  }
  return join([
    SIGNATURE, pngChunk('IHDR', new Uint8Array([...word(width * by), ...word(height * by), 8, 2, 0, 0, 0])),
    pngChunk('IDAT', join(packed)), pngChunk('IEND', new Uint8Array(0)),
  ]);
}
