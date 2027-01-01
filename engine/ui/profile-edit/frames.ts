/**
 * The cropper's frame math, pure: where a frame may sit and how big it may be, and what is cut.
 *
 * A frame is four fractions of the picture it is cut from (the API's `Frame`). The portrait's is in
 * the player's own picture; the square's is in the portrait, which is how the server keeps them.
 * Pixel shapes follow from the picture's size, so the portrait's shape is a fact about the
 * picture's pixels and not about the fractions. The server holds the same limits (the avatar
 * function): a portrait from 256 to 512 wide and from 1 to 2 times as tall as it is wide, a square
 * of 256 by 256.
 */
import type { Frame } from '../data/api.ts';

export interface Size {
  readonly width: number;
  readonly height: number;
}

/** The least a frame may be, in each direction, as a fraction of its picture. */
export const MIN_FRACTION = 0.05;
/** A portrait is at most this many times as tall as it is wide, and at least as tall as wide. */
export const MOST_TALL = 2;
export const PORTRAIT_WIDTH = { least: 256, most: 512 } as const;
export const SQUARE_SIDE = 256;

const EPSILON = 1e-9;
/** Held back from the picture's far edge, as a fraction: the server adds a frame's place and side as exact decimals, and allows no rounding past 1. */
const HAIR = 1e-12;
/** The furthest along a frame of this side may start. */
const furthest = (side: number) => Math.max(0, 1 - side - HAIR);
const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));

/** The frame's size in pixels of the picture it is cut from. */
export const framePixels = (frame: Frame, within: Size): Size => ({ width: frame.w * within.width, height: frame.h * within.height });

/** How many times as tall as wide the frame is, in pixels. */
export function tallness(frame: Frame, within: Size): number {
  const p = framePixels(frame, within);
  return p.height / p.width;
}

/** Why a portrait cannot be cut at this frame, in words a player reads, or null when it can. */
export function portraitProblem(frame: Frame, picture: Size): string | null {
  const inside = frame.x >= -EPSILON && frame.y >= -EPSILON && frame.x + frame.w <= 1 + EPSILON && frame.y + frame.h <= 1 + EPSILON;
  if (!inside) return 'The frame has to stay inside the picture.';
  if (frame.w < MIN_FRACTION - EPSILON || frame.h < MIN_FRACTION - EPSILON) return 'The frame is too small to cut a portrait from.';
  const t = tallness(frame, picture);
  if (t > MOST_TALL + EPSILON) return 'A portrait can be at most twice as tall as it is wide. Make the frame wider or shorter.';
  if (t < 1 - EPSILON) return 'A portrait is at least as tall as it is wide. Make the frame taller or narrower.';
  return null;
}

/** The whole picture where its shape is allowed, the top 2:1 of one taller than that, the middle square of a wide one. */
export function defaultPortrait(picture: Size): Frame {
  const { width, height } = picture;
  if (height >= MOST_TALL * width) return { x: 0, y: 0, w: 1, h: (MOST_TALL * width) / height };
  if (height >= width) return { x: 0, y: 0, w: 1, h: 1 };
  const w = height / width;
  return { x: (1 - w) / 2, y: 0, w, h: 1 };
}

/** The square of a portrait of this size, at its top, where a face usually is: full width, square in pixels. */
export function defaultSquare(portrait: Size): Frame {
  return { x: 0, y: 0, w: 1, h: Math.min(1, portrait.width / portrait.height) };
}

/** The frame moved by a fraction of the picture each way, kept inside it. */
export function moveFrame(frame: Frame, dx: number, dy: number): Frame {
  return { ...frame, x: clamp(frame.x + dx, 0, furthest(frame.w)), y: clamp(frame.y + dy, 0, furthest(frame.h)) };
}

/** The square moved by a fraction of the picture each way, and where it is at its portrait's edge, the portrait moved by the rest, the square with it. So a square that fills its portrait moves the portrait. */
export function moveInside(portrait: Frame, square: Frame, dx: number, dy: number): { readonly portrait: Frame; readonly square: Frame } {
  const moved = moveFrame(square, dx / portrait.w, dy / portrait.h);
  return { square: moved, portrait: moveFrame(portrait, dx - (moved.x - square.x) * portrait.w, dy - (moved.y - square.y) * portrait.h) };
}

/** The frame scaled about its center, its shape kept, held inside the picture and above the least size. */
export function scaleFrame(frame: Frame, factor: number): Frame {
  const least = MIN_FRACTION / Math.min(frame.w, frame.h);
  const most = Math.min(1 / frame.w, 1 / frame.h);
  const k = Math.min(most, Math.max(least, factor));
  const w = Math.min(1, frame.w * k);
  const h = Math.min(1, frame.h * k);
  return {
    x: clamp(frame.x + frame.w / 2 - w / 2, 0, furthest(w)),
    y: clamp(frame.y + frame.h / 2 - h / 2, 0, furthest(h)),
    w,
    h,
  };
}

/** How near a square a drag of the corner is taken for one, as a fraction of the frame's width. */
const SNAP = 0.05;

interface Span { readonly low: number; readonly high: number }
interface Room { readonly width: Span; readonly height: Span }
const held = (n: number, span: Span) => clamp(n, span.low, span.high);

/** How wide and how tall, in the picture's pixels, a portrait may be whose top left corner is this frame's; null where no portrait fits. */
function portraitRoom(frame: Frame, picture: Size): Room | null {
  const most = (at: number) => (at === 0 ? 1 : 1 - at - HAIR);
  const least = { width: MIN_FRACTION * picture.width, height: MIN_FRACTION * picture.height };
  const room = { width: most(frame.x) * picture.width, height: most(frame.y) * picture.height };
  const width = { low: Math.max(least.width, least.height / MOST_TALL), high: Math.min(room.width, room.height) };
  const height = { low: Math.max(least.height, least.width), high: Math.min(room.height, MOST_TALL * room.width) };
  /* A frame already at its least size against the edge may be over by the hair. */
  const fits = (span: Span, side: number) => span.low <= span.high + EPSILON * side;
  return fits(width, picture.width) && fits(height, picture.height) ? { width, height } : null;
}

