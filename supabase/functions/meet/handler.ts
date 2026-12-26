/**
 * The meeting's handler: pg_cron calls the Edge Function (index.ts) at the instance's meetingCron with the minute it fired
 * (supabase/migrations/0047_meeting.sql). The work is core.ts; this is the edge: the jobs key it accepts
 * (kayfabb_jobs, in apikey), the environment, the model
 * adapters (supabase/functions/_shared/models/), the instance's server-only content (the calendar, _shared/server-content.ts) and an answer, at once, that the run began (_shared/job.ts). No secret is ever logged or returned:
 * the model key is read by the adapter from the environment accessor it is given and appears in no message. It reads nothing of
 * Deno's: what it needs comes in as `deps` (_shared/handler.ts), so the rehearsal runs it in Node.
 */
import { MEETING_DEADLINE_MS, runMeeting } from './core.ts';
import { RECAP_DEADLINE_MS } from './recaps.ts';
import { chooseInstance } from '../_shared/instance.ts';
import { serverContent } from '../_shared/server-content.ts';
import { environment, fromTheService, json, notTheService } from '../_shared/serve.ts';
import { modelsUntil } from '../_shared/models/until.ts';
import { withDatabaseSettings } from '../_shared/settings.ts';
import type { JobDeps } from '../_shared/handler.ts';
import { answerFirst, asJob, onlyRun, runBegan, scheduledTime } from '../_shared/job.ts';

const run = asJob('kayfabb-meet', async (_request: Request, deps: JobDeps, slot: string): Promise<Response> => {
  const begun = runBegan(deps);
  try {
    const db = deps.db(environment(deps.env));
    return await onlyRun('kayfabb-meet', db, async () => {
      const instance = chooseInstance(deps.env('KAYFABB_PROFILE'));
      // The tiers are the instance's `modelTiers` setting as the database holds it now; the model adapter names no model of its own.
      const { settings } = await withDatabaseSettings(instance, db);
      const outcome = await runMeeting(db, modelsUntil(begun + MEETING_DEADLINE_MS, deps, db, settings), instance, slot, Date.now, deps.fetch, serverContent(), modelsUntil(begun + RECAP_DEADLINE_MS, deps, db, settings));
      if (outcome.status === 'failed' || outcome.status === 'rejected') console.warn('meeting closed without effect', slot, outcome.status, outcome.error);
      return json(200, outcome);
    });
  } catch (e) {
    // The details go to the function's log; the run's result says only that it failed, and for which slot. runMeeting has closed the
    // row `failed` with the error (best effort) before it rethrew; only if that close failed too is the row left open, for the
    // next run of the slot to resume or the next slot to close failed.
    console.error('meet failed', slot, e instanceof Error ? e.message : 'unknown');
    return json(500, { error: 'the meeting failed and was closed as failed', slot });
  }
});

/** The service's call is answered at once and the run follows; any other caller is refused. */
export const handle = async (request: Request, deps: JobDeps): Promise<Response> => {
  const env = environment(deps.env);
  if (!fromTheService(request, env.jobs)) return notTheService(env.jobs, 'the meeting is run by the service');
  const slot = await scheduledTime(request, 'slot', 'the scheduled minute, as a time');
  if (slot instanceof Response) return slot;
  return answerFirst(deps, () => run(request, deps, slot));
};
