/**
 * Splits a player's GIF, APNG or animated WebP into one-frame files of its own kind, which any browser can open
 * (docs/plans/2027-01-01-moving-avatars-design.md, section 3). Only what is needed to draw a frame is carried into it, so
 * no comment, text or EXIF comes along. The file is a stranger's: every length is checked against the end of what holds
 * it before it is followed, and nothing is allocated from a number the file states.
 */
import { MOVING } from '../../../rules/moving-avatar.ts';

export interface SplitFrame {
  readonly x: number; readonly y: number; readonly width: number; readonly height: number; readonly ms: number;
  readonly after: 'keep' | 'clear' | 'restore';
  readonly over: boolean;
  readonly file: Uint8Array;
  readonly type: string;
}

export type Split =
  | { readonly kind: 'still' }
  | { readonly kind: 'broken' }
  | { readonly kind: 'moves'; readonly width: number; readonly height: number; readonly frames: readonly SplitFrame[] };

/** One more than the most frames that could run within the time allowed, so a longer file is still seen to be too long. */
const MOST = MOVING.ms / MOVING.shortest + 1;
/** The most pixels a picture may have here; a frame is held to it too, since the browser allocates what the frame states. */
export const PIXELS = 4_000_000;

interface Reading {
  width: number;
  height: number;
  frames: SplitFrame[];
  /** Frames begun, whole or not. */
  begun: number;
  /** Cut short, or a part that cannot be read. */
  bad: boolean;
}

const ascii = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const text = (b: Uint8Array, at: number, n: number) => String.fromCharCode(...b.subarray(at, at + n));
const u16 = (b: Uint8Array, at: number) => b[at]! + b[at + 1]! * 2 ** 8;
const u24 = (b: Uint8Array, at: number) => u16(b, at) + b[at + 2]! * 2 ** 16;
/* By multiplying, so a length with its high bit set stays large and never turns negative. */
const u32 = (b: Uint8Array, at: number) => u24(b, at) + b[at + 3]! * 2 ** 24;
const be16 = (b: Uint8Array, at: number) => b[at]! * 2 ** 8 + b[at + 1]!;
const be32 = (b: Uint8Array, at: number) => be16(b, at) * 2 ** 16 + be16(b, at + 2);
const le16 = (n: number) => [n & 255, (n >>> 8) & 255];
export const le24 = (n: number) => [...le16(n), (n >>> 16) & 255];
const le32 = (n: number) => [...le24(n), (n >>> 24) & 255];
const toBe32 = (n: number) => le32(n).reverse();
const length = (ms: number) => (ms < MOVING.shortest ? 100 : ms);

