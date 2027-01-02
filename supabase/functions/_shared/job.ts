/**
 * A scheduled function's heartbeat (docs/plans/2026-11-20-job-health-design.md, section 1). `asJob` wraps a job's run: when the
 * run answers 200 it records the run with SQL's `record_job_run(job)`, so the Jobs page can tell a job that runs from one that
 * stopped. Any other answer (a refusal, a bad request, a failed run) is returned untouched and records nothing: a run that did
 * not finish is not a heartbeat. A heartbeat that cannot be written turns the 200 into a 500, so a run whose record is lost
 * never reads as healthy; the work it did stays done. Only a call carrying the jobs
 * key (the schedule's) is recorded.
 *
 * The database's request never waits for the run (#2682): pg_net sends its requests in batches and starts no other until every one in the batch has been answered,
 * so a request held open holds up every live update, alert and job of the instance. A handler checks the key and reads the body, answers through `answerFirst`
 * (or `answerSoon`), and the run goes on after it. A run that fails, or whose worker the platform ends, is told by its missing heartbeat alone.
 */
import type { JobName } from '../../../engine/rules/jobs.ts';
import type { Db } from './rpc.ts';
import { environment, fromTheService, json } from './serve.ts';
import type { JobDeps } from './handler.ts';
import { WORKER_LIFE_MS } from './worker.ts';

/** `kayfabb-pictures` is named here until its `JOBS` entry arrives with its schedule (docs/plans/2027-01-01-picture-descriptions-plan.md, Task 5). `rest` is what a run takes past the two every one takes (the scheduled time, and a test's seam for the instance), handed on unchanged. */
export function asJob<R extends unknown[] = []>(job: JobName | 'kayfabb-pictures', handle: (request: Request, deps: JobDeps, ...rest: R) => Promise<Response>): (request: Request, deps: JobDeps, ...rest: R) => Promise<Response> {
  return async (request, deps, ...rest) => {
    const response = await handle(request, deps, ...rest);
    if (response.status !== 200) return response;
    // Only the schedule's own call is a heartbeat. Each handler refuses any other caller, or answers it elsewhere (staff's doors), before its run; one that let a
    // player's call through would prove nothing about pg_cron, the Vault or the jobs key, so it must never make a stopped job read running.
    const env = environment(deps.env);
    if (!fromTheService(request, env.jobs)) return response;
    try {
      await deps.db(env).rpc('record_job_run', { job });
    } catch (e) {
      // The details go to the function's log (no key is ever in an error); the answer says only that the record is missing.
      console.error('job health not recorded', job, e instanceof Error ? e.message : 'unknown');
      return json(500, { error: 'the run finished but its heartbeat was not recorded' });
    }
    return response;
  };
}

const started = (): Response => json(202, { started: true });

/** Answers now and runs `run` once the answer has gone. What `run` needs of the request's body is read before this: a body may not outlive its answer. */
export function answerFirst(deps: Pick<JobDeps, 'after'>, run: () => Promise<Response>): Response {
  deps.after(run);
  return started();
}

/** How long `answerSoon` waits for a run. */
export const SOON_MS = 1_000;

/** Runs `run` and answers with what it came to where it ends within `SOON_MS`; otherwise answers that it started, and the run goes on. For a run that is nearly always over at once and whose answer says so (the outbox's). */
export async function answerSoon(deps: Pick<JobDeps, 'after'>, run: () => Promise<Response>): Promise<Response> {
  const running = run();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), SOON_MS); });
  const answer = await Promise.race([running, late]).finally(() => clearTimeout(timer));
  return answer ?? answerFirst(deps, () => running);
}

/** The time the schedule sent in `field`, or the 400 for a body without one: a run is refused rather than its time guessed. */
export async function scheduledTime(request: Request, field: 'slot' | 'until', what: string): Promise<string | Response> {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const time = body?.[field];
  return typeof time !== 'string' || Number.isNaN(Date.parse(time)) ? json(400, { error: `${field}: ${what}` }) : time;
}

/**
 * When a run's time began: its worker's start, since the platform ends the worker a fixed time after that, and a request may reach one that has already served others (worker.ts). A deadline counted from here has passed before
 * the worker is ended, so each paid call has its ledger row (#2610).
 */
export const runBegan = (deps: Pick<JobDeps, 'workerAge'>): number => Date.now() - deps.workerAge();

/** How long a run holds its job: a worker's whole life, so a run that died gives way and one still alive has stopped starting anything. */
export const CLAIM_SECONDS = WORKER_LIFE_MS / 1000;

/**
 * Runs `run` as the job's only run (claim_job_run, supabase/migrations/0650_job_claims.sql), for a job whose work is not all claimed piece by piece: a schedule may start a run while another is going. A run that finds another does nothing and is no
 * heartbeat, and what is due waits for the next; or it does `beside`, the part that is safe beside another run and must not wait. A claim that cannot be let go lapses.
 * On a project with no settings yet no job can be claimed (0880), so a run called there by hand is answered the same way.
 */
export async function onlyRun(job: JobName, db: Db, run: () => Promise<Response>, beside?: () => Promise<Response>): Promise<Response> {
  const claim = crypto.randomUUID();
  if (!(await db.rpc<boolean>('claim_job_run', { job, claim, seconds: CLAIM_SECONDS }))) {
    console.warn('another run has the job', job);
    if (beside) return beside();
    return json(409, { error: 'another run has the job; what is due waits for the next' });
  }
  try {
    return await run();
  } finally {
    await db.rpc('release_job_run', { job, claim }).catch((e: unknown) => console.error('job claim not released', job, e instanceof Error ? e.message : 'unknown'));
  }
}
