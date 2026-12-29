/** What a reader has kept of a puzzle, and so whether they are to see it cut: asked by the door while the puzzle loads (Door.tsx) and by the puzzle (Cover.tsx), which must say the same. */
import { readerMemory, type ReaderMemory } from '../../../../engine/ui/cards/reader-memory.ts';
import type { CardPlay } from '../../../../engine/ui/cards/types.ts';
import { PIECES, parseKept, type Count, type Kept } from './puzzle.ts';

/** A moment's memory: nothing is had from it and nothing put in it reaches the reader's live puzzle. */
const FORGETS: ReaderMemory<Kept> = { get: () => null, set: () => {}, clear: () => {} };

export const countOf = (play: CardPlay): Count => PIECES.find((n) => n === (play.config as { pieces?: unknown }).pieces) ?? 12;

export const memoryOf = (play: CardPlay, forgets: boolean): ReaderMemory<Kept> => (forgets ? FORGETS : readerMemory(play.id, (raw) => parseKept(raw, countOf(play))));

/** Whether the cut is played: not on a puzzle already begun, nor with motion reduced, nor where the browser cannot say what shows. */
export const isCut = (had: Kept | null, reduced: boolean): boolean => !had && !reduced && typeof IntersectionObserver === 'function';
