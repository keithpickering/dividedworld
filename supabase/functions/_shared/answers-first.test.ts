/**
 * Every function the database calls answers it within a short bound, whatever its run does (#2682). pg_net sends its requests in batches and starts no
 * other until each in the batch has been answered or has timed out, so one request held open for a run holds up every live update, alert and job.
 *
 * The one list is the engine's JOBS: tools/check-edge-functions.mjs (E3, E7) fails the build on a scheduled function it does not name, and the first test
 * here does the same for a function a migration calls in any other way (a kick). So a function added later falls under this by itself, with no line here.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JOBS } from '../../../engine/rules/jobs.ts';
import type { Db } from './rpc.ts';
import type { JobDeps } from './handler.ts';
import { afterTheAnswer } from './after.ts';
import { SLOT, fakeDeps, post } from './handler-test-kit.ts';

type Handle = (request: Request, deps: JobDeps) => Promise<Response>;
const CALLED = JOBS.flatMap((j) => (j.fn === null ? [] : [{ job: j.name, fn: j.fn as string }]));
const handlerOf = async (fn: string) => (await import(`../${fn}/handler.ts`)).handle as Handle;
/** Longer than any function may take to answer, and far shorter than any run a provider holds up. */
const BOUND_MS = 2_000;
/** What any of the schedules sends: each function reads its own part. */
const asked = () => post({ slot: SLOT, until: SLOT });

/** The answer to a run that never ends, or null where the request was still open at the bound; and whether the run had reached the database. */
async function answerToARunThatNeverEnds(handle: Handle): Promise<{ answer: Response | null; reached: boolean }> {
  let reached = false;
  const db: Db = { rpc: () => { reached = true; return new Promise<never>(() => {}); } };
  const d = fakeDeps(() => null, {
    db: () => db,
    after: (work) => afterTheAnswer(work),
    broadcaster: (() => ({ deliver: () => new Promise(() => {}) })) as unknown as JobDeps['broadcaster'],
    mailer: () => ({ send: () => new Promise(() => {}) }),
    authAdmin: () => ({ setBan: () => new Promise(() => {}), clearBan: () => new Promise(() => {}), address: () => new Promise(() => {}) }),
  });
  let timer!: ReturnType<typeof setTimeout>;
  const late = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), BOUND_MS); });
  const answer = await Promise.race([handle(asked(), d.deps), late]);
  clearTimeout(timer);
  // The work after an answer begins on a later turn.
  await new Promise((resolve) => { setTimeout(resolve, 20); });
  return { answer, reached };
}

test('every function a migration calls is in the engine\'s job list, so each is held below', () => {
  const dir = new URL('../../migrations/', import.meta.url);
  const named = new Set<string>();
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.sql'))) {
    const sql = fs.readFileSync(new URL(file, dir), 'utf8').replace(/--.*$/gm, '');
    for (const m of sql.matchAll(/\/functions\/v1\/([\w-]+)/g)) named.add(m[1]!);
  }
  assert.deepEqual([...named].sort(), CALLED.map((c) => c.fn).sort());
});

for (const { job, fn } of CALLED) {
  test(`${fn}: a run that never ends is still answered, and does begin`, async () => {
    const { answer, reached } = await answerToARunThatNeverEnds(await handlerOf(fn));
    assert.ok(answer, `${fn} held the database's request open for its run`);
    assert.equal(answer.status, 202);
    assert.deepEqual(await answer.json(), { started: true });
    assert.ok(reached, 'the run never began');
  });

  test(`${fn}: a run that fails records no heartbeat, so the Jobs page reads ${job} late, and it throws at nobody`, async (t) => {
    t.mock.method(console, 'error', () => {});
    const works: Promise<unknown>[] = [];
    const d = fakeDeps(() => null, { after: (work) => afterTheAnswer(work, { waitUntil: (p) => { works.push(p); } }), broadcaster: (() => ({ deliver: async () => 'sent' })) as unknown as JobDeps['broadcaster'], authAdmin: () => ({}) as ReturnType<JobDeps['authAdmin']> });
    const asks: string[] = [];
    const deps: JobDeps = { ...d.deps, db: () => ({ rpc: async (name: string) => { asks.push(name); if (name !== 'record_job_run') throw new Error('the database is away'); return null as never; } }) };
    await (await handlerOf(fn))(asked(), deps);
    await Promise.all(works);
    assert.ok(asks.length > 0, 'the run never began');
    assert.ok(!asks.includes('record_job_run'), asks.join(', '));
  });
}

test('poison: a handler that awaits its run is caught holding the request', async () => {
  const awaits: Handle = async (_request, deps) => { await deps.db({} as never).rpc('due', {}); return new Response(null, { status: 200 }); };
  assert.deepEqual(await answerToARunThatNeverEnds(awaits), { answer: null, reached: true });
});
