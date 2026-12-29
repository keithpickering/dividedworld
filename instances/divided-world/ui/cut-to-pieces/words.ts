/**
 * Cut to Pieces by keys and buttons (docs/plans/2026-12-28-cut-to-pieces-plan.md, Task 1): the walk through the heap and over the spots as a state
 * machine, and every sentence it says. Pure: what shows on each piece is handed in.
 */
import { heapOf, kindOf, placed, putAt, sidesOf, solved, type Kept } from './puzzle.ts';

/** What shows on one piece, read off the post (Task 2 fills it). */
export interface Face { readonly reads: readonly string[]; readonly shows: readonly string[]; readonly covered: boolean; readonly panel: boolean }
export type Key = 'left' | 'right' | 'up' | 'down' | 'go' | 'back';
/** `at`: the piece the reader is on, or null before the first. `spot`: the spot it is held over, or null while it lies. */
export interface Walk { readonly at: number | null; readonly spot: number | null }
export const START: Walk = { at: null, spot: null };
export type Did = 'moved' | 'lifted' | 'back' | 'dropped' | 'clicked' | 'solved';

/** The order sides are always said in. */
const SIDES = ['top', 'right', 'bottom', 'left'] as const;
const NEIGHBOR = { top: 'Above', right: 'On the right', bottom: 'Below', left: 'On the left' } as const;
const KIND = { corner: 'Corner', edge: 'Edge', inner: 'Inner' } as const;
const STEPS = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] } as const;
const TOGETHER = 'The post is back together.';

const list = (words: readonly string[]) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);

/** Said once to a reader who opens the words, or focuses the puzzle, before the pieces lie in their heap. */
export const WAITING = 'Still being cut up. One moment.';

export function opening(kept: Kept): string {
  const kinds = kept.at.map((_, piece) => kindOf(kept, piece));
  const counts = ([['corner', 'corners'], ['edge', 'edges'], ['inner', 'inner']] as const).flatMap(([kind, many]) => {
    const n = kinds.filter((k) => k === kind).length;
    return n > 0 ? [`${n} ${many}`] : [];
  });
  const inPlace = placed(kept);
  const done = inPlace === 0 ? '' : ` ${inPlace} ${inPlace === 1 ? 'is' : 'are'} in place.`;
  return `This post is in ${kinds.length} pieces: ${list(counts)}, for ${kept.rows} rows of ${kept.cols}.${done} Press an arrow to go through them.`;
}

export function shapeOf(kept: Kept, piece: number): string {
  const sides = sidesOf(kept, piece);
  const parts = ([[0, 'flat', 'flat'], [1, 'tab', 'tabs'], [-1, 'hole', 'holes']] as const).flatMap(([cut, one, many]) => {
    const where = SIDES.filter((side) => sides[side].cut === cut);
    return where.length > 0 ? [`${where.length > 1 ? many : one} on the ${list(where)}`] : [];
  });
  const said = parts.join('; ');
  return `${KIND[kindOf(kept, piece)]} piece. ${said.charAt(0).toUpperCase()}${said.slice(1)}.`;
}

export function faceWords(face: Face): string {
  const parts: string[] = [];
  if (face.reads.length > 0) parts.push(`Reads: “${face.reads.join(' / ')}”.`);
  if (face.shows.length > 0) parts.push(`Shows ${list(face.shows)}.`);
  if (face.covered) parts.push('Something covers its words.');
  if (parts.length === 0) return face.panel ? 'Blank, in the color of the author’s panel.' : 'Blank.';
  return parts.join(' ');
}

