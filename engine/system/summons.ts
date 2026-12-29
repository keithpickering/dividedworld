/** When a persona answers a summons: not built. The plan's Task 2 writes it. */
import type { AwakeSession, OpenThread } from './turns.ts';

export interface Pace { readonly least: number; readonly most: number }

export const DEFAULT_PACE: Pace = { least: Number.NaN, most: Number.NaN };
export const FAILED_WAIT_MS: number = Number.NaN;

export function paceProblem(_pace: unknown): string | null {
  throw new Error('not built');
}

export function dueAt(_s: { staff: string; act: string; at: number; onlineSince: number; pace: Pace }): number {
  throw new Error('not built');
}

export function dueThreads(_open: readonly OpenThread[], _sessions: readonly AwakeSession[], _paceOf: (staff: string) => Pace, _now: number): OpenThread[] {
  throw new Error('not built');
}