export function join(parts: readonly Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/* ---------------------------------------------------------------- WebP ---- */

export const riffChunk = (kind: string, data: Uint8Array) =>
  join([ascii(kind), new Uint8Array(le32(data.length)), data, new Uint8Array(data.length % 2)]);

export function webpFile(chunks: readonly Uint8Array[]): Uint8Array {
  const size = chunks.reduce((n, c) => n + c.length, 4);
  return join([ascii('RIFF'), new Uint8Array(le32(size)), ascii('WEBP'), ...chunks]);
}

/** The chunks that make the picture in `b` from `at` to `end`: its alpha part and its picture, and whether all were whole. */
export function pictureChunks(b: Uint8Array, at: number, end: number) {
  let alpha: Uint8Array | undefined;
  let picture: { kind: string; data: Uint8Array } | undefined;
  while (at + 8 <= end) {
    const kind = text(b, at, 4);
    const size = u32(b, at + 4);
    if (at + 8 + size > end) break;
    const data = b.subarray(at + 8, at + 8 + size);
    if (kind === 'ALPH') alpha ??= data;
    else if (kind === 'VP8 ' || kind === 'VP8L') picture ??= { kind, data };
    at += 8 + size + (size % 2);
  }
  /* A lossless picture holds its own alpha. */
  if (picture?.kind === 'VP8L') alpha = undefined;
  return { alpha, picture, whole: at >= end };
}

function webp(b: Uint8Array): Reading {
  const declared = u32(b, 4) + 8;
  const end = Math.min(b.length, declared);
  const read: Reading = { width: 0, height: 0, frames: [], begun: 0, bad: declared > b.length };
  let at = 12;
  while (at + 8 <= end && read.frames.length < MOST) {
    const kind = text(b, at, 4);
    const size = u32(b, at + 4);
    const data = at + 8;
    if (kind === 'ANMF') read.begun += 1;
    if (data + size > end) {
      read.bad = true;
      break;
    }
    if (kind === 'VP8X' && size >= 10) {
      read.width = u24(b, data + 4) + 1;
      read.height = u24(b, data + 7) + 1;
    } else if (kind === 'ANMF') {
      const frame = size >= 16 ? webpFrame(b, data, data + size) : null;
      if (!frame || frame.x + frame.width > read.width || frame.y + frame.height > read.height) read.bad = true;
      else read.frames.push(frame);
    }
    at = data + size + (size % 2);
  }
  return read;
}

function webpFrame(b: Uint8Array, data: number, end: number): SplitFrame | null {
  const width = u24(b, data + 6) + 1;
  const height = u24(b, data + 9) + 1;
  const { alpha, picture, whole } = pictureChunks(b, data + 16, end);
  if (!picture || !whole) return null;
  const parts = [riffChunk(picture.kind, picture.data)];
  /* A separate alpha part needs the extended header to say so. */
  if (alpha) parts.unshift(riffChunk('VP8X', new Uint8Array([0x10, 0, 0, 0, ...le24(width - 1), ...le24(height - 1)])), riffChunk('ALPH', alpha));
  const flags = b[data + 15]!;
  return {
    x: u24(b, data) * 2, y: u24(b, data + 3) * 2, width, height, ms: length(u24(b, data + 12)),
    after: flags & 1 ? 'clear' : 'keep', over: !(flags & 2), file: webpFile(parts), type: 'image/webp',
  };
}

/* ----------------------------------------------------------------- GIF ---- */

/** Past the sub-blocks at `at`, or null where they run off the end. */
function pastBlocks(b: Uint8Array, at: number): number | null {
  while (at < b.length && b[at] !== 0) at += b[at]! + 1;
  return at < b.length ? at + 1 : null;
}

const colorTable = (packed: number) => (packed & 0x80 ? 3 * 2 ** ((packed & 7) + 1) : 0);

function gif(b: Uint8Array): Reading {
  const read: Reading = { width: 0, height: 0, frames: [], begun: 0, bad: false };
  let at = 13 + colorTable(b[10] ?? 0);
  if (at > b.length) return read;
  read.width = u16(b, 6);
  read.height = u16(b, 8);
  const colors = b.subarray(13, at);
  let control: Uint8Array | null = null;
  while (at < b.length && read.frames.length < MOST) {
    const block = b[at];
    if (block === 0) {
      /* Padding some writers leave between blocks. */
      at += 1;
    } else if (block === 0x21) {
      const label = b[at + 1];
      const next = pastBlocks(b, at + 2);
      if (next === null) {
        read.bad = true;
        return read;
      }
      if (label === 0xf9 && b[at + 2]! >= 4) control = b.subarray(at + 3, at + 7);
      /* Plain text is drawn, so it spends the control that came before it. */
      if (label === 0x01) control = null;
      at = next;
    } else if (block === 0x2c) {
      read.begun += 1;
      const table = at + 10 <= b.length ? colorTable(b[at + 9]!) : 0;
      /* The table, then the code size, then the data. */
      const next = pastBlocks(b, at + 10 + table + 1);
      if (next === null) {
        read.bad = true;
        return read;
      }
      read.frames.push(gifFrame(b, at, next, colors, control));
      control = null;
      at = next;
    } else {
      /* The trailer, or bytes no browser reads past. */
      return read;
    }
  }
  /* The file ran out with a frame announced and never sent. */
  if (control && at >= b.length) read.bad = true;
  return read;
}

function gifFrame(b: Uint8Array, at: number, next: number, colors: Uint8Array, control: Uint8Array | null): SplitFrame {
  const width = u16(b, at + 5);
  const height = u16(b, at + 7);
  const screen = new Uint8Array([...ascii('GIF89a'), ...le16(width), ...le16(height), b[10]!, b[11]!, 0]);
  const graphic = control ? new Uint8Array([0x21, 0xf9, 4, ...control, 0]) : new Uint8Array(0);
  const image = b.slice(at, next);
  /* At the corner of its own screen. */
  image.fill(0, 1, 5);
  const disposal = control ? (control[0]! >> 2) & 7 : 0;
  return {
    x: u16(b, at + 1), y: u16(b, at + 3), width, height, ms: length(control ? u16(control, 1) * 10 : 0),
    after: disposal === 2 ? 'clear' : disposal === 3 ? 'restore' : 'keep', over: true,
    file: join([screen, colors, graphic, image, new Uint8Array([0x3b])]), type: 'image/gif',
  };
}

/* ---------------------------------------------------------------- APNG ---- */

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const CRC = new Uint32Array(256).map((_, n) => {
  for (let bit = 0; bit < 8; bit++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const body = join([ascii(type), data]);
  let crc = ~0;
  for (const byte of body) crc = CRC[(crc ^ byte) & 255]! ^ (crc >>> 8);
  return join([new Uint8Array(toBe32(data.length)), body, new Uint8Array(toBe32(~crc >>> 0))]);
}

/** A PNG with no `acTL` before its picture is a still one, and reads as no frames. */
function png(b: Uint8Array): Reading {
  const read: Reading = { width: 0, height: 0, frames: [], begun: 0, bad: false };
  let header: Uint8Array | null = null;
  /* The palette and transparency, once each and no longer than either can be, since every frame gets a copy. */
  const shared = new Map<string, Uint8Array>();
  let moving = false;
  let pictured = false;
  let control: Uint8Array | null = null;
  let parts: Uint8Array[] = [];
  let ended = false;
  const finish = () => {
    if (!control) return;
    const frame = parts.length && header ? pngFrame(control, header, [...shared.values()], join(parts)) : null;
    if (!frame || frame.x + frame.width > read.width || frame.y + frame.height > read.height) read.bad = true;
    else read.frames.push(frame);
    control = null;
    parts = [];
  };
  for (let at = PNG.length; at + 8 <= b.length && !ended && read.frames.length < MOST;) {
    const size = be32(b, at);
    const type = text(b, at + 4, 4);
    const next = at + 12 + size;
    if (type === 'fcTL' && moving) {
      finish();
      read.begun += 1;
    }
    if (next > b.length) break;
    const data = b.subarray(at + 8, at + 8 + size);
    if (type === 'IHDR' && size === 13 && !header) {
      header = data;
      read.width = be32(data, 0);
      read.height = be32(data, 4);
    } else if (type === 'acTL') {
      moving ||= !pictured;
    } else if ((type === 'PLTE' || type === 'tRNS') && !pictured && !shared.has(type) && size <= 768) {
      shared.set(type, pngChunk(type, data));
    } else if (type === 'fcTL' && moving) {
      if (size === 26) control = data;
      else read.bad = true;
    } else if (type === 'IDAT') {
      pictured = true;
      /* Before the first fcTL it is the picture for a viewer that does not move, and no frame. */
      if (control && read.begun === 1) parts.push(data);
    } else if (type === 'fdAT' && control) {
      parts.push(data.subarray(4));
    } else if (type === 'IEND') {
      ended = true;
    }
    at = next;
  }
  if (read.frames.length < MOST) {
    finish();
    if (!ended) read.bad = true;
  }
  return read;
}

function pngFrame(control: Uint8Array, header: Uint8Array, shared: readonly Uint8Array[], data: Uint8Array): SplitFrame {
  const width = be32(control, 4);
  const height = be32(control, 8);
  const own = header.slice();
  own.set(toBe32(width), 0);
  own.set(toBe32(height), 4);
  const dispose = control[24];
  return {
    x: be32(control, 12), y: be32(control, 16), width, height,
    ms: length(Math.round((1000 * be16(control, 20)) / (be16(control, 22) || 100))),
    after: dispose === 1 ? 'clear' : dispose === 2 ? 'restore' : 'keep', over: control[25] !== 0,
    file: join([new Uint8Array(PNG), pngChunk('IHDR', own), ...shared, pngChunk('IDAT', data), pngChunk('IEND', new Uint8Array(0))]),
    type: 'image/png',
  };
}

/* ------------------------------------------------------------------------- */

export function splitMoving(bytes: Uint8Array): Split {
  const magic = text(bytes, 0, 6);
  const read = magic === 'GIF87a' || magic === 'GIF89a' ? gif(bytes)
    : PNG.every((byte, i) => bytes[i] === byte) ? png(bytes)
    : bytes.length >= 12 && magic.startsWith('RIFF') && text(bytes, 8, 4) === 'WEBP' ? webp(bytes)
    : null;
  if (!read || read.begun < 2) return { kind: 'still' };
  const { width, height, frames } = read;
  const most = Math.max(PIXELS, width * height);
  const sound = (f: SplitFrame) => f.width > 0 && f.height > 0 && f.width * f.height <= most;
  if (read.bad || !width || !height || !frames.every(sound)) return { kind: 'broken' };
  return { kind: 'moves', width, height, frames };
}
