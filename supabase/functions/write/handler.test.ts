import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handle } from './handler.ts';
import { AT_ONCE, CALLS_END_MS } from './core.ts';
import { afterTheAnswer } from '../_shared/after.ts';
import { KEY, TIERS, fakeDeps, post } from '../_shared/handler-test-kit.ts';

/** The edge's `after`, holding what it was handed: `done` ends when all of that work has. */
function edge() {
  const works: Promise<unknown>[] = [];
  return { works, after: (work: () => Promise<unknown>) => afterTheAnswer(work, { waitUntil: (p) => { works.push(p); } }), done: () => Promise.all(works) };
}

test('write: a caller that is not the service is refused, and nothing is built or read', async () => {
  const e = edge();
  const d = fakeDeps(() => null, { after: e.after });
  const res = await handle(post({}, 'not-the-key'), d.deps);
  assert.equal(res.status, 401);
  assert.deepEqual(await res.json(), { error: 'card texts are written by the service' });
  assert.equal((await handle(post({}, null), d.deps)).status, 401, 'no key at all is refused the same');
  assert.equal(e.works.length, 0, 'no work is left for after the answer');
  assert.equal(d.dbs.length + d.calls.length, 0);
});

test('write: the answer comes at once, however long the run takes: pg_net sends nothing else while a request of its batch is open', async () => {
  let release!: () => void;
  const held = new Promise<unknown[]>((resolve) => { release = () => resolve([]); });
  const e = edge();
  const d = fakeDeps((fn) => { if (fn === 'claim_card_writes') return held; throw new Error(`the fake database has no ${fn}`); }, { after: e.after });
  const res = await Promise.race([handle(post({}), d.deps), new Promise<null>((late) => { setTimeout(() => late(null), 500); })]);
  assert.ok(res, 'the request was held open for the run');
  assert.equal(res.status, 202);
  assert.deepEqual(await res.json(), { started: true });
  assert.ok(!d.calls.some((c) => c.fn === 'record_job_run'), 'a run that has not ended is no heartbeat');
  release();
  await e.done();
  assert.deepEqual(d.calls.filter((c) => c.fn === 'record_job_run').map((c) => c.args), [{ job: 'kayfabb-write' }], 'and the run that ended is one');
});

test('write: a good request claims on deps.db and builds its models from deps with the database\'s tiers', async () => {
  // A worker that has been up a while: its calls end by its own age, not by the request's.
  const age = 50_000;
  const begun = Date.now();
  const e = edge();
  const d = fakeDeps((fn) => {
    if (fn === 'claim_card_writes') return [];
    throw new Error(`the fake database has no ${fn}`);
  }, { after: e.after, workerAge: () => age });
  await handle(post({}), d.deps);
  await e.done();
  assert.equal(d.dbs.length, 2, "the run's client, then the heartbeat's");
  assert.equal(d.dbs[0]!.env.secret, KEY);
  assert.equal(d.dbs[0]!.safeToRepeat!('record_model_call'), false, 'the ledger\'s write is sent once');
  assert.equal(d.dbs[0]!.safeToRepeat!('finish_card_write'), true, 'a second finish writes nothing, so it may be sent again');
  assert.equal(d.built.length, 1);
  assert.equal(d.built[0]!.read, d.deps.env, 'the adapters read the environment they were handed');
  assert.deepEqual(d.built[0]!.options.tiers, TIERS);
  assert.equal(d.built[0]!.options.fetch, d.deps.fetch, 'the adapters call through deps.fetch');
  const { deadline } = d.built[0]!.options;
  assert.ok(deadline >= begun + CALLS_END_MS - age && deadline <= Date.now() + CALLS_END_MS - age, 'every call ends inside the worker\'s life, counted from its start and not from the request\'s');
  assert.ok(d.calls.some((c) => c.fn === 'claim_card_writes' && c.args.most === AT_ONCE && c.args.at_once === AT_ONCE), 'no more is claimed than are worked at once');
});

test('write: a run that fails is logged, records no heartbeat, and throws at nobody', async () => {
  const e = edge();
  const d = fakeDeps((fn) => { if (fn === 'claim_card_writes') throw new Error('the database is away'); return null; }, { after: e.after });
  const logged: unknown[][] = [];
  const was = console.error;
  console.error = (...a: unknown[]) => { logged.push(a); };
  try {
    assert.equal((await handle(post({}), d.deps)).status, 202);
    await e.done();
  } finally { console.error = was; }
  assert.deepEqual(logged, [['write failed', 'the database is away']]);
  assert.ok(!d.calls.some((c) => c.fn === 'record_job_run'), 'so the Jobs page sees the schedule stop');
});

test('write: a run in a worker with no time left for a piece claims nothing, by the age its deps say', async () => {
  const e = edge();
  const d = fakeDeps(() => [], { after: e.after, workerAge: () => CALLS_END_MS });
  await handle(post({}), d.deps);
  await e.done();
  assert.ok(!d.calls.some((c) => c.fn === 'claim_card_writes'));
});
