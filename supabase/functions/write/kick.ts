/** The kick for one post's card texts: the act function runs it after its answer (act/index.ts), the same work as the sweep (handler.ts) with the same deadline. */
import type { Instance } from '../../../engine/rules/types.ts';
import { modelsUntil, type ModelSource } from '../_shared/models/until.ts';
import type { Db } from '../_shared/rpc.ts';
import { withDatabaseSettings } from '../_shared/settings.ts';
import { CONCURRENCY, WRITE_DEADLINE_MS, runWrites, type WriteCounts } from './core.ts';

export async function kickWrites(instance: Instance, db: Db, from: ModelSource, post: string): Promise<WriteCounts> {
  const begun = Date.now();
  const tuned = await withDatabaseSettings(instance, db);
  return runWrites(db, modelsUntil(begun + WRITE_DEADLINE_MS, from, db, tuned.settings), tuned, tuned.settings, CONCURRENCY, post);
}
