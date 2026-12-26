/**
 * The settlement job's handler (index.ts serves it): pg_cron calls the Edge Function at the instance's settlement time with
 * the minute it fired (supabase/migrations/0004_schedule.sql). The work is core.ts; this is the
 * edge: the jobs key it accepts (the secret key named kayfabb_jobs, in apikey), the environment,
 * and an answer, at once, that the run began (_shared/job.ts). It reads nothing of Deno's: what it needs comes in as `deps` (_shared/handler.ts).
 */
import { ROSTER_DEADLINE_MS, runSettlement, type RosterRun, type RunOptions } from './core.ts';
import { chooseInstance } from '../_shared/instance.ts';
import { environment, fromTheService, json, notTheService } from '../_shared/serve.ts';
import { modelsUntil } from '../_shared/models/until.ts';
import { rosterCopyOf } from '../../../engine/system/roster.ts';
import type { JobDeps } from '../_shared/handler.ts';
import { answerFirst, asJob, onlyRun, runBegan, scheduledTime } from '../_shared/job.ts';

const run = asJob('kayfabb-settle', async (_request: Request, deps: JobDeps, until: string, choose: typeof chooseInstance = chooseInstance): Promise<Response> => {
  const begun = runBegan(deps);
  try {
    const db = deps.db(environment(deps.env));
    const instance = choose(deps.env('KAYFABB_PROFILE'));
    const settled = async (options: RunOptions): Promise<Response> => {
      const outcome = await runSettlement(db, instance, until, options);
      // Windows still waiting are settled by the next firing; said in the log, so a schedule that
      // never catches up is seen.
      if (outcome.status !== 'nothing to settle' && outcome.behind) console.warn('settle behind: windows wait for the next run', until, outcome.window.end);
      return json(200, outcome);
    };
    // The Roster Report's commentary (the staff-board threads plan, Task 7): the models are built as the meeting builds them, from the tiers the database holds, and only when an entry has something to report.
    // Its headings and stock heading are the instance's words (Task 8).
    const roster: RosterRun = { models: ({ settings }) => modelsUntil(begun + ROSTER_DEADLINE_MS, deps, db, settings), copy: rosterCopyOf(instance.system) };
    // Two runs settle each window once between them (apply_settlement), so a window never waits for another run; the report's paid call would be made by both, so a run beside another leaves the entries to it.
    return await onlyRun('kayfabb-settle', db, () => settled({ roster }), () => settled({}));
  } catch (e) {
    // The details go to the function's log; the run's result says only that it failed, and for which window.
    console.error('settle failed', until, e);
    return json(500, { error: 'the settlement failed; the window stays unsettled for the next run', until });
  }
});

/** The service's call is answered at once and the run follows; any other caller is refused. `choose` is the instance-choosing seam (a test hands it an instance of its own); deployed, it is the composition root's. */
export const handle = async (request: Request, deps: JobDeps, choose?: typeof chooseInstance): Promise<Response> => {
  const env = environment(deps.env);
  if (!fromTheService(request, env.jobs)) return notTheService(env.jobs, 'the settlement is run by the service');
  const until = await scheduledTime(request, 'until', "the window's end, as a time");
  if (until instanceof Response) return until;
  return answerFirst(deps, () => run(request, deps, until, choose));
};
