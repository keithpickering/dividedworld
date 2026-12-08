/**
 * Tune It Out's snow, as pixels (docs/plans/2026-11-27-season-two-cards-design.md, section 4.1): a few frames of gray noise, made once for the page and cycled by every set, so the
 * snow moves without a frame being made as it is drawn. Each is the size of a small picture (160 by 96) that the screen stretches, pixelated, over itself. Seeded, so the frames
 * are the same each time and a test can read them. Pure: no DOM.
 */

/** The size of a frame and how many there are. */
export const NOISE = { w: 160, h: 96, count: 6 } as const;

let made: readonly Uint8ClampedArray[] | null = null;

/** The frames, RGBA, opaque and gray; made the first time they are asked for and the same ones after. */
export function noiseFrames(): readonly Uint8ClampedArray[] {
  if (made) return made;
  let a = 0x5eed1e55;
  const random = (): number => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  made = Array.from({ length: NOISE.count }, () => {
    const frame = new Uint8ClampedArray(NOISE.w * NOISE.h * 4);
    for (let i = 0; i < frame.length; i += 4) {
      const v = Math.floor(random() * 256);
      frame[i] = v; frame[i + 1] = v; frame[i + 2] = v; frame[i + 3] = 255;
    }
    return frame;
  });
  return made;
}