export function spotWords(kept: Kept, spot: number, faces: readonly Face[]): string {
  const head = `Row ${Math.floor(spot / kept.cols) + 1}, column ${(spot % kept.cols) + 1}.`;
  if (kept.at[spot] === null) return `${head} Filled. ${faceWords(faces[spot]!)}`;
  const sides = sidesOf(kept, spot);
  const flats = SIDES.filter((side) => sides[side].cut === 0);
  const edge = flats.length > 0 ? [`Edge of the post on the ${list(flats)}.`] : [];
  const step = { top: -kept.cols, right: 1, bottom: kept.cols, left: -1 };
  /* A side that is not flat has a neighbor, and that neighbor's cut is the opposite of this spot's. */
  const beside = SIDES.filter((side) => sides[side].cut !== 0 && kept.at[spot + step[side]] === null)
    .flatMap((side) => [`${NEIGHBOR[side]}, a ${sides[side].cut === 1 ? 'hole' : 'tab'}.`, faceWords(faces[spot + step[side]]!)]);
  return [head, ...edge, ...(beside.length > 0 ? beside : ['Nothing beside it yet.'])].join(' ');
}

/** What going to a loose piece says: its place among the loose, its shape and its face. */
function pieceWords(kept: Kept, piece: number, faces: readonly Face[]): string {
  const heap = heapOf(kept);
  return `Piece ${heap.indexOf(piece) + 1} of ${heap.length}. ${shapeOf(kept, piece)} ${faceWords(faces[piece]!)}`;
}

export function press(kept: Kept, walk: Walk, key: Key, faces: readonly Face[]): { readonly kept: Kept; readonly walk: Walk; readonly said: string; readonly did: Did } {
  const answer = (did: Did, to: Walk, said: string, now: Kept = kept) => ({ kept: now, walk: to, said, did });
  if (solved(kept)) return answer('moved', walk, TOGETHER);
  const { at, spot } = walk;
  const heap = heapOf(kept);
  const goTo = (piece: number) => answer('moved', { at: piece, spot: null }, pieceWords(kept, piece, faces));
  /* On no piece yet, or on one that was dragged into place since. */
  const lies = at === null ? null : kept.at[at];
  if (at === null || !lies) return key === 'back' ? answer('moved', START, opening(kept)) : goTo(heap[0]!);

  if (spot === null) {
    if (key === 'back') return goTo(at);
    if (key === 'go') {
      /* The spot under the cell's middle, held inside the grid. */
      const under = (share: number, cells: number) => Math.min(cells - 1, Math.max(0, Math.floor(share * cells + 0.5)));
      const over = under(lies[1], kept.rows) * kept.cols + under(lies[0], kept.cols);
      return answer('lifted', { at, spot: over }, `Picked up. ${spotWords(kept, over, faces)}`);
    }
    const [across, down] = STEPS[key];
    if (across !== 0) return goTo(heap[(heap.indexOf(at) + across + heap.length) % heap.length]!);
    const kinds = [...new Set(heap.map((piece) => kindOf(kept, piece)))];
    const kind = kinds[(kinds.indexOf(kindOf(kept, at)) + down + kinds.length) % kinds.length];
    return goTo(heap.find((piece) => kindOf(kept, piece) === kind)!);
  }

  if (key === 'back') return answer('back', { at, spot: null }, `Put back. ${pieceWords(kept, at, faces)}`);
  if (key === 'go') {
    if (spot !== at) return answer('dropped', { at, spot: null }, `It does not fit, and drops back in the heap. ${pieceWords(kept, at, faces)}`);
    const now = putAt(kept, at, null);
    const left = heapOf(now);
    /* The piece after it has taken its number in the heap; past the end, the one before. */
    const next = left[heap.indexOf(at)] ?? left.at(-1);
    if (next === undefined) return answer('solved', START, `It clicks in. ${TOGETHER}`, now);
    return answer('clicked', { at: next, spot: null }, `It clicks in. ${pieceWords(now, next, faces)}`, now);
  }
  const col = (spot % kept.cols) + STEPS[key][0];
  const row = Math.floor(spot / kept.cols) + STEPS[key][1];
  if (col < 0 || col >= kept.cols || row < 0 || row >= kept.rows) return answer('moved', walk, 'That is the edge of the post.');
  const next = row * kept.cols + col;
  return answer('moved', { at, spot: next }, spotWords(kept, next, faces));
}
