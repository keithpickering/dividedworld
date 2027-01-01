/** The browser's side of cropping: decoding a picture, drawing a crop on a canvas, encoding it as a WebP. Tested in a real browser (e2e/avatar.spec.ts); jsdom has no canvas. */
import { CropError, type Picture, type PictureIo, type Rect } from './crops.ts';
import { bitmapIsAsked, fitsWithoutShrinking, NOT_A_PICTURE, planDecode, TOO_LARGE, webpFrom } from './decode.ts';
import type { Size } from './frames.ts';
import { encodeFrames, type Stage } from './moving/encode.ts';
import { fitsMotion, motionOfFile, motionOfStored, UNREADABLE } from './moving/load.ts';
import type { Motion } from './moving/motion.ts';
import type { SplitFrame } from './moving/split.ts';
import { encodeWebpPixels, encodeWebpWasm } from './wasm-webp.ts';

const STORED_UNREADABLE = 'Your stored portrait could not be read back into this browser to cut a new square from it. Upload a picture again to set both.';

function load(src: string, crossOrigin: boolean): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    if (crossOrigin) img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

let resizeProbe: Promise<boolean> | null = null;

/**
 * Whether this browser's `createImageBitmap` honors resizeWidth and resizeHeight, asked once per page on a
 * generated 4 by 4 picture and remembered. A browser that ignores them decodes the whole picture before
 * anything can look at its size, so the player's photo is never handed to one: checking the size after the
 * call is too late, the full bitmap is already allocated. Where it cannot be asked (no canvas, no blob), the
 * answer is no, and the <img> path with its own cap opens the picture.
 */
function bitmapResizeHonored(): Promise<boolean> {
  resizeProbe ??= (async () => {
    try {
      if (typeof createImageBitmap !== 'function') return false;
      const canvas = document.createElement('canvas');
      canvas.width = 4;
      canvas.height = 4;
      canvas.getContext('2d')?.fillRect(0, 0, 4, 4);
      const tiny = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!tiny) return false;
      const bitmap = await createImageBitmap(tiny, { resizeWidth: 2, resizeHeight: 2 });
      const honored = bitmapIsAsked(bitmap, { width: 2, height: 2 });
      bitmap.close();
      return honored;
    } catch {
      return false;
    }
  })();
  return resizeProbe;
}

/**
 * A picture opened at no more than 4096 on its longest side. The browser shrinks it as it decodes
 * where `createImageBitmap` can (so a 48 megapixel photo is never held whole, and its EXIF
 * orientation is honored); otherwise an <img> is drawn down to a canvas, and one too big even for
 * that is refused as too large, which is not the same thing as not being a picture.
 */
async function open(src: string, crossOrigin: boolean, blob: Blob | null, failure: string, release: () => void): Promise<Picture> {
  const img = await load(src, crossOrigin);
  if (!img) { release(); throw new CropError(failure); }
  const natural = { width: img.naturalWidth, height: img.naturalHeight };
  const plan = planDecode(natural);
  if (plan.kind === 'too-large') { release(); throw new CropError(natural.width > 0 ? TOO_LARGE : failure); }
  const done = (source: CanvasImageSource, release2: () => void, url = src): Picture => ({ ...plan.size, url, source, release: () => { release2(); release(); } });
  if (!plan.shrunk) return done(img, () => {});
  /* What is shown (the stage, the previews) is the shrunk picture too, or the browser would decode the whole original again to draw it. */
  const showing = async (source: CanvasImageSource, release2: () => void): Promise<Picture> => {
    const canvas = document.createElement('canvas');
    canvas.width = plan.size.width;
    canvas.height = plan.size.height;
    const ctx = canvas.getContext('2d');
    ctx?.drawImage(source, 0, 0, plan.size.width, plan.size.height);
    const shown = ctx ? await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.92)) : null;
    if (!shown) { release2(); release(); throw new CropError(TOO_LARGE); }
    const shownUrl = URL.createObjectURL(shown);
    return done(source, () => { URL.revokeObjectURL(shownUrl); release2(); }, shownUrl);
  };
  if (blob && typeof createImageBitmap === 'function' && await bitmapResizeHonored()) {
    const bitmap = await createImageBitmap(blob, { resizeWidth: plan.size.width, resizeHeight: plan.size.height, resizeQuality: 'high', imageOrientation: 'from-image' }).catch(() => null);
    /* Where the bitmap could not be made, the <img> path below has its own cap. A browser that ignores the resize was ruled out above, before it allocated anything. */
    if (bitmap && bitmapIsAsked(bitmap, plan.size)) return showing(bitmap, () => bitmap.close());
    bitmap?.close();
  }
  if (!fitsWithoutShrinking(natural)) { release(); throw new CropError(TOO_LARGE); }
  const canvas = document.createElement('canvas');
  canvas.width = plan.size.width;
  canvas.height = plan.size.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) { release(); throw new CropError(TOO_LARGE); }
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, plan.size.width, plan.size.height);
  return showing(canvas, () => {});
}

