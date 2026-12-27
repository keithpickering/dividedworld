/**
 * The card-text writer's handler (index.ts serves it): the database calls it at the commit that queues a cast, and when a worker hands on
 * (kick_writer, supabase/migrations/0640_card_write_pieces.sql), and pg_cron calls it in any minute that finds something left: a job given back
 * once its wait is over, an edit's after its settle wait, the jobs whose claim ran out, and the row of a play that is over. The minute's own check
 * (card_writes_waiting, 0670) says what counts, so a kind of work added to a run is added there. The work is core.ts; this is the
 * edge: the jobs key it accepts (kayfabb_jobs, in apikey), the environment and the model adapters (supabase/functions/_shared/models/).
 *
 * It answers at once and writes afterwards (_shared/after.ts says why), so the answer says only that a run began. A run that fails is in this
 * function's log and records no heartbeat, which is what the Jobs page reads. No secret is ever logged or returned.
 *
 * The database client repeats a read, and every write of the queue (a second finish writes nothing, a second save of the same words or a second
 * release changes nothing more, a second pass only starts a worker that finds nothing, and a lost claim only waits out its lease);
 * the ledger's own write is sent once, since a repeat would be a second row for one call.
 */
import { AT_ONCE, CALLS_END_MS, runWrites } from './core.ts';
import { modelsUntil } from '../_shared/models/until.ts';
import { chooseInstance } from '../_shared/instance.ts';
import { environment, fromTheService, json, notTheService } from '../_shared/serve.ts';
import { withDatabaseSettings } from '../_shared/settings.ts';
import type { JobDeps } from '../_shared/handler.ts';
import { answerFirst, asJob, runBegan } from '../_shared/job.ts';

const run = asJob('kayfabb-write', async (_request: Request, deps: JobDeps): Promise<Response> => {
  // When every call of this run has ended, counted from the worker's start: the request may have reached a worker that is already old.
  const ends = runBegan(deps) + CALLS_END_MS;
  try {
    const db = deps.db(environment(deps.env), { safeToRepeat: (fn) => fn !== 'record_model_call' });
    const tuned = await withDatabaseSettings(chooseInstance(deps.env('KAYFABB_PROFILE')), db);
    const counts = await runWrites(db, modelsUntil(ends, deps, db, tuned.settings), tuned, tuned.settings, AT_ONCE, undefined, { age: deps.workerAge });
    return json(200, counts);
  } catch (e) {
    console.error('write failed', e instanceof Error ? e.message : 'unknown');
    return json(500, { error: 'the writing failed; claimed jobs are taken again when their claim runs out' });
  }
});

/** The service's call is answered at once and the run follows; any other caller is refused. */
export const handle = async (request: Request, deps: JobDeps): Promise<Response> => {
  const env = environment(deps.env);
  if (!fromTheService(request, env.jobs)) return notTheService(env.jobs, 'card texts are written by the service');
  return answerFirst(deps, () => run(request, deps));
};
