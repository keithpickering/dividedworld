/**
 * Cutting an avatar in the browser: the portrait from the player's own picture and the square from
 * inside it, each drawn to a canvas and re-encoded as a WebP, so nothing but pixels leaves the
 * browser (the original is never sent). Every file is read back before it is handed on: it must be
 * a WebP of exactly the size asked, within the server's byte bound, and hold nothing but its
 * picture (webp.ts); a file that does not is refused here, in words, and never sent.
 *
 * The browser's own pieces (decoding a picture, drawing, encoding) are behind `PictureIo`, so the
 * cutting and the checks are tested without a canvas, and the real thing is tested in a browser.
 *
 * A picture that moves has its moving files cut after the stills, at the same frames. Where they
 * cannot be, the stills are answered with the reason (`held`): that is never a failure to save.
 */
import { MOVING, readMoving } from '../../rules/moving-avatar.ts';
import type { Frame } from '../data/api.ts';
import type { Motion } from './moving/motion.ts';
import { composeFrames, cutRect, outputSize, portraitProblem, SQUARE_SIDE, type Size } from './frames.ts';
import { stripColorProfile, webpProblem, webpSize } from './webp.ts';

export interface Rect { readonly x: number; readonly y: number; readonly width: number; readonly height: number }

/** A picture loaded for cutting: its pixel size, what to draw from, and where to show it. */
export interface Picture extends Size {
  readonly url: string;
  readonly source: CanvasImageSource;
  readonly release: () => void;
  /** The first frame as an object URL, for a reader with motion reduced. */
  readonly stillUrl?: string;
  /** What the file does over time. */
  readonly motion?: Motion;
}

export interface PictureIo {
  /** The player's own file, never uploaded as it is. */
  loadFile(file: Blob): Promise<Picture>;
  /** A stored portrait from its public address, read back into a canvas (so cross-origin reads must be allowed). */
  loadUrl(url: string): Promise<Picture>;
  /** `cut` of the picture drawn at `out` and encoded as a WebP at `quality` (0 to 1). */
  encode(picture: Picture, cut: Rect, out: Size, quality: number): Promise<Blob>;
  /** The whole picture at its own size, pixel for pixel, as a lossless WebP. */
  encodeLossless(picture: Picture): Promise<Blob>;
  /** The moving file of `motion`, cut at `cut` (in the motion's own pixels) and drawn at `out`; `file` is null where its bytes passed `limit`. */
  encodeMoving?(motion: Motion, cut: Rect, out: Size, quality: number, limit: number, onFrame?: (done: number, total: number) => void): Promise<{ readonly file: Blob | null; readonly flashes: boolean }>;
}

/** A failure with words for the player. */
export class CropError extends Error {}

export const LIMITS = { square: 100_000, portrait: 400_000 } as const;
const QUALITIES = [0.92, 0.8, 0.65, 0.5, 0.35] as const;

export async function bytesOf(blob: Blob): Promise<Uint8Array> {
  return new Uint8Array(await blob.arrayBuffer());
}

/** One crop, encoded at the best quality that fits its byte bound, and checked to hold nothing but its picture. */
async function crop(io: PictureIo, picture: Picture, name: 'square' | 'portrait', cut: Rect, out: Size): Promise<Blob> {
  for (const quality of QUALITIES) {
    const encoded = await io.encode(picture, cut, out, quality);
    const made = await bytesOf(encoded);
    /* A browser's canvas writes its own sRGB profile into the file; an untagged picture is sRGB already, and the server takes none. */
    const bytes = stripColorProfile(made);
    const blob = bytes === made ? encoded : new Blob([bytes as BlobPart], { type: 'image/webp' });
    const problem = webpProblem(bytes);
    if (problem === 'is not a WebP') throw new CropError(`This browser did not make a WebP picture for the ${name}, so nothing was sent. Try another browser.`);
    if (problem) throw new CropError(`The ${name} file ${problem}, so nothing was sent.`);
    const size = webpSize(bytes);
    if (!size || size.width !== out.width || size.height !== out.height) throw new CropError(`The ${name} came out a different size than asked, so nothing was sent.`);
    if (bytes.length <= LIMITS[name]) return blob;
  }
  throw new CropError(`The ${name} is too large to send, even at low quality. Choose a simpler picture.`);
}

const FLASHES = 'It flashes more than three times in a second, which can cause seizures.';
const TOO_LARGE = 'Its moving version is too large to send, even at low quality. A shorter or simpler one may fit.';
const NOT_MADE = 'This browser could not make the moving version. Another browser may.';

type Moves = Extract<Motion, { kind: 'moves' }>;
type FrameCount = (done: number, total: number) => void;
interface Try { readonly out: Size; readonly quality: number }

