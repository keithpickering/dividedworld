/** Whether a turn is a persona's last word: not built. The plan's Task 3 writes it. */
import type { PoolSettings } from '../rules/types.ts';
import type { Pace } from './summons.ts';
import type { AwakeSession, PlannedTurn } from './turns.ts';

export type LastWord = 'visit' | 'thread';

export function lastWord(_turn: PlannedTurn, _session: AwakeSession, _takenThisRun: number, _rules: PoolSettings['turns'], _pace: Pace, _now: number): LastWord | null {
  throw new Error('not built');
}
