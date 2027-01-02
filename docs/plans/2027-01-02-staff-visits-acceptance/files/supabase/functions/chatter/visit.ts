// Stub: one persona's visit, start to end.
import type { Instance } from '../../../engine/rules/types.ts';
import type { Models } from '../../../engine/system/model.ts';
import type { PoolPick } from '../../../engine/system/pool.ts';
import type { Db } from '../_shared/rpc.ts';
import type { Context } from './core.ts';

export interface VisitInput {
  readonly db: Db; readonly models: Models; readonly instance: Instance; readonly context: Context;
  readonly staff: string; readonly session: { readonly id: number; readonly startsAt: string; readonly endsAt: string };
  readonly day: string; readonly clock: () => number; readonly room: () => boolean;
  readonly pick: PoolPick | null; readonly threadsLeft: number; readonly cardRoom: boolean;
  readonly publish?: (messages: readonly { topic: string; event: string; payload: unknown }[]) => void;
}
export interface VisitRecord {
  readonly staff: string; readonly session: number; readonly status: 'visited' | 'skipped' | 'rejected' | 'failed';
  readonly why?: string; readonly opened: readonly string[]; readonly reacted: number; readonly post?: string; readonly startedThread?: boolean;
}

export async function runVisit(_v: VisitInput): Promise<VisitRecord> {
  throw new Error('not built');
}