interface Opened { readonly source: CanvasImageSource; readonly close: () => void }

/** A one-frame file of a moving picture, opened as any picture is: as a bitmap, or an <img> where that fails. */
async function openFrame({ file, type }: SplitFrame): Promise<Opened> {
  const blob = new Blob([file as BlobPart], { type });
  const bitmap = await createImageBitmap(blob).catch(() => null);
  if (bitmap) return { source: bitmap, close: () => bitmap.close() };
  const url = URL.createObjectURL(blob);
  const img = await load(url, false);
  const close = () => URL.revokeObjectURL(url);
  if (!img) { close(); throw new Error('a frame could not be opened'); }
  return { source: img, close };
}

/** A canvas that is read back from, listed in `made` so that it can be given back. */
function surface(width: number, height: number, made: HTMLCanvasElement[]) {
  const canvas = document.createElement('canvas');
  made.push(canvas);
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('no 2d context');
  ctx.imageSmoothingQuality = 'high';
  return { canvas, ctx };
}

/** Empties each canvas now: Safari frees a dropped one late, and caps what all of them hold together. */
const giveBack = (canvases: readonly HTMLCanvasElement[]) => {
  for (const canvas of canvases) {
    canvas.width = 0;
    canvas.height = 0;
  }
};

/**
 * The first frame as a PNG's object URL, for a reader with motion reduced: drawn from the split's first frame, or, for a
 * picture kept still, what the browser itself draws of it (its first frame).
 */
async function firstFrame(motion: Motion, picture: Picture): Promise<string> {
  const size = motion.kind === 'moves' ? motion : picture;
  const made: HTMLCanvasElement[] = [];
  try {
    const { canvas, ctx } = surface(size.width, size.height, made);
    if (motion.kind === 'moves') {
      const frame = motion.frames[0]!;
      const opened = await openFrame(frame);
      try {
        ctx.drawImage(opened.source, frame.x, frame.y);
      } finally {
        opened.close();
      }
    } else {
      ctx.drawImage(picture.source, 0, 0, size.width, size.height);
    }
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve));
    if (!blob) throw new Error('no first frame');
    return URL.createObjectURL(blob);
  } finally {
    giveBack(made);
  }
}

/** The picture with what it does over time. Whatever fails here, the picture itself still loads. */
async function withMotion(picture: Picture, read: () => Promise<Motion | undefined>, by: 'size' | 'shape'): Promise<Picture> {
  let motion = await read().catch(() => undefined);
  if (!motion) return picture;
  if (motion.kind === 'still') return { ...picture, motion };
  const held: Motion = { kind: 'held', why: UNREADABLE };
  if (motion.kind === 'moves' && !fitsMotion(picture, motion, by)) motion = held;
  let still: string | null = null;
  try {
    still = await firstFrame(motion, picture);
  } catch {
    if (motion.kind === 'moves') {
      /* The split gave no first frame, so it will give no others: held, with what the browser draws of the picture. */
      motion = held;
      still = await firstFrame(motion, picture).catch(() => null);
    }
  }
  if (still === null) return { ...picture, motion };
  const url = still;
  return { ...picture, motion, stillUrl: url, release: () => { URL.revokeObjectURL(url); picture.release(); } };
}

