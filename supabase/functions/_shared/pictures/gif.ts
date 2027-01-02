/**
 * The first image of a GIF on its screen, as RGBA: a frame's own file, or a still. The file is a stranger's, so the
 * screen it states is judged before anything is allocated from it, and the decoding stops once the image is full.
 */
import { fits, type Picture } from './png.ts';
import { u16 } from '../../../../engine/rules/moving-avatar.ts';

const tableBytes = (packed: number) => (packed & 0x80 ? 3 * 2 ** ((packed & 7) + 1) : 0);

/** Null where it cannot be decoded, and where the image does not lie within the screen, which browsers disagree about. */
export function decodeGif(b: Uint8Array): Picture | null {
  const width = u16(b, 6);
  const height = u16(b, 8);
  if (!fits(width, height)) return null;
  const shared = b.subarray(13, 13 + tableBytes(b[10]!));
  let at = 13 + shared.length;
  /* No color has this index. */
  let clear = 256;
  /* Extensions, and the padding some writers leave between blocks. */
  while (b[at] === 0x21 || b[at] === 0) {
    if (b[at] === 0) {
      at += 1;
      continue;
    }
    if (b[at + 1] === 0xf9 && b[at + 3]! & 1) clear = b[at + 6]!;
    for (at += 2; b[at]; at += b[at]! + 1);
    at += 1;
  }
  if (b[at] !== 0x2c) return null;
  const x = u16(b, at + 1);
  const y = u16(b, at + 3);
  const w = u16(b, at + 5);
  const h = u16(b, at + 7);
  if (!(x + w <= width && y + h <= height)) return null;
  const packed = b[at + 9]!;
  const local = b.subarray(at + 10, at + 10 + tableBytes(packed));
  const indexes = unpack(b, at + 10 + local.length, w * h);
  if (!indexes) return null;

  /* Each index's color as one word: clear where the table ends, and at the clear index. */
  const colors = new Uint32Array(256);
  const bytes = new Uint8Array(colors.buffer);
  const table = packed & 0x80 ? local : shared;
  for (let i = 0; i < table.length / 3; i++) bytes.set([table[i * 3]!, table[i * 3 + 1]!, table[i * 3 + 2]!, 255], i * 4);
  colors[clear] = 0;

  const screen = new Uint32Array(width * height);
  let i = 0;
  /* An interlaced image's rows come in four passes. */
  for (const [first, step] of packed & 0x40 ? [[0, 8], [4, 8], [2, 4], [1, 2]] as const : [[0, 1]] as const) {
    for (let row = first; row < h; row += step) {
      const start = (y + row) * width + x;
      for (let to = start; to < start + w && i < indexes.length; to++) screen[to] = colors[indexes[i++]!]!;
    }
  }
  return { width, height, rgba: new Uint8Array(screen.buffer) };
}

/**
 * The LZW data at `at`, as far as `area` indexes or the end of what there is; null for a code that cannot be. Each
 * code is kept as where its string was first written in the output, and its length, so it is copied from there.
 */
function unpack(b: Uint8Array, at: number, area: number): Uint8Array | null {
  const min = b[at++]!;
  if (!(min >= 1 && min <= 8)) return null;
  const clear = 1 << min;
  const out = new Uint8Array(area);
  const starts = new Int32Array(4096);
  const lengths = new Int32Array(4096);
  let next = clear + 2;
  let size = min + 1;
  let from = 0;
  let length = 0;
  let n = 0;
  let held = 0;
  let bits = 0;
  /* Bytes left in the sub-block being read. */
  let left = 0;
  while (n < area) {
    while (bits < size) {
      if (!left) left = b[at++]!;
      if (!(left && at < b.length)) return out.subarray(0, n);
      held |= b[at++]! << bits;
      bits += 8;
      left--;
    }
    const code = held & ((1 << size) - 1);
    held >>>= size;
    bits -= size;
    if (code === clear) {
      next = clear + 2;
      size = min + 1;
      length = 0;
      continue;
    }
    if (code === clear + 1) break;
    /* The last string and this one's first byte, which lie together. A full table takes no more. */
    if (length && next < 4096) {
      starts[next] = from;
      lengths[next] = length + 1;
      next++;
    }
    if (next === 1 << size && size < 12) size++;
    from = n;
    if (code < clear) out[n++] = code;
    else if (code < next) {
      for (let i = starts[code]!, end = i + lengths[code]!; i < end; i++) out[n++] = out[i]!;
    } else return null;
    length = n - from;
  }
  return out.subarray(0, n);
}
