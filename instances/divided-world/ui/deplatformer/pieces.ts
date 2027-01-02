/**
 * Which part of the post each platform of Deplatformer wears, and the words that show in it (docs/plans/2027-01-01-deplatformer-plan.md, Task 5), read off the live row as it is laid out (../row-words.ts): the
 * words' box cut into columns about 190 px wide and rows 0.76 of a column tall, in reading order, a word whole in the piece its middle is in, and what another effect covers left out.
 */
import { areaOfRow, unturned, wordsBoxOf } from '../../../../engine/ui/cards/body.ts';
import { linesOf, sightOf, unplacedWords, UNREAD, wordsIn, type Word } from '../row-words.ts';

/** A part of the row in px, and the words that show in it. */
export interface Piece { readonly x: number; readonly y: number; readonly w: number; readonly h: number; readonly said: string }

/** A column's width, about, and a row's height to it, px: the bench's. */
const COLUMN = 190;
const TALL = 0.76;
/** The most a piece says where there is no layout to cut by: characters. */
const MOST = 88;
/** What a page that lays nothing out has no styles to say is unread: what is hidden from a screen reader by its mark or its class, and what an effect has marked unread. */
const UNSAID = `[aria-hidden="true"], .kb-visually-hidden, ${UNREAD}`;

export function piecesOf(row: HTMLElement): readonly Piece[] {
  /* Under a fold's swing the row is turned, and its rects are as it is drawn: it is read flat. */
  return unturned(row, () => {
    /* The row's own words' box, not one of a post inside its words. */
    const box = wordsBoxOf(areaOfRow(row) ?? row);
    const own = row.getBoundingClientRect();
    if (!box || own.width <= 0 || own.height <= 0 || typeof document.createRange().getClientRects !== 'function') return unplaced(box);
    return placed(row, box, own);
  });
}

function placed(row: HTMLElement, box: HTMLElement, own: DOMRect): Piece[] {
  const words = box.getBoundingClientRect();
  /* A box with no width is not shown, so nothing in it is said. */
  if (words.width <= 0) return [{ x: 0, y: 0, w: 0, h: 0, said: '' }];
  const cols = Math.max(1, Math.round(words.width / COLUMN));
  const w = words.width / cols, h = w * TALL;
  const rows = Math.max(1, Math.ceil(words.height / h));
  const x = words.left - own.left, y = words.top - own.top;
  const held: Word[][] = Array.from({ length: cols * rows }, () => []);
  for (const word of wordsIn(box, { left: words.left, top: words.top, wide: words.width, tall: rows * h }, sightOf(row))) held[Math.floor(word.y / h) * cols + Math.floor(word.x / w)]!.push(word);
  return held.map((its, n) => {
    const top = y + Math.floor(n / cols) * h;
    /* The last row of pieces may reach below the words' box, over what the row shows there, and stops where the row does, since the picture ends there. It is cut short and not moved up (the bench's way), which would
       show words of the row above that `said` does not have. */
    return { x: x + (n % cols) * w, y: top, w, h: Math.max(0, Math.min(h, own.height - top)), said: linesOf(its).join(' ') };
  });
}

/** With nothing laid out there is no grid: the words themselves are cut, as many to a piece as come to `MOST` characters, and a longer word by itself. */
function unplaced(box: HTMLElement | null): Piece[] {
  const said: string[] = [];
  let last: object | undefined;
  for (const { text, run } of box ? unplacedWords(box, UNSAID) : []) {
    const joined = said.length === 0 ? null : `${said[said.length - 1]}${run === last ? '' : ' '}${text}`;
    if (joined !== null && [...joined].length <= MOST) said[said.length - 1] = joined;
    else said.push(text);
    last = run;
  }
  return (said.length ? said : ['']).map((its) => ({ x: 0, y: 0, w: 0, h: 0, said: its }));
}
