// The outbox job is one of the jobs the engine knows (docs/plans/2026-12-13-outbox-kick-plan.md, Task 2): seventeen now, in name order (kayfabb-requests joined them: docs/plans/2026-12-24-one-press-plan.md, Task 1; kayfabb-log-check: #2735; kayfabb-warm-reads: docs/plans/2026-12-28-first-arrival-plan.md, Task 3; kayfabb-summons: docs/plans/2026-12-29-summoned-staff-plan.md, Task 2; and kayfabb-pictures: docs/plans/2027-01-01-picture-descriptions-plan.md, Task 5),
// and the new one posts to the `outbox` Edge Function.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JOBS } from './jobs.ts';

test('JOBS holds seventeen jobs in name order', () => {
  assert.equal(JOBS.length, 17);
  assert.deepEqual(JOBS.map((j) => j.name), [...JOBS.map((j) => j.name)].sort());
});

test('the job named kayfabb-outbox runs the outbox function', () => {
  const outbox = JOBS.find((j) => (j.name as string) === 'kayfabb-outbox');
  assert.ok(outbox, 'the job is listed');
  assert.equal(outbox.fn, 'outbox');
  assert.ok(Object.isFrozen(outbox));
});

test('[holds] the eleven jobs it had are still listed', () => {
  const names: string[] = JOBS.map((j) => j.name);
  for (const name of ['kayfabb-chatter', 'kayfabb-conceal', 'kayfabb-mail', 'kayfabb-meet', 'kayfabb-search-rebuild', 'kayfabb-settle', 'kayfabb-staff', 'kayfabb-system-tick', 'kayfabb-trade-expiry', 'kayfabb-view-counts', 'kayfabb-write']) {
    assert.ok(names.includes(name), name);
  }
});
