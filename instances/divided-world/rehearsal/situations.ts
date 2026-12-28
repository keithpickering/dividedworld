/** Stub for the acceptance tests (Task 2): no saved meeting and no facts. */
import type { BoardFacts, Situation } from '../../../engine/rehearsal/situation.ts';

export const situations: readonly Situation[] = [];
export const boardFacts: BoardFacts = { machine: [], conferred: [], careers: {}, pitchBoards: [] };