/** The sides with this width kept and the height as near to `height` as the allowed shapes let it be. */
const keepingWidth = (width: number, height: number, room: Room): Size => ({ width, height: held(height, { low: Math.max(width, room.height.low), high: Math.min(MOST_TALL * width, room.height.high) }) });
/** The sides with this height kept and the width as near to `width` as the allowed shapes let it be. */
const keepingHeight = (width: number, height: number, room: Room): Size => ({ height, width: held(width, { low: Math.max(height / MOST_TALL, room.width.low), high: Math.min(height, room.width.high) }) });

/** The frame at its own top left corner with sides of this many pixels; a square's are whole pixels where there is room, so that it is cut as one. */
function sized(frame: Frame, { width, height }: Size, room: Room, picture: Size): Frame {
  const whole = Math.round(width);
  const square = Math.abs(width - height) < EPSILON * width;
  const fits = whole >= Math.max(room.width.low, room.height.low) && whole <= Math.min(room.width.high, room.height.high);
  const [w, h] = square ? (fits ? [whole, whole] : [width, width]) : [width, height];
  return { ...frame, w: w / picture.width, h: h / picture.height };
}

/**
 * The portrait with its bottom right corner dragged to this place in the picture (in fractions, and
 * it may lie outside): the allowed corner nearest the pointer, its top left corner kept. Inside the
 * allowed shapes that is the pointer's own place; past a limit the frame stops, or follows along it.
 * Near a square it is exactly one. All of it is judged from where the pointer is, never from the
 * frame the last movement made, so no small movement is lost.
 */
export function dragCorner(frame: Frame, corner: { readonly x: number; readonly y: number }, picture: Size): Frame {
  const room = portraitRoom(frame, picture);
  if (!room) return frame;
  const to = { width: (corner.x - frame.x) * picture.width, height: (corner.y - frame.y) * picture.height };
  /* The allowed corners make a shape with straight sides, so the nearest to a pointer outside it is on one of them: the nearest on each, and the nearest of those. */
  const along = (slope: number): Size | null => {
    const span = { low: Math.max(room.width.low, room.height.low / slope), high: Math.min(room.width.high, room.height.high / slope) };
    if (span.low > span.high) return null;
    const width = held((to.width + slope * to.height) / (1 + slope * slope), span);
    return { width, height: slope * width };
  };
  const square = along(1);
  /* Past the picture's side edge the width is the edge's. Past its bottom the height is the pointer's own, so a picture a little taller than wide can be had whole again. */
  const wide = Math.min(to.width, room.width.high);
  if (square && Math.abs(to.height - wide) <= SNAP * wide) return sized(frame, square, room, picture);
  const nearest = [keepingWidth(held(to.width, room.width), to.height, room), keepingHeight(to.width, held(to.height, room.height), room), square, along(MOST_TALL)]
    .filter((c): c is Size => c !== null)
    .reduce((best, c) => (Math.hypot(c.width - to.width, c.height - to.height) < Math.hypot(best.width - to.width, best.height - to.height) ? c : best));
  return sized(frame, nearest, room, picture);
}

/** The portrait with one side changed by a fraction of the picture, its top left corner kept: the other side is left as it is, or taken along as far as the allowed shapes ask, and where there is no room the side stops. */
export function stepSide(frame: Frame, side: 'w' | 'h', by: number, picture: Size): Frame {
  const room = portraitRoom(frame, picture);
  if (!room) return frame;
  const now = framePixels(frame, picture);
  const sides = side === 'w'
    ? keepingWidth(held(now.width + by * picture.width, room.width), now.height, room)
    : keepingHeight(now.width, held(now.height + by * picture.height, room.height), room);
  return sized(frame, sides, room, picture);
}

/** The size a portrait is sent at: 256 to 512 wide, its shape kept, at most twice as tall as wide. */
export function outputSize(portrait: Size): Size {
  const width = clamp(Math.round(portrait.width), PORTRAIT_WIDTH.least, PORTRAIT_WIDTH.most);
  const height = clamp(Math.round((width * portrait.height) / portrait.width), width, MOST_TALL * width);
  return { width, height };
}

/** The frame as a rectangle of whole pixels in its picture. */
export function cutRect(frame: Frame, within: Size): { readonly x: number; readonly y: number; readonly width: number; readonly height: number } {
  return {
    x: Math.round(frame.x * within.width),
    y: Math.round(frame.y * within.height),
    width: Math.max(1, Math.round(frame.w * within.width)),
    height: Math.max(1, Math.round(frame.h * within.height)),
  };
}

/** A frame in the portrait (the square) as it lies in the picture the portrait was cut from. */
export function composeFrames(portrait: Frame, inside: Frame): Frame {
  return { x: portrait.x + inside.x * portrait.w, y: portrait.y + inside.y * portrait.h, w: inside.w * portrait.w, h: inside.h * portrait.h };
}

/** A square frame kept square in pixels after its portrait changed shape: its width kept where the portrait allows, then held inside. */
export function reshapeSquare(square: Frame, portrait: Size): Frame {
  const side = Math.min(square.w * portrait.width, portrait.width, portrait.height);
  const w = side / portrait.width;
  const h = side / portrait.height;
  return { x: clamp(square.x, 0, furthest(w)), y: clamp(square.y, 0, furthest(h)), w, h };
}
