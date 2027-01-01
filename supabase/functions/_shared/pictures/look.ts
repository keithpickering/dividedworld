/**
 * What a model is sent of a picture's file (docs/plans/2027-01-01-picture-descriptions-design.md, section 4): a
 * moving one as whole frames in order, a small one enlarged, and the rest as it is. The file is a stranger's, so the
 * pixels decoded are bounded, and whatever cannot be decoded is sent as it is.
 */
import { PIXELS, splitMoving, type Split, type SplitFrame } from '../../../../engine/ui/profile-edit/moving/split.ts';
import { u16 } from '../../../../engine/rules/moving-avatar.ts';
import { decodeGif } from './gif.ts';
import { be32, decodePng, encodePng, type Picture } from './png.ts';

export interface Look {
  readonly pictures: readonly { readonly type: string; readonly bytes: Uint8Array }[];
  readonly moving: null | { readonly frames: number; readonly ms: number };
  readonly decoded: number;
}

export const LOOK = { frames: 8, long: 760, stillLong: 300, canvas: PIXELS, decoded: 50_000_000 } as const;

type Moves = Extract<Split, { kind: 'moves' }>;

const WHITE = 0xffffffff;
const total = (numbers: readonly number[]) => numbers.reduce((sum, n) => sum + n, 0);

export async function lookAt(bytes: Uint8Array, type: string): Promise<Look> {
  try {
    const split = splitMoving(bytes);
    const look = split.kind === 'still' ? await still(bytes, type)
      : split.kind === 'broken' || split.width * split.height > LOOK.canvas ? null
      : split.frames[0]!.type === 'image/webp' ? webp(split)
      : await film(split);
    if (look) return look;
  } catch {
    /* A file that trips a decoder is one that cannot be decoded. */
  }
  return { pictures: [{ type, bytes }], moving: null, decoded: 0 };
}

/** A small GIF or PNG, enlarged so its pixels can be made out; null to send the file as it is. */
async function still(bytes: Uint8Array, type: string): Promise<Look | null> {
  if (type !== 'image/gif' && type !== 'image/png') return null;
  const long = type === 'image/gif' ? Math.max(u16(bytes, 6), u16(bytes, 8)) : Math.max(be32(bytes, 16), be32(bytes, 20));
  /* Judged from the header, so a picture that is big enough is never decoded. */
  if (!(long < LOOK.stillLong / 2)) return null;
  const picture = await decode(bytes, type);
  const { width, height } = picture;
  const canvas = new Uint32Array(width * height).fill(WHITE);
  draw(canvas, width, picture, { x: 0, y: 0 }, true);
  const png = await encodePng(new Uint8Array(canvas.buffer), width, height, Math.floor(LOOK.stillLong / long));
  return { pictures: [{ type: 'image/png', bytes: png }], moving: null, decoded: width * height };
}

/** One that cannot be decoded is null, which trips whoever reads its size, and lookAt then sends the file as it is. */
const decode = async (bytes: Uint8Array, type: string) => (type === 'image/gif' ? decodeGif(bytes) : await decodePng(bytes))!;

/** Which frames to send: all of a few, else those showing at eight even times. */
function choose(lasts: readonly number[]): number[] {
  if (lasts.length <= LOOK.frames) return lasts.map((_, i) => i);
  const ms = total(lasts);
  let at = 0;
  let ends = lasts[0]!;
  return Array.from({ length: LOOK.frames }, (_, i) => {
    while (ends <= (i * ms) / LOOK.frames) ends += lasts[++at]!;
    return at;
  });
}

/** A moving WebP is not decoded here, so only its frames that are the whole picture can be sent. */
function webp({ width, height, frames }: Moves): Look | null {
  /* The reader has seen that each lies within the canvas, so one of its size starts at its corner. */
  const full = frames.filter((f) => f.width === width && f.height === height);
  if (full.length < 2) return null;
  const pictures = choose(full.map((f) => f.ms)).map((i) => ({ type: 'image/webp', bytes: full[i]!.file }));
  return { pictures, moving: { frames: pictures.length, ms: total(frames.map((f) => f.ms)) }, decoded: 0 };
}

/** Puts a GIF's or APNG's frames together as a browser does, on white, and writes out the chosen ones. */
async function film({ width, height, frames }: Moves): Promise<Look | null> {
  let decoded = 0;
  const shown: SplitFrame[] = [];
  for (const frame of frames) {
    /* A frame can be far bigger than its canvas, and decoding it costs its own size. */
    const cost = Math.max(width * height, frame.width * frame.height);
    if (decoded + cost > LOOK.decoded) break;
    decoded += cost;
    shown.push(frame);
  }
  const picks = choose(shown.map((f) => f.ms));
  const by = Math.max(1, Math.floor(LOOK.long / Math.max(width, height)));
  const canvas = new Uint32Array(width * height).fill(WHITE);
  const pictures: { type: string; bytes: Uint8Array }[] = [];
  for (const [i, frame] of shown.entries()) {
    const image = await decode(frame.file, frame.type);
    const before = frame.after === 'restore' ? canvas.slice() : null;
    draw(canvas, width, image, frame, frame.over);
    if (picks[pictures.length] === i) {
      const picture = { type: 'image/png', bytes: await encodePng(new Uint8Array(canvas.buffer), width, height, by) };
      while (picks[pictures.length] === i) pictures.push(picture);
    }
    if (frame.after === 'clear') wipe(canvas, width, image, frame);
    if (before) canvas.set(before);
  }
  return { pictures, moving: { frames: pictures.length, ms: total(shown.map((f) => f.ms)) }, decoded };
}

interface Place { readonly x: number; readonly y: number }

/** Makes the picture's box white, as far as it lies on the canvas; one wholly off it fills backward, which is nothing. */
function wipe(canvas: Uint32Array, across: number, image: Picture, { x, y }: Place): void {
  const wide = Math.min(image.width, across - x);
  for (let row = 0; row < image.height; row++) canvas.fill(WHITE, (y + row) * across + x, (y + row) * across + x + wide);
}

/** Lays a picture over the canvas, or in its place, which on a white ground is over fresh white. It is cut at the edge. */
function draw(canvas: Uint32Array, across: number, image: Picture, place: Place, over: boolean): void {
  if (!over) wipe(canvas, across, image, place);
  const from = image.rgba;
  const words = new Uint32Array(from.buffer, from.byteOffset, from.length / 4);
  const to = new Uint8Array(canvas.buffer);
  const wide = Math.min(image.width, across - place.x);
  const tall = Math.min(image.height, canvas.length / across - place.y);
  for (let y = 0; y < tall; y++) {
    for (let x = 0; x < wide; x++) {
      const at = y * image.width + x;
      const onto = (place.y + y) * across + place.x + x;
      const alpha = from[at * 4 + 3]!;
      if (alpha === 255) canvas[onto] = words[at]!;
      else if (alpha) {
        for (let c = 0; c < 3; c++) to[onto * 4 + c] = Math.round((from[at * 4 + c]! * alpha + to[onto * 4 + c]! * (255 - alpha)) / 255);
      }
    }
  }
}
