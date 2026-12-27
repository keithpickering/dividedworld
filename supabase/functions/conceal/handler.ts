/**
 * The concealer's handler (index.ts serves it): pg_cron calls the Edge Function in any minute that finds a request open (the job `kayfabb-conceal`) with the jobs key (the secret key named kayfabb_jobs, in apikey). The work is core.ts;
 * this is the edge: the environment, the service's database, and an answer, at once, that the run began (_shared/job.ts). The database side is `conceal_due(most)` and `record_layer(act, hidden, body)`.
 * It reads nothing of Deno's: what it needs comes in as `deps` (_shared/handler.ts), so the same handler runs in the rehearsal.
 */
import { runConceal } from './core.ts';
import type { ConcealDb, ConcealRow } from './core.ts';
import { environment, fromTheService, json, notTheService } from '../_shared/serve.ts';
import { answerFirst, asJob } from '../_shared/job.ts';
import type { JobDeps } from '../_shared/handler.ts';

/** The most Acts one run answers; the rest wait a minute. */
const MOST = 200;

const run = asJob('kayfabb-conceal', async (_request: Request, deps: JobDeps): Promise<Response> => {
  try {
    const db = deps.db(environment(deps.env));
    const concealDb: ConcealDb = {
      due: (most) => db.rpc<ConcealRow[]>('conceal_due', { most }),
      record: async (act, hidden, body) => { await db.rpc('record_layer', { act, hidden, body }); },
    };
    return json(200, await runConceal({ db: concealDb, most: MOST }));
  } catch (e) {
    // The details go to the function's log; the run's result says only that it failed. The Acts stay due for the next run.
    console.error('conceal failed', e instanceof Error ? e.message : 'unknown');
    return json(500, { error: 'the conceal run failed; the Acts stay due for the next run' });
  }
});

/** The service's call is answered at once and the run follows; any other caller is refused. */
export const handle = async (request: Request, deps: JobDeps): Promise<Response> => {
  const env = environment(deps.env);
  if (!fromTheService(request, env.jobs)) return notTheService(env.jobs, 'quotes are concealed by the service');
  return answerFirst(deps, () => run(request, deps));
};
