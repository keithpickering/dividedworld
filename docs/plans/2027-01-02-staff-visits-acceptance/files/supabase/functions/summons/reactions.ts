// Stub: the minute's run lands the staff reactions that are due.
import type { Instance } from '../../../engine/rules/types.ts';
import type { Db } from '../_shared/rpc.ts';
import type { Broadcast } from '../_shared/broadcast.ts';

export interface LandingOptions {
  readonly clock: () => number;
  readonly wait: (ms: number) => Promise<void>;
  readonly publish: (messages: readonly Broadcast[]) => void | Promise<unknown>;
}

export async function landReactions(_db: Db, _instance: Instance, _slot: string, _options: LandingOptions): Promise<{ landed: number; dropped: number }> {
  throw new Error('not built');
}