/** A frame as whole pixels of the motion, which is not the picture's size: rounding both ends up must not carry the cut past its edge. */
function motionCut(frame: Frame, motion: Moves): Rect {
  const { x, y, width, height } = cutRect(frame, motion);
  return { x: Math.min(x, motion.width - width), y: Math.min(y, motion.height - height), width, height };
}

/** The first of `tries` whose file is within `limit` and reads back at the size asked, or why there is none. */
async function movingFile(io: PictureIo, motion: Moves, cut: Rect, tries: readonly Try[], limit: number, onFrame?: FrameCount): Promise<Blob | string> {
  for (const { out, quality } of tries) {
    const { file, flashes } = await io.encodeMoving!(motion, cut, out, quality, limit, onFrame);
    if (flashes) return FLASHES;
    if (!file || file.size > limit) continue;
    const read = readMoving(await bytesOf(file));
    return read.ok && read.value.width === out.width && read.value.height === out.height ? file : NOT_MADE;
  }
  return TOO_LARGE;
}

/** The portrait's tries: its still's width held to the moving range, then the narrowest, each in the still's shape. */
function portraitTries(still: Size): readonly Try[] {
  const [least, most] = MOVING.portrait.width;
  const [short, tall] = MOVING.portrait.ratio;
  const size = (width: number): Size => ({ width, height: Math.min(tall * width, Math.max(short * width, Math.round((still.height / still.width) * width))) });
  const full = size(Math.min(most, Math.max(least, still.width)));
  const small = size(least);
  return [
    { out: full, quality: 0.6 }, { out: full, quality: 0.45 },
    ...(full.width === small.width ? [] : [{ out: small, quality: 0.45 }]),
    { out: small, quality: 0.3 },
  ];
}

const SQUARE_TRIES: readonly Try[] = [0.6, 0.45, 0.3].map((quality) => ({ out: { width: MOVING.square.side, height: MOVING.square.side }, quality }));

type Moved = { readonly moving: { readonly square: Blob; readonly portrait: Blob | null } | null; readonly held: string | null };
const heldFor = (held: string): Moved => ({ moving: null, held });

/** The moving files beside stills already cut: both, or neither and why. `portrait` is the still's frame and size, null on a recrop. */
async function cutMoving(io: PictureIo, motion: Motion | undefined, square: Frame, portrait: { readonly frame: Frame; readonly still: Size } | null, onFrame?: FrameCount): Promise<Moved> {
  if (!motion || motion.kind === 'still') return { moving: null, held: null };
  if (motion.kind === 'held') return heldFor(motion.why);
  if (!io.encodeMoving) return heldFor(NOT_MADE);
  try {
    let tall: Blob | null = null;
    if (portrait) {
      const made = await movingFile(io, motion, motionCut(portrait.frame, motion), portraitTries(portrait.still), MOVING.portrait.bytes, onFrame);
      if (typeof made === 'string') return heldFor(made);
      tall = made;
    }
    const made = await movingFile(io, motion, motionCut(square, motion), SQUARE_TRIES, MOVING.square.bytes, onFrame);
    return typeof made === 'string' ? heldFor(made) : { moving: { square: made, portrait: tall }, held: null };
  } catch {
    return heldFor(NOT_MADE);
  }
}

export interface AvatarFrames {
  /** The portrait's frame in the picture; null to send the square alone, cut from a stored portrait. */
  readonly portrait: Frame | null;
  /** The square's frame in the portrait. */
  readonly square: Frame;
}

/**
 * The files an avatar sends. With a portrait frame, `picture` is the player's own and both crops
 * are cut from it (the square from inside the portrait's frame, at the picture's own sharpness);
 * without, `picture` is the stored portrait and only the square is cut.
 */
export async function cutAvatar(io: PictureIo, picture: Picture, frames: AvatarFrames, onFrame?: FrameCount): Promise<{ readonly square: Blob; readonly portrait: Blob | null } & Moved> {
  const squareOut = { width: SQUARE_SIDE, height: SQUARE_SIDE };
  if (frames.portrait === null) {
    const square = await crop(io, picture, 'square', cutRect(frames.square, picture), squareOut);
    return { square, portrait: null, ...await cutMoving(io, picture.motion, frames.square, null, onFrame) };
  }
  const problem = portraitProblem(frames.portrait, picture);
  if (problem) throw new CropError(problem);
  const still = outputSize(cutRect(frames.portrait, picture));
  const inPicture = composeFrames(frames.portrait, frames.square);
  const portrait = await crop(io, picture, 'portrait', cutRect(frames.portrait, picture), still);
  const square = await crop(io, picture, 'square', cutRect(inPicture, picture), squareOut);
  return { square, portrait, ...await cutMoving(io, picture.motion, inPicture, { frame: frames.portrait, still }, onFrame) };
}
