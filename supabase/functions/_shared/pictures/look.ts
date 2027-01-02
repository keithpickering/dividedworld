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
  /**
   * What looking cost, in pixels of a GIF decoded, whatever came of it: the frames decoded, those before a broken one
   * too, and the pictures written. About 60,000,000 take a second of processor time.
   */
  readonly work: number;
}

export const LOOK = { frames: 8, long: 760, stillLong: 300, canvas: PIXELS, decoded: 50_000_000 } as const;
/**
 * The most bytes of pictures in one message. The provider refuses a picture over 10 MB of base64, which is a third more
 * than its bytes, and what hardly packs costs the most to write.
 */
export const SENT = 7_500_000;
/**
 * What a PNG's pixel costs beside a GIF's, which has no filters to undo and is never half see-through; what a byte of
 * its file can cost to unpack, where it holds more than its pixels need; and what starting a frame does.
 */
const PNG = { pixel: 8, byte: 7, frame: 12_000 } as const;
/** The most pixels written for one film. Packing them can cost more than decoding did, and the provider shrinks a large picture anyway. */
const WRITE = 8_000_000;
/** What a byte written costs, beside the pixels it is packed from. */
const WRITTEN = 3;

interface Spent { work: number }
const costs = (type: string, pixels: number, bytes: number) =>
  (type === 'image/png' ? Math.max(pixels * PNG.pixel, bytes * PNG.byte) + PNG.frame : pixels);

type Moves = Extract<Split, { kind: 'moves' }>;

const WHITE = 0xffffffff;
const total = (numbers: readonly number[]) => numbers.reduce((sum, n) => sum + n, 0);

/** `most` is the work the decoding may come to, where a run has less than LOOK.decoded left. */
export async function lookAt(bytes: Uint8Array, type: string, most: number = LOOK.decoded): Promise<Look> {
  const spent: Spent = { work: 0 };
  try {
    const split = splitMoving(bytes);
    const look = split.kind === 'still' ? await still(bytes, type, most, spent)
      : split.kind === 'broken' || split.width * split.height > LOOK.canvas ? null
      : split.frames[0]!.type === 'image/webp' ? webp(split)
      : await film(split, most, spent);
    if (look) return { ...look, ...spent };
  } catch {
    /* A file that trips a decoder is one that cannot be decoded, and one that packs to too much is not sent this way. */
  }
  return { pictures: [{ type, bytes }], moving: null, decoded: 0, ...spent };
}

type Seen = Omit<Look, 'work'>;

/** A small GIF or PNG, enlarged so its pixels can be made out; null to send the file as it is. */
async function still(bytes: Uint8Array, type: string, most: number, spent: Spent): Promise<Seen | null> {
  if (type !== 'image/gif' && type !== 'image/png') return null;
  const [width, height] = type === 'image/gif' ? [u16(bytes, 6), u16(bytes, 8)] : [be32(bytes, 16), be32(bytes, 20)];
  const long = Math.max(width, height);
  /* Judged from the header, so a picture that is big enough is never decoded. */
  if (!(long < LOOK.stillLong / 2)) return null;
  const cost = costs(type, width * height, bytes.length);
  if (cost > most) return null;
  spent.work += cost;
  const picture = await decode(bytes, type);
  const canvas = new Uint32Array(width * height).fill(WHITE);
  draw(canvas, width, picture, { x: 0, y: 0 }, true);
  const pictures = [await write(canvas, width, height, Math.floor(LOOK.stillLong / long), spent)];
  return { pictures, moving: null, decoded: width * height };
}

/** The canvas as a picture to send, its work counted whether or not it is too much to send. */
async function write(canvas: Uint32Array, width: number, height: number, by: number, spent: Spent) {
  spent.work += width * height * by * by;
  let bytes: Uint8Array | undefined;
  try {
    bytes = await encodePng(new Uint8Array(canvas.buffer), width, height, by, SENT);
  } finally {
    spent.work += (bytes?.length ?? SENT) * WRITTEN;
  }
  return { type: 'image/png', bytes };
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

/** Every second one, which of evenly spaced ones are evenly spaced too. */
const thinned = <T>(all: readonly T[]) => all.filter((_, i) => i % 2 === 0);
/** Of pictures written here, one alone is never too many: `write` refuses it first. */
const tooMany = (pictures: Look['pictures']) => total(pictures.map((p) => p.bytes.length)) > SENT;

/** A moving WebP is not decoded here, so only its frames that are the whole picture can be sent. */
function webp({ width, height, frames }: Moves): Seen | null {
  /* The reader has seen that each lies within the canvas, so one of its size starts at its corner. */
  const full = frames.filter((f) => f.width === width && f.height === height);
  if (full.length < 2) return null;
  let pictures = choose(full.map((f) => f.ms)).map((i) => ({ type: 'image/webp', bytes: full[i]!.file }));
  while (pictures.length > 1 && tooMany(pictures)) pictures = thinned(pictures);
  if (pictures.length < 2) return null;
  return { pictures, moving: { frames: pictures.length, ms: total(frames.map((f) => f.ms)) }, decoded: 0 };
}

/** Puts a GIF's or APNG's frames together as a browser does, on white, and writes out the chosen ones. Null where only one could be shown. */
async function film({ width, height, frames }: Moves, most: number, spent: Spent): Promise<Seen | null> {
  let decoded = 0;
  let planned = 0;
  const shown: SplitFrame[] = [];
  for (const frame of frames) {
    /* A frame can be far bigger than its canvas, and decoding it costs its own size. */
    const pixels = Math.max(width * height, frame.width * frame.height);
    const cost = costs(frame.type, pixels, frame.file.length);
    if (planned + cost > most) break;
    planned += cost;
    decoded += pixels;
    shown.push(frame);
  }
  if (shown.length < 2) return null;
  let picks = choose(shown.map((f) => f.ms));
  const by = Math.max(1, Math.floor(LOOK.long / Math.max(width, height)));
  while (picks.length * width * height * by * by > WRITE) picks = thinned(picks);
  const canvas = new Uint32Array(width * height).fill(WHITE);
  /* What a frame that is taken back was drawn over: one copy, since a large one a frame would pile up faster than it is freed. */
  let before: Uint32Array | undefined;
  let pictures: { type: string; bytes: Uint8Array }[] = [];
  for (const [i, frame] of shown.entries()) {
    spent.work += costs(frame.type, Math.max(width * height, frame.width * frame.height), frame.file.length);
    const image = await decode(frame.file, frame.type);
    if (frame.after === 'restore') (before ??= new Uint32Array(canvas.length)).set(canvas);
    draw(canvas, width, image, frame, frame.over);
    if (picks[pictures.length] === i) {
      const picture = await write(canvas, width, height, by, spent);
      while (picks[pictures.length] === i) pictures.push(picture);
      while (tooMany(pictures)) {
        pictures = thinned(pictures);
        picks = thinned(picks);
      }
      if (picks.length < 2) return null;
    }
    if (frame.after === 'clear') wipe(canvas, width, image, frame);
    if (frame.after === 'restore') canvas.set(before!);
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
