/**
 * What each piece of Cut to Pieces shows (docs/plans/2026-12-28-cut-to-pieces-plan.md, Task 2), read off the live row as it is laid out, for the words a reader solves it by (words.ts). A word goes whole to the piece its
 * middle is in (row-words.ts), a picture to each piece that shows 8 px of it either way, and what an effect covers is left out ("An obstacle blocks only what it sits on"; engine/ui/cards/judge.ts).
 */
import { unturned } from '../../../../engine/ui/cards/body.ts';
import { OVER_THE_SET } from '../row-copy.ts';
import { linesOf, sightOf, wordsIn, type Word } from '../row-words.ts';
import type { Face } from './words.ts';

interface How { readonly wide: number; readonly tall: number; readonly cols: number; readonly rows: number }

/** Where a picture's part is sampled under a cover: this many points each way, so half of them is a whole number. */
const GRID = 6;
/** The least of a picture a piece shows either way, px. */
const LEAST = 8;
const PICTURE = 'img, [role="img"], video, .kb-postbit-avatar, .kb-mini';
/** What holds the author's avatar: the panel's, or the ORIGIN box's byline. */
const AUTHOR = '.kb-postbit-avatar, .kb-origin-byline .kb-mini';
const POSTBIT = ':scope > .kb-postbit, :scope > .kb-postbit-system, :scope > .kb-act-postbit';
export function facesOf(row: HTMLElement, how: How): readonly Face[] {
  const faces = Array.from({ length: how.cols * how.rows }, () => ({ reads: [] as string[], shows: [] as string[], covered: false, panel: false }));
  if (typeof document.createRange().getClientRects !== 'function') return faces;
  unturned(row, () => {
    const origin = row.getBoundingClientRect();
    if (origin.width > 0 && origin.height > 0) read(row, origin, how, faces);
  });
  return faces;
}

function read(row: HTMLElement, origin: DOMRect, how: How, faces: { reads: string[]; shows: string[]; covered: boolean; panel: boolean }[]): void {
  const cell = { w: how.wide / how.cols, h: how.tall / how.rows };
  const sight = sightOf(row);
  const { undrawn, clipped, coverOf, behind } = sight;

  /* The words. */
  const held: Word[][] = faces.map(() => []);
  for (const word of wordsIn(row, { left: origin.left, top: origin.top, wide: how.wide, tall: how.tall }, sight)) {
    const piece = Math.floor(word.y / cell.h) * how.cols + Math.floor(word.x / cell.w);
    if (word.covered) faces[piece]!.covered = true;
    held[piece]!.push(word);
  }
  held.forEach((its, n) => { faces[n]!.reads = linesOf(its); });

  /* The pictures. */
  for (const el of row.querySelectorAll(PICTURE)) {
    const author = el.matches(AUTHOR) && el.closest('[data-kb-post-row]') === row;
    /* A picture in an avatar is the avatar's; a small avatar anywhere but the author's is decoration beside a name. */
    if (el.closest(OVER_THE_SET) || (!author && el.closest(`${AUTHOR}, [aria-hidden="true"]:not([data-kb-unread])`)) || (author && el.parentElement!.closest(AUTHOR)) || undrawn(el)) continue;
    const box = el.getBoundingClientRect();
    const seen = clipped(el, box);
    const name = author ? 'the author’s avatar' : el.getAttribute('aria-label') || el.getAttribute('alt') || 'a picture';
    const under = coverOf(el);
    faces.forEach((face, n) => {
      const col = n % how.cols, line = Math.floor(n / how.cols);
      const x0 = Math.max(seen.left - origin.left, col * cell.w), x1 = Math.min(seen.right - origin.left, (col + 1) * cell.w);
      const y0 = Math.max(seen.top - origin.top, line * cell.h), y1 = Math.min(seen.bottom - origin.top, (line + 1) * cell.h);
      if (x1 - x0 < LEAST || y1 - y0 < LEAST) return;
      let hits = 0;
      if (under) for (let i = 0; i < GRID; i++) for (let j = 0; j < GRID; j++) if (under(origin.left + x0 + ((x1 - x0) * (i + 0.5)) / GRID, origin.top + y0 + ((y1 - y0) * (j + 0.5)) / GRID)) hits++;
      if (behind(el) || hits * 2 >= GRID * GRID) { face.covered = true; return; }
      const third = <T>(share: number, names: readonly [T, T, T]) => names[Math.max(0, Math.min(2, Math.floor(share * 3)))]!;
      const v = third(((y0 + y1) / 2 - (box.top - origin.top)) / box.height, ['top', 'middle', 'bottom']);
      const u = third(((x0 + x1) / 2 - (box.left - origin.left)) / box.width, ['left', 'middle', 'right']);
      face.shows.push(`${v === 'middle' && u === 'middle' ? 'the middle' : `the ${v} ${u}`} of ${name}`);
    });
  }

  /* The panel. */
  const postbit = row.querySelector(POSTBIT)?.getBoundingClientRect();
  if (postbit) {
    faces.forEach((face, n) => {
      const x = origin.left + ((n % how.cols) + 0.5) * cell.w, y = origin.top + (Math.floor(n / how.cols) + 0.5) * cell.h;
      face.panel = x >= postbit.left && x < postbit.right && y >= postbit.top && y < postbit.bottom;
    });
  }
}
