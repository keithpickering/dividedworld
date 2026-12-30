/**
 * The summons run's handler (index.ts serves it): pg_cron calls it by the minute while a summons waits, with the minute it fired (supabase/migrations/0810_summons.sql). The work is core.ts; this is the edge,
 * in the chatter's shape: the jobs key it accepts (kayfabb_jobs, in apikey), the environment, the model adapters (supabase/functions/_shared/models/) and an answer, at once, that the run began (_shared/job.ts).
 * It is the job's only run (`onlyRun`), so two minutes never answer one reply twice. No secret is ever logged or returned.
 *
 * The database client does not repeat a write after a failure that may have followed its commit (`safeToRepeat`): a turn, a note, a call record or a ledger row written twice is a second one of each, and a pass or an attempt
 * recorded twice counts as two, which ends a reply's wait. A read is repeated; a write is thrown, and the next run finds what was written.
 */
import { POOL_DEADLINE_MS, runSummons } from './core.ts';
import { chooseInstance } from '../_shared/instance.ts';
import { environment, fromTheService, json, notTheService } from '../_shared/serve.ts';
import { modelsUntil } from '../_shared/models/until.ts';
import { withDatabaseSettings } from '../_shared/settings.ts';
import type { JobDeps } from '../_shared/handler.ts';
import { answerFirst, asJob, onlyRun, runBegan, scheduledTime } from '../_shared/job.ts';

/** The calls that write: not sent again after an answer that may have been lost on the way back. */
const WRITES = new Set(['write_staff_turn', 'record_turn_attempt', 'write_staff_note', 'record_staff_call', 'record_model_call', 'pass_summons']);

const run = asJob('kayfabb-summons', async (_request: Request, deps: JobDeps, slot: string, choose: typeof chooseInstance = chooseInstance): Promise<Response> => {
  const begun = runBegan(deps);
  try {
    const db = deps.db(environment(deps.env), { safeToRepeat: (fn) => !WRITES.has(fn) });
    return await onlyRun('kayfabb-summons', db, async () => {
      const instance = choose(deps.env('KAYFABB_PROFILE'));
      // The tiers are the instance's `modelTiers` setting as the database holds it now; the model adapter names no model of its own.
      const { settings } = await withDatabaseSettings(instance, db);
      const env = environment(deps.env);
      // The broadcaster is built only where there is something to send.
      const outcome = await runSummons(db, modelsUntil(begun + POOL_DEADLINE_MS, deps, db, settings), instance, slot, Date.now, begun,
        (messages) => deps.broadcaster({ url: env.url, key: env.secret, fetch: deps.fetch }).send(messages));
      if (outcome.status === 'ok') {
        const unanswered = outcome.turns.filter((t) => t.status !== 'taken' && t.status !== 'passed');
        if (unanswered.length) console.warn('summons turns that wrote nothing', slot, JSON.stringify(unanswered.map((t) => ({ staff: t.staff, thread: t.thread, status: t.status, why: t.why }))));
      }
      return json(200, outcome);
    });
  } catch (e) {
    // The details go to the function's log; the run's result says only that it failed, and for which slot.
    console.error('summons failed', slot, e instanceof Error ? e.message : 'unknown');
    return json(500, { error: 'the summons run failed', slot });
  }
});

/** The service's call is answered at once and the run follows; any other caller is refused. `choose` is the instance-choosing seam (a test hands it an instance of its own); deployed, it is the composition root's. */
export const handle = async (request: Request, deps: JobDeps, choose?: typeof chooseInstance): Promise<Response> => {
  const env = environment(deps.env);
  if (!fromTheService(request, env.jobs)) return notTheService(env.jobs, 'summonses are answered by the service');
  const slot = await scheduledTime(request, 'slot', 'the scheduled minute, as a time');
  if (slot instanceof Response) return slot;
  return answerFirst(deps, () => run(request, deps, slot, choose));
};
