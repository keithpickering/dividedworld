/**
 * A moving avatar, as both the browser and the avatar function read it (docs/plans/2027-01-01-moving-avatars-design.md,
 * sections 4 and 6): the names that pair a still with the file that moves, and one reading of that file, which accepts it
 * only when every byte is accounted for. A still is `<id>.moves.webp` and its moving file `<id>.moving.webp`, so an
 * address alone says both.
 *
 * The file is an animated WebP of a header, an animation chunk and frames, and nothing else, so EXIF, XMP, a color
 * profile and any unknown chunk have no place to be, at the top or inside a frame. What is inside a picture's own
 * compressed data is not decoded; the byte limits bound it. The file is a stranger's: every length is checked against
 * the end of what holds it before it is followed, nothing is allocated from a number the file states, and no bytes make
 * this throw.
 */
export const MOVING = {
  /** From 2 to this many frames. */
  frames: 120,
  /** The most the frames run in all, and the least one lasts. */
  ms: 60_000,
  shortest: 20,
  square: { side: 192, bytes: 200_000 },
  /** From 256 to 320 wide, and from 1 to 2 times as tall as it is wide. */
  portrait: { width: [256, 320], ratio: [1, 2], bytes: 400_000 },
} as const;

const STILL = '.moves.webp';

export function movesName(name: string): string {
  return name.replace(/\.webp$/, STILL);
}

/** The moving file beside a still that says it has one, whether a bare name or a whole URL; else null. */
export function movingOf(address: string | null): string | null {
  return address?.endsWith(STILL) ? `${address.slice(0, -STILL.length)}.moving.webp` : null;
}

type Read =
  | { readonly ok: true; readonly value: { readonly width: number; readonly height: number; readonly frames: number; readonly ms: number } }
  | { readonly ok: false; readonly why: string };
const refuse = (why: string) => ({ ok: false, why }) as const;

export const fourcc = (b: Uint8Array, at: number) => String.fromCharCode(b[at]!, b[at + 1]!, b[at + 2]!, b[at + 3]!);
export const u16 = (b: Uint8Array, at: number) => b[at]! + b[at + 1]! * 2 ** 8;
export const u24 = (b: Uint8Array, at: number) => u16(b, at) + b[at + 2]! * 2 ** 16;
/** By multiplying, so a length with its high bit set stays large and never turns negative. */
export const u32 = (b: Uint8Array, at: number) => u24(b, at) + b[at + 3]! * 2 ** 24;

interface Chunk { readonly kind: string; readonly size: number; readonly data: number; readonly next: number }

/** The chunk at `at`, which ends by `end`: the file's end, or for a frame's own parts the frame's. */
function chunkAt(b: Uint8Array, at: number, end: number): Chunk | string {
  if (at + 8 > end) return 'has bytes outside its frames';
  const size = u32(b, at + 4);
  const data = at + 8;
  const next = data + size + (size % 2);
  if (next > end) return 'is cut short';
  if (size % 2 && b[data + size] !== 0) return 'has a pad byte that is not zero';
  return { kind: fourcc(b, at), size, data, next };
}

/** Why a chunk with no place where it stands is refused. */
function stray(kind: string): string {
  if (kind === 'EXIF' || kind === 'XMP ') return `carries metadata (${kind.trim()}), which an avatar is sent without`;
  if (kind === 'VP8 ' || kind === 'VP8L') return 'holds a still picture beside its frames';
  return `carries a part an avatar does not need (${kind.trim()})`;
}

/** The size a picture chunk's own header gives, as _shared/webp.ts reads a still's; null for one that is not a picture. */
export function pictureSize(b: Uint8Array, { kind, size, data }: Omit<Chunk, 'next'>): { width: number; height: number } | null {
  if (kind === 'VP8 ') {
    // A key frame (the tag's low bit clear), then its start code.
    if (size < 10 || (b[data]! & 1) !== 0 || b[data + 3] !== 0x9d || b[data + 4] !== 0x01 || b[data + 5] !== 0x2a) return null;
    return { width: u16(b, data + 6) & 0x3fff, height: u16(b, data + 8) & 0x3fff };
  }
  if (size < 5 || b[data] !== 0x2f) return null;
  const bits = u32(b, data + 1);
  // Version 0, the only one there is.
  if (Math.floor(bits / 2 ** 29) !== 0) return null;
  return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
}

