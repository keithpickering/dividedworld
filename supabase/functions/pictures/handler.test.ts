import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handle as deployed } from './handler.ts';
import { KEY, fakeDeps, post, ran } from '../_shared/handler-test-kit.ts';
import { TransportError } from '../_shared/rpc.ts';

/** The handler with the run it leaves for after its answer (answers-first.test.ts holds the answer itself). */
const handle = ran(deployed);

const idle = (fn: string) => (fn === 'pictures_asked' ? [] : null);

test('pictures: while the flag is dark every caller gets a 404, and not even the environment is read', async () => {
  const d = fakeDeps(idle, { env: () => { throw new Error('the environment was read'); } });
  for (const key of [KEY, 'not-the-key', null]) assert.equal((await handle(post({}, key), d.deps, 'deployed')).status, 404);
  assert.equal(d.calls.length + d.dbs.length, 0);
});

test('pictures: a caller that is not the service is refused and nothing is read', async () => {
  const d = fakeDeps(idle);
  assert.equal((await handle(post({}, 'not-the-key'), d.deps, 'dev')).status, 401);
  assert.equal((await handle(post({}, null), d.deps, 'dev')).status, 401);
  assert.equal(d.calls.length, 0);
});

test('pictures: the service\'s run answers what it did and records itself as kayfabb-pictures; only the reads it can repeat are repeated', async () => {
  const d = fakeDeps(idle);
  const res = await handle(post({}), d.deps, 'dev');
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { status: 'done', read: 0, described: 0, same: 0, failed: 0 });
  assert.deepEqual(d.calls.at(-1), { fn: 'record_job_run', args: { job: 'kayfabb-pictures' } });
  const repeat = d.dbs[0]!.safeToRepeat!;
  assert.equal(repeat('record_model_call'), false);
  assert.equal(repeat('picture_claim'), false);
  assert.equal(repeat('picture_described'), true);
});

test('pictures: a run that fails answers 500 and records nothing', async () => {
  const d = fakeDeps(() => { throw new TransportError('pictures_asked: no answer'); });
  const res = await handle(post({}), d.deps, 'dev');
  assert.equal(res.status, 500);
  assert.equal(d.calls.some((c) => c.fn === 'record_job_run'), false);
});
