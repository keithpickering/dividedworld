/**
 * The picture job's handler (index.ts serves it): the schedule calls it with the jobs key (the secret key named kayfabb_jobs, in apikey) and it answers at once that the run began (_shared/job.ts). The
 * work is core.ts; this is the edge: the environment, the database client, the models and the instance's sentence about its pictures. It reads nothing of Deno's: what it needs comes in as `deps`.
 *
 * Dark until the plan's last PR (the flag `picture-descriptions`): deployed, every call is answered 404 before anything is read.
 *
 * The database client repeats a read and every write but two: a second claim would spend a picture's try, and a second ledger row would count a call twice.
 */
import { runPictures } from './core.ts';
import { modelsUntil } from '../_shared/models/until.ts';
import { roomForACallIn } from '../_shared/models/index.ts';
import { OPEN } from '../_shared/pictures/open.ts';
import { chooseInstance } from '../_shared/instance.ts';
import { environment, fromTheService, json, notTheService } from '../_shared/serve.ts';
import { withDatabaseSettings } from '../_shared/settings.ts';
import { answerFirst, asJob, runBegan } from '../_shared/job.ts';
import { WORKER_LIFE_MS } from '../_shared/worker.ts';
import { WHERE } from '../_shared/where.ts';
import { DatabaseError } from '../_shared/rpc.ts';
import type { JobDeps } from '../_shared/handler.ts';
import { engineFlags, type Where } from '../../../engine/flags.ts';

/** When every call of a run has ended, from the worker's start: a few seconds before the platform ends it, so each call has its ledger row. */
const CALLS_END_MS = WORKER_LIFE_MS - 10_000;

const run = asJob('kayfabb-pictures', async (_request: Request, deps: JobDeps): Promise<Response> => {
  const began = runBegan(deps);
  try {
    const db = deps.db(environment(deps.env), { safeToRepeat: (fn) => fn !== 'record_model_call' && fn !== 'picture_claim' });
    const tuned = await withDatabaseSettings(chooseInstance(deps.env('KAYFABB_PROFILE')), db);
    return json(200, await runPictures({
      db, models: modelsUntil(began + CALLS_END_MS, deps, db, tuned.settings), fetch: deps.fetch, now: Date.now, settings: tuned.settings, about: tuned.system.picturesAre,
      // Opening the picture comes between the claim and the call, and may take all of OPEN.ms.
      room: () => roomForACallIn(CALLS_END_MS - OPEN.ms, Date.now, began),
    }));
  } catch (e) {
    // Only the kind of failure: a database's words can carry a row's values, and no address is ever logged.
    console.error('pictures failed', e instanceof DatabaseError ? `database ${e.code}` : e instanceof Error ? e.name : 'unknown');
    return json(500, { error: 'the pictures run failed; what it had claimed is taken again when the claim lapses' });
  }
});

/** The service's call is answered at once and the run follows; any other caller is refused. While the flag is dark there is nothing here. */
export const handle = async (request: Request, deps: JobDeps, where: Where = WHERE): Promise<Response> => {
  if (!engineFlags.lit('picture-descriptions', where)) return json(404, { error: 'not found' });
  const env = environment(deps.env);
  if (!fromTheService(request, env.jobs)) return notTheService(env.jobs, 'pictures are described by the service');
  return answerFirst(deps, () => run(request, deps));
};
