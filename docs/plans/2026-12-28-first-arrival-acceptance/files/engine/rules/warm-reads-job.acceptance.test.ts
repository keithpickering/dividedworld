/**
 * Acceptance tests for Task 3 of the first arrival: the job `kayfabb-warm-reads` as the engine lists it. Written from the Spec
 * before the code; the list is read loosely, so the file type-checks whether or not a job holds `dataApi` yet.
 *
 * Not decided by the Spec, so not asserted: how many jobs there are.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JOBS } from './jobs.ts';

type Listed = { name: string; fn: string | null; about: string; defaultGraceMinutes: number; dataApi?: unknown };
const jobs = JOBS as readonly Listed[];

test('JOBS lists kayfabb-warm-reads, frozen, as a job of the Data API', () => {
  const found = jobs.filter((j) => j.name === 'kayfabb-warm-reads');
  assert.equal(found.length, 1, 'the job is listed once');
  const job = found[0]!;
  assert.equal(job.fn, null);
  assert.equal(job.dataApi, true);
  assert.equal(job.defaultGraceMinutes, 10);
  assert.equal(job.about, 'Keeps the pages ready for the next visitor');
  assert.ok(Object.isFrozen(job), 'the entry is frozen');
});

test('no other job has dataApi [holds]', () => {
  assert.deepEqual(jobs.filter((j) => j.name !== 'kayfabb-warm-reads' && 'dataApi' in j).map((j) => j.name), []);
});

test('the names are in order [holds]', () => {
  assert.deepEqual(jobs.map((j) => j.name), jobs.map((j) => j.name).sort());
});
