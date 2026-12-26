import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CLAIM_SECONDS, SOON_MS, answerSoon, asJob, onlyRun, scheduledTime } from './job.ts';
import type { Db } from './rpc.ts';
import { KEY, SLOT, fakeDeps, post } from './handler-test-kit.ts';

const answering = (status: number) => async () => new Response(JSON.stringify({ ran: true }), { status, headers: { 'Content-Type': 'application/json' } });
const recorded = (d: ReturnType<typeof fakeDeps>) => d.calls.filter((c) => c.fn === 'record_job_run');

test('asJob: a 200 records once with the job\'s name, through the service\'s database, and the answer is the handler\'s', async () => {
  const d = fakeDeps(() => null);
  const res = await asJob('kayfabb-settle', answering(200))(post({}), d.deps);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ran: true });
  assert.deepEqual(recorded(d), [{ fn: 'record_job_run', args: { job: 'kayfabb-settle' } }]);
  assert.equal(d.dbs.at(-1)!.env.secret, KEY);
});

for (const status of [400, 401, 500]) {
  test(`asJob: a ${status} is returned untouched and records nothing`, async () => {
    const d = fakeDeps(() => null);
    const res = await asJob('kayfabb-meet', answering(status))(post({}), d.deps);
    assert.equal(res.status, status);
    assert.deepEqual(await res.json(), { ran: true });
    assert.equal(recorded(d).length, 0);
  });
}

test('asJob: a record that throws turns a 200 into a 500 saying so, and logs the job without the error\'s secrets', async () => {
  const kit = fakeDeps(() => null);
  const failing = { rpc: async () => { throw new Error('database down'); } } as unknown as ReturnType<typeof kit.deps.db>;
  const d = { ...kit, deps: { ...kit.deps, db: () => failing } };
  const logged: unknown[][] = [];
  const original = console.error;
  console.error = (...a: unknown[]) => { logged.push(a); };
  try {
    const res = await asJob('kayfabb-write', answering(200))(post({}), d.deps);
    assert.equal(res.status, 500);
    assert.deepEqual(await res.json(), { error: 'the run finished but its heartbeat was not recorded' });
  } finally { console.error = original; }
  assert.deepEqual(logged, [['job health not recorded', 'kayfabb-write', 'database down']]);
});

test('asJob: a 200 to a caller without the jobs key (a player through staff\'s report door) is no heartbeat and records nothing', async () => {
  for (const key of [null, 'a-player-session-token']) {
    const d = fakeDeps(() => null);
    const res = await asJob('kayfabb-staff', answering(200))(post({}, key, 'http://fn.test/staff/report'), d.deps);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ran: true });
    assert.equal(recorded(d).length, 0);
  }
});

/** A database that answers the claim and the release as told, and writes down what it was asked. */
function claims(o: { free: boolean; release?: () => void }) {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const db: Db = { async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> { calls.push({ fn, args }); if (fn === 'release_job_run') o.release?.(); return (fn === 'claim_job_run' ? o.free : null) as T; } };
  return { db, calls };
}

test('onlyRun: the job is claimed for a worker\'s life, worked, and let go by the same claim; another run has a claim of its own', async () => {
  const c = claims({ free: true });
  for (let n = 0; n < 2; n++) assert.equal((await onlyRun('kayfabb-staff', c.db, async () => { c.calls.push({ fn: 'worked', args: {} }); return new Response(null, { status: 200 }); })).status, 200);
  assert.deepEqual(c.calls.map((x) => x.fn), ['claim_job_run', 'worked', 'release_job_run', 'claim_job_run', 'worked', 'release_job_run']);
  assert.deepEqual([c.calls[0]!.args.job, c.calls[0]!.args.seconds, CLAIM_SECONDS], ['kayfabb-staff', 150, 150]);
  assert.deepEqual(c.calls[2]!.args, { job: 'kayfabb-staff', claim: c.calls[0]!.args.claim });
  assert.notEqual(c.calls[3]!.args.claim, c.calls[0]!.args.claim);
});