/** Why a frame's own parts, from `at` to `end`, are not one picture of its size with at most its alpha before it. */
function frameParts(b: Uint8Array, at: number, end: number, width: number, height: number, alphaSaid: boolean): string | null {
  let alpha = false;
  let picture = false;
  while (at < end) {
    const part = chunkAt(b, at, end);
    if (typeof part === 'string') return part;
    if (part.kind === 'ALPH') {
      if (!alphaSaid || alpha || picture || part.size === 0) return 'has a frame with an alpha part out of place';
      alpha = true;
    } else if (part.kind === 'VP8 ' || part.kind === 'VP8L') {
      if (picture) return 'has a frame holding two pictures';
      // A lossless picture holds its own alpha.
      if (part.kind === 'VP8L' && alpha) return 'has a frame with an alpha part out of place';
      const read = pictureSize(b, part);
      if (!read) return 'has a frame whose picture cannot be read';
      if (read.width !== width || read.height !== height) return 'has a frame holding a picture of another size';
      picture = true;
    } else {
      return stray(part.kind);
    }
    at = part.next;
  }
  return picture ? null : 'has a frame with no picture';
}

/** A moving WebP's canvas size, how many frames it has and how long they run, or why it is refused. */
export function readMoving(bytes: Uint8Array): Read {
  const end = bytes.length;
  if (end < 12 || fourcc(bytes, 0) !== 'RIFF' || fourcc(bytes, 8) !== 'WEBP') return refuse('is not a moving WebP');
  if (u32(bytes, 4) + 8 !== end) return refuse('has a length that is not its own');

  const header = chunkAt(bytes, 12, end);
  if (typeof header === 'string') return refuse(header);
  if (header.kind === 'EXIF' || header.kind === 'XMP ') return refuse(stray(header.kind));
  if (header.kind !== 'VP8X' || header.size !== 10) return refuse('does not begin with its header');
  const flags = bytes[header.data]!;
  // Animation, and perhaps alpha; no other bit, and the reserved bytes empty.
  if ((flags !== 0x02 && flags !== 0x12) || u24(bytes, header.data + 1) !== 0) return refuse('has a header that does not say just that it moves');
  const width = u24(bytes, header.data + 4) + 1;
  const height = u24(bytes, header.data + 7) + 1;

  const anim = chunkAt(bytes, header.next, end);
  if (typeof anim === 'string') return refuse(anim);
  // A color profile's usual place, so it is refused by its own name.
  if (anim.kind !== 'ANIM' && anim.kind !== 'ANMF') return refuse(stray(anim.kind));
  // No background color, and it loops forever.
  if (anim.kind !== 'ANIM' || anim.size !== 6 || u24(bytes, anim.data) !== 0 || u24(bytes, anim.data + 3) !== 0) return refuse('does not loop forever on a clear background');

  let frames = 0;
  let ms = 0;
  for (let at = anim.next; at < end;) {
    const frame = chunkAt(bytes, at, end);
    if (typeof frame === 'string') return refuse(frame);
    if (frame.kind !== 'ANMF') return refuse(stray(frame.kind));
    if (frames === MOVING.frames) return refuse(`has more than ${MOVING.frames} frames`);
    const { data } = frame;
    if (frame.size < 16) return refuse('has a frame that is cut short');
    const x = u24(bytes, data) * 2;
    const y = u24(bytes, data + 3) * 2;
    const w = u24(bytes, data + 6) + 1;
    const h = u24(bytes, data + 9) + 1;
    const lasts = u24(bytes, data + 12);
    if (x + w > width || y + h > height) return refuse('has a frame outside its canvas');
    if (frames === 0 && (w !== width || h !== height)) return refuse('has a first frame that does not fill it');
    if (lasts < MOVING.shortest) return refuse(`has a frame shorter than ${MOVING.shortest} ms`);
    // Each frame replaces what it covers, and no reserved bit is set.
    if (bytes[data + 15] !== 0x02) return refuse('has a frame that does not replace what it covers');
    const why = frameParts(bytes, data + 16, data + frame.size, w, h, flags === 0x12);
    if (why) return refuse(why);
    frames += 1;
    ms += lasts;
    if (ms > MOVING.ms) return refuse(`runs for more than ${MOVING.ms / 1000} seconds`);
    at = frame.next;
  }
  if (frames < 2) return refuse('has fewer than two frames');
  return { ok: true, value: { width, height, frames, ms } };
}