/** A turn for the page: a message, which a browser does not slow in a hidden tab as it does a timer. */
const pause = () => new Promise<void>((resolve) => {
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = () => { port1.close(); resolve(); };
  port2.postMessage(null);
});

/** The side of the square a cut is read at for flashing. */
const CELLS = 24;

/** The browser's canvases and encoder, for one pass at a moving file; its canvases are listed in `made`. */
function stage(motion: Size, cut: Rect, out: Size, quality: number, made: HTMLCanvasElement[]): Stage<Opened> {
  const whole = surface(motion.width, motion.height, made);
  const cropped = surface(out.width, out.height, made);
  const cells = surface(CELLS, CELLS, made);
  return {
    open: openFrame,
    close: (image) => image.close(),
    draw: (image, x, y) => whole.ctx.drawImage(image.source, x, y),
    clear: ({ x, y, width, height }) => whole.ctx.clearRect(x, y, width, height),
    save: ({ x, y, width, height }) => {
      const kept = whole.ctx.getImageData(x, y, width, height);
      return () => whole.ctx.putImageData(kept, x, y);
    },
    cut: () => {
      cropped.ctx.clearRect(0, 0, out.width, out.height);
      cropped.ctx.drawImage(whole.canvas, cut.x, cut.y, cut.width, cut.height, 0, 0, out.width, out.height);
      return cropped.ctx.getImageData(0, 0, out.width, out.height);
    },
    cells: () => {
      cells.ctx.fillStyle = '#fff';
      cells.ctx.fillRect(0, 0, CELLS, CELLS);
      cells.ctx.drawImage(cropped.canvas, 0, 0, CELLS, CELLS);
      return cells.ctx.getImageData(0, 0, CELLS, CELLS).data;
    },
    encode: async ({ data, width, height }) => {
      const blob = await encodeWebpPixels(new ImageData(data as Uint8ClampedArray<ArrayBuffer>, width, height), { quality });
      return new Uint8Array(await blob.arrayBuffer());
    },
    pause,
  };
}

export const browserIo: PictureIo = {
  async loadFile(file) {
    const url = URL.createObjectURL(file);
    const picture = await open(url, false, file, NOT_A_PICTURE, () => URL.revokeObjectURL(url));
    return withMotion(picture, () => motionOfFile(file), 'size');
  },
  async loadUrl(url) {
    const picture = await open(url, true, null, STORED_UNREADABLE, () => {});
    return withMotion(picture, () => motionOfStored(url), 'shape');
  },
  async encodeMoving(motion, cut, out, quality, limit, onFrame) {
    if (motion.kind !== 'moves') throw new Error('nothing moves');
    const made: HTMLCanvasElement[] = [];
    try {
      const { file, flashes } = await encodeFrames(stage(motion, cut, out, quality, made), motion, out, limit, onFrame);
      return { file: file && new Blob([file as BlobPart], { type: 'image/webp' }), flashes };
    } finally {
      giveBack(made);
    }
  },
  async encode(picture, cut, out, quality) {
    const canvas = document.createElement('canvas');
    canvas.width = out.width;
    canvas.height = out.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new CropError('This browser cannot cut pictures.');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(picture.source, cut.x, cut.y, cut.width, cut.height, 0, 0, out.width, out.height);
    let native: Blob | null;
    try {
      native = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', quality));
    } catch {
      /* A canvas that holds a picture from another origin without permission refuses to be read back. */
      throw new CropError(STORED_UNREADABLE);
    }
    /* Safari gives a PNG for a WebP request; the WebAssembly encoder then writes the WebP. */
    try {
      return await webpFrom(native, () => encodeWebpWasm(canvas, out, { quality }));
    } catch {
      throw new CropError('This browser could not save the crop as a picture.');
    }
  },
  async encodeLossless(picture) {
    const canvas = document.createElement('canvas');
    canvas.width = picture.width;
    canvas.height = picture.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new CropError('This browser cannot cut pictures.');
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(picture.source, 0, 0, picture.width, picture.height);
    /* The canvas's own WebP is lossy; only the WebAssembly encoder keeps every pixel. */
    try {
      return await encodeWebpWasm(canvas, picture, { lossless: true });
    } catch {
      throw new CropError('This browser could not save the picture.');
    }
  },
};
