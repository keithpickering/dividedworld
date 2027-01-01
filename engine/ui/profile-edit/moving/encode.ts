/**
 * One pass at a moving file (docs/plans/2027-01-01-moving-avatars-design.md, section 3): each frame is drawn on the
 * animation's canvas, the kept ones are cut and what changed is encoded, and the pieces are put together. The browser's
 * own pieces (opening a frame, the canvases, the encoder) are behind `Stage`, so the order is tested without a canvas;
 * picture.ts has the real one. Only one frame is open, and only the last written cut is held.
 */
import { assembleMoving, changedBox, type Box } from './assemble.ts';
import { flashes, type Motion } from './motion.ts';
import type { SplitFrame } from './split.ts';

export interface Pixels { readonly data: Uint8ClampedArray; readonly width: number; readonly height: number }

export interface Stage<Image> {
  open(frame: SplitFrame): Promise<Image>;
  close(image: Image): void;
  /** Blended over what is on the animation's canvas, its corner at x, y. */
  draw(image: Image, x: number, y: number): void;
  clear(box: Box): void;
  /** Keeps what a box holds now; the answer puts it back. */
  save(box: Box): () => void;
  /** The animation's canvas, cut and drawn at the file's size, read back. */
  cut(): Pixels;
  /** That cut drawn small, for `flashes`. */
  cells(): Uint8ClampedArray;
  /** A still WebP of these pixels. */
  encode(pixels: Pixels): Promise<Uint8Array>;
  /** Lets the page have a turn. */
  pause(): Promise<void>;
}

/** Where only one frame would be written, the last is written again this small: a moving file has at least two. */
const STUB = 2;

function part(pixels: Pixels, { x, y, width, height }: Box): Pixels {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let row = 0; row < height; row++) {
    const from = ((y + row) * pixels.width + x) * 4;
    data.set(pixels.data.subarray(from, from + width * 4), row * width * 4);
  }
  return { data, width, height };
}

/* The lightest and the darkest page an avatar is shown on. What is see-through shows the page, so what comes and goes over nothing
   flashes most against one of them: black against a white page, white against a dark theme's. */
const GROUNDS = [255, 0];

/** The pixels as a page of this gray shows them. */
export function overGround(pixels: Uint8ClampedArray, ground: number): Uint8ClampedArray {
  return pixels.map((value, i) => {
    const alpha = pixels[i - (i % 4) + 3]! / 255;
    return i % 4 === 3 ? 255 : value * alpha + ground * (1 - alpha);
  });
}

type Written = Box & { readonly ms: number; readonly file: Uint8Array };

/** The file, null where it would be over `limit` bytes; `flashes` is judged only over a pass that ran to its end. */
export async function encodeFrames<Image>(stage: Stage<Image>, motion: Extract<Motion, { kind: 'moves' }>, out: { readonly width: number; readonly height: number }, limit: number, onFrame?: (done: number, total: number) => void): Promise<{ readonly file: Uint8Array | null; readonly flashes: boolean }> {
  const put = (frames: readonly Written[]) => assembleMoving({ width: out.width, height: out.height, frames });
  const keep = new Map(motion.keep.map(({ index, ms }) => [index, ms]));
  const written: Written[] = [];
  const seen: { ms: number; cells: Uint8ClampedArray }[] = [];
  let bytes = put([]).length;
  /* The last cut that was written: a change too small to matter alone still adds up against it. */
  let last: Pixels | null = null;
  let lastMs = 0;
  const add = async (pixels: Pixels, box: Box, ms: number) => {
    const frame = { ...box, ms, file: await stage.encode(part(pixels, box)) };
    written.push(frame);
    bytes += put([frame]).length - put([]).length;
  };
  const end = motion.keep.at(-1)!.index;
  for (let index = 0; index <= end; index++) {
    const frame = motion.frames[index]!;
    const ms = keep.get(index);
    const image = await stage.open(frame);
    let restore: (() => void) | null = null;
    try {
      if (frame.after === 'restore') restore = stage.save(frame);
      if (!frame.over) stage.clear(frame);
      stage.draw(image, frame.x, frame.y);
    } finally {
      stage.close(image);
    }
    if (ms !== undefined) {
      const pixels = stage.cut();
      seen.push({ ms, cells: stage.cells() });
      lastMs = ms;
      const box: Box | null = last ? changedBox(last.data, pixels.data, out.width, out.height) : { x: 0, y: 0, ...out };
      if (box) {
        await add(pixels, box, ms);
        last = pixels;
      } else {
        const before = written.at(-1)!;
        written[written.length - 1] = { ...before, ms: before.ms + ms };
      }
      if (bytes > limit) return { file: null, flashes: false };
      onFrame?.(seen.length, motion.keep.length);
    }
    if (frame.after === 'clear') stage.clear(frame);
    else restore?.();
    await stage.pause();
  }
  if (written.length === 1) {
    const only = written[0]!;
    written[0] = { ...only, ms: only.ms - lastMs };
    await add(last!, { x: 0, y: 0, width: STUB, height: STUB }, lastMs);
  }
  const file = put(written);
  return { file: file.length > limit ? null : file, flashes: GROUNDS.some((ground) => flashes(seen.map(({ ms, cells }) => ({ ms, cells: overGround(cells, ground) })))) };
}