test('onlyRun: a run that finds another does nothing, lets go of nothing, says so in the log, and is no heartbeat', async (t) => {
  const warned = t.mock.method(console, 'warn', () => {});
  const c = claims({ free: false });
  const res = await onlyRun('kayfabb-mail', c.db, async () => { throw new Error('worked beside another run'); });
  assert.equal(res.status, 409);
  assert.deepEqual(await res.json(), { error: 'another run has the job; what is due waits for the next' });
  assert.deepEqual(c.calls.map((x) => x.fn), ['claim_job_run']);
  assert.deepEqual(warned.mock.calls.map((x) => x.arguments), [['another run has the job', 'kayfabb-mail']]);
});

test('onlyRun: a run that fails lets go of its job and fails as itself, and a claim that cannot be let go costs the run nothing', async (t) => {
  const logged = t.mock.method(console, 'error', () => {});
  const failing = claims({ free: true });
  await assert.rejects(onlyRun('kayfabb-staff', failing.db, async () => { throw new Error('the run\'s own'); }), /the run's own/);
  assert.deepEqual(failing.calls.map((x) => x.fn), ['claim_job_run', 'release_job_run']);
  const stuck = claims({ free: true, release: () => { throw new Error('database down'); } });
  assert.equal((await onlyRun('kayfabb-staff', stuck.db, async () => new Response(null, { status: 200 }))).status, 200);
  assert.deepEqual(logged.mock.calls.map((x) => x.arguments), [['job claim not released', 'kayfabb-staff', 'database down']]);
});

test('answerSoon: a run that ends in time is answered with its own answer and leaves nothing for later; one that does not is answered at the bound, and is itself what goes on', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const later: (() => Promise<unknown>)[] = [];
  const deps = { after: (work: () => Promise<unknown>) => { later.push(work); } };
  const quick = new Response(null, { status: 200 });
  const cleared = t.mock.method(globalThis, 'clearTimeout');
  assert.equal(await answerSoon(deps, async () => quick), quick);
  assert.equal(later.length, 0);
  assert.equal(cleared.mock.callCount(), 1, 'and no timer, which would keep the worker up');

  let runs = 0;
  let end!: (r: Response) => void;
  const slow = answerSoon(deps, () => { runs += 1; return new Promise((resolve) => { end = resolve; }); });
  let answered: Response | undefined;
  void slow.then((r) => { answered = r; });
  t.mock.timers.tick(SOON_MS - 1);
  await new Promise((r) => { setImmediate(r); });
  assert.equal(answered, undefined, 'the run has its whole second');
  t.mock.timers.tick(1);
  assert.equal((await slow).status, 202);
  assert.equal(later.length, 1);
  const ended = new Response(null, { status: 200 });
  end(ended);
  assert.equal(await later[0]!(), ended, 'the runtime is kept alive for the run that began');
  assert.equal(runs, 1, 'and it is not begun again');
});

test('scheduledTime: the time as the schedule sent it, or a 400 naming the field for a body that holds none', async () => {
  assert.equal(await scheduledTime(post({ slot: SLOT }), 'slot', 'a time'), SLOT);
  for (const body of ['null', '{}', 'not json', '{"slot":5}', '{"slot":"soon"}']) {
    const refused = await scheduledTime(post(body), 'slot', 'a time');
    assert.ok(refused instanceof Response, body);
    assert.equal(refused.status, 400);
    assert.deepEqual(await refused.json(), { error: 'slot: a time' });
  }
});

test('onlyRun: where a part is safe beside another run, a run that finds one does that part and lets go of nothing', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const held = claims({ free: false });
  const only = async () => new Response(null, { status: 201 });
  const beside = async () => new Response(null, { status: 200 });
  assert.equal((await onlyRun('kayfabb-settle', held.db, only, beside)).status, 200);
  assert.deepEqual(held.calls.map((x) => x.fn), ['claim_job_run']);
  assert.equal((await onlyRun('kayfabb-settle', claims({ free: true }).db, only, beside)).status, 201);
});
