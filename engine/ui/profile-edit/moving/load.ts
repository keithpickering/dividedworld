/**
 * What of a chosen file, or of a stored avatar, moves (docs/plans/2027-01-01-moving-avatars-design.md, sections 3 and 5):
 * the bytes are read, split and planned. Nothing here throws at a picture: what cannot be moved is held, with why.
 */
import { movingOf } from '../../../rules/moving-avatar.ts';
import { planDecode } from '../decode.ts';
import type { Size } from '../frames.ts';
import { planMotion, type Motion } from './motion.ts';
import { splitMoving } from './split.ts';

/** planMotion's limit on a file; one over it is never read whole. */
const FILE_BYTES = 20_000_000;
/** Enough of a longer GIF to see that it has a second frame: more than a first frame of 4 million pixels takes. */
const PEEK = 8_000_000;
/** The most chunks of a PNG walked in looking for its `acTL`, which comes before its picture data. */
const CHUNKS = 1000;

export const UNREADABLE = (planMotion(0, { kind: 'broken' }) as { readonly why: string }).why;
const unreadable: Motion = { kind: 'held', why: UNREADABLE };

const text = (b: Uint8Array) => String.fromCharCode(...b);
/** Whether the first 12 bytes are those of a kind that can move: GIF, PNG or WebP. */
const canMove = (head: string) => head.startsWith('GIF8') || head.startsWith('\x89PNG') || (head.startsWith('RIFF') && head.endsWith('WEBP'));

const read = async (file: Blob) => new Uint8Array(await file.arrayBuffer());

async function pngMoves(file: Blob): Promise<boolean> {
  for (let at = 8, n = 0; n < CHUNKS; n++) {
    const chunk = await read(file.slice(at, at + 8));
    const type = text(chunk.subarray(4));
    if (type === 'acTL') return true;
    if (type === 'IDAT' || chunk.length < 8) return false;
    at += 12 + new DataView(chunk.buffer).getUint32(0);
  }
  return false;
}

/**
 * Whether a file too long to read moves. A WebP and a PNG say so ahead of their first frame, however long that is; a GIF
 * says it only by having a second one.
 */
async function movesUnread(file: Blob, head: string): Promise<boolean> {
  if (head.startsWith('RIFF')) {
    /* The extended header comes first, and its flags say whether it is animated. */
    const header = await read(file.slice(0, 21));
    return text(header.subarray(12, 16)) === 'VP8X' && (header[20]! & 0x02) !== 0;
  }
  if (head.startsWith('\x89PNG')) return pngMoves(file);
  return splitMoving(await read(file.slice(0, PEEK))).kind !== 'still';
}

/** What the player's own file does over time; held where its bytes cannot be read, since it was a picture to the browser. */
export const motionOfFile = (file: Blob): Promise<Motion> => plan(file).catch(() => unreadable);

async function plan(file: Blob): Promise<Motion> {
  /* A photograph is not read a second time. */
  const head = text(await read(file.slice(0, 12)));
  if (!canMove(head)) return { kind: 'still' };
  if (file.size <= FILE_BYTES) return planMotion(file.size, splitMoving(await read(file)));
  if (!(await movesUnread(file, head))) return { kind: 'still' };
  return planMotion(file.size, { kind: 'moves', width: 0, height: 0, frames: [] });
}

/** The moving file beside a stored still; undefined where the address says there is none. */
export async function motionOfStored(address: string, fetcher: (url: string) => Promise<Response> = (url) => fetch(url)): Promise<Motion | undefined> {
  const moving = movingOf(address);
  if (moving === null) return undefined;
  try {
    const answer = await fetcher(moving);
    if (!answer.ok) return unreadable;
    const bytes = new Uint8Array(await answer.arrayBuffer());
    const split = splitMoving(bytes);
    return split.kind === 'moves' ? planMotion(bytes.length, split) : unreadable;
  } catch {
    return unreadable;
  }
}

/**
 * Whether the frames split from a file are of the picture the browser opened, so a cut on one is a cut on the other. The
 * player's own file has to be the size the browser opened it at (which may be shrunk); a stored moving file is smaller
 * than its still and has only to be its shape. A browser that reads a file's size another way (a GIF whose first frame is
 * larger than its screen, a turned picture) does not fit.
 */
export function fitsMotion(picture: Size, motion: Size, by: 'size' | 'shape'): boolean {
  if (by === 'shape') return Math.abs(picture.height / picture.width - motion.height / motion.width) <= 0.02;
  const plan = planDecode(motion);
  return plan.kind === 'open' && Math.abs(plan.size.width - picture.width) <= 1 && Math.abs(plan.size.height - picture.height) <= 1;
}
