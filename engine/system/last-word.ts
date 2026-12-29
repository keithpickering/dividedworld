/**
 * The last word (the summoned staff design, section 5; its plan, Task 3): whether a turn is a persona's last, of its visit or of its thread, so that it can be told and may say goodbye as itself. Pure: the caller
 * hands the clock in. Everything it reads is the persona's own visit and its turns, which are public play.
 */
import type { PoolSettings } from '../rules/types.ts';
import type { Pace } from './summons.ts';
import type { AwakeSession, PlannedTurn } from './turns.ts';

export type LastWord = 'visit' | 'thread';

/**
 * `visit` where this turn takes the visit's last (`session.spent` and `takenThisRun`, the turns the run has already written in this session), or where the visit can gain no more overtime and ends within the
 * persona's slowest pace of `now` (no later summons would be answered before it goes); else `thread` where it is the last this thread may have in the visit; else null. A session that says nothing of overtime
 * (an older database) is not taken to be out of it.
 */
export function lastWord(turn: PlannedTurn, session: AwakeSession, takenThisRun: number, rules: PoolSettings['turns'], pace: Pace, now: number): LastWord | null {
  if (session.spent + takenThisRun + 1 >= rules.perSession) return 'visit';
  if (session.overtimeLeft === 0 && Date.parse(session.endsAt) - now <= pace.most * 60_000) return 'visit';
  if ((session.spentByThread[turn.thread] ?? 0) + 1 >= rules.perThread) return 'thread';
  return null;
}
