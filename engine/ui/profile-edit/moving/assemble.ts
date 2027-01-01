/** Puts a moving avatar together from its cut frames, as the server will read it (engine/rules/moving-avatar.ts). */
import { join, le24, pictureChunks, riffChunk, webpFile } from './split.ts';

export interface Box { readonly x: number; readonly y: number; readonly width: number; readonly height: number }

/** The box holding every pixel that differs, from even x and y, which is all a frame's place can say; null where none does. */
export function changedBox(before: Uint8ClampedArray, after: Uint8ClampedArray, width: number, height: number): Box | null {
  let left = width;
  let top = height;
  let right = 0;
  let bottom = 0;
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i += 4) {
      if (before[i] === after[i] && before[i + 1] === after[i + 1] && before[i + 2] === after[i + 2] && before[i + 3] === after[i + 3]) continue;
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x + 1);
      bottom = Math.max(bottom, y + 1);
    }
  }
  if (!right) return null;
  left -= left % 2;
  top -= top % 2;
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** Each frame replaces what it covers. Only a still's picture and alpha are carried over, so its color profile is left behind. */
export function assembleMoving({ width, height, frames }: {
  readonly width: number; readonly height: number;
  readonly frames: readonly (Box & { readonly ms: number; readonly file: Uint8Array })[];
}): Uint8Array {
  let seeThrough = false;
  const chunks = frames.map(({ x, y, width: w, height: h, ms, file }) => {
    const { alpha, picture } = pictureChunks(file, 12, file.length);
    /* A lossless picture says in its header whether it uses alpha. */
    if (alpha || (picture?.kind === 'VP8L' && picture.data[4]! & 0x10)) seeThrough = true;
    const parts = alpha ? [riffChunk('ALPH', alpha)] : [];
    if (picture) parts.push(riffChunk(picture.kind, picture.data));
    const place = new Uint8Array([...le24(x / 2), ...le24(y / 2), ...le24(w - 1), ...le24(h - 1), ...le24(ms), 0x02]);
    return riffChunk('ANMF', join([place, ...parts]));
  });
  const header = new Uint8Array([seeThrough ? 0x12 : 0x02, 0, 0, 0, ...le24(width - 1), ...le24(height - 1)]);
  return webpFile([riffChunk('VP8X', header), riffChunk('ANIM', new Uint8Array(6)), ...chunks]);
}
