/**
 * The outbox function's handler (index.ts serves it): the database kicks it after each commit that queued something, and
 * the minute job calls it, both with the jobs key (the secret key named kayfabb_jobs, in apikey). It drains the outbox
 * through the broadcaster (_shared/outbox.ts) and records the run as the `kayfabb-outbox` heartbeat. What it needs comes in as `deps`.
 */
import { environment, fromTheService, json, notTheService } from '../_shared/serve.ts';
import { sendWaiting } from '../_shared/outbox.ts';
import type { JobDeps } from '../_shared/handler.ts';
import { answerSoon, asJob } from '../_shared/job.ts';

const run = asJob('kayfabb-outbox', async (_request: Request, deps: JobDeps): Promise<Response> => {
  try {
    const env = environment(deps.env);
    await sendWaiting(deps.db(env), deps.broadcaster({ url: env.url, key: env.secret, fetch: deps.fetch }).deliver);
    return json(200, { ok: true });
  } catch (e) {
    // The details go to the function's log; what waits stays, and the next kick or minute sends it.
    console.error('outbox drain failed', e);
    return json(500, { error: 'the outbox drain failed; what waits stays for the next' });
  }
});

/** The service's call is answered with the drain's end, or at the latest a second on, while the drain goes on; any other caller is refused. */
export const handle = async (request: Request, deps: JobDeps): Promise<Response> => {
  const env = environment(deps.env);
  if (!fromTheService(request, env.jobs)) return notTheService(env.jobs, 'the outbox is drained by the service');
  return answerSoon(deps, () => run(request, deps));
};
