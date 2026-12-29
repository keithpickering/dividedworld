/**
 * The job that keeps the pool's connections warm (0785_warm_reads.sql; docs/plans/2026-12-28-first-arrival-design.md, section 4), where the SQL suite cannot reach: a
 * procedure that commits, and what a connection holds. `keep_warm()` is called outside a transaction and another connection watches its two rounds; a ping is made on a
 * fresh connection and what it keeps, and what the next player's pages add, are read from the memory contexts (held.ts, the measure of 0028-cold-read-budget.ts).
 * Reads only the scratch database tools/test-sql.mjs made (scratchUrl refuses any other); run by tools/test-sql.mjs.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sql, session } from './psql-db.ts';
import { HELD, heldPair, keptBytes, type Held } from './held.ts';

const MB = 1024 * 1024;
/** The major version the budget was recorded on; the figures differ by major version (0028). */
const RECORDED_ON = 17;
/** What a connection keeps after one ping, in MB: the measurement on Postgres 17 rounded up to one decimal, plus 0.3 (0028's rule). */
const WARM_BUDGET_MB = 20.4;

/** An admin and another player, a mask each, a board with a thread of their posts, and one mask online, which decides by the clock which helpers a first call plans (0028). */
let made: { admin: string; player: string } | undefined;
function fixture(): { admin: string; player: string } {
  return (made ??= JSON.parse(sql(`
    do $fx$
    declare
      ad uuid := tests.account('warm-admin');
      pl uuid := tests.account('warm-player');
      c1 uuid := tests.character(ad, 'Warm Admin', 'alpha', now() - interval '60 days');
      c2 uuid := tests.character(pl, 'Warm Player', 'beta', now() - interval '60 days');
      bd uuid;
      t uuid;
    begin
      insert into admins (account) values (ad);
      insert into boards (slug, name) values ('warm', 'Warm') returning id into bd;
      insert into threads (board, title) values (bd, 'Warm thread') returning id into t;
      for i in 1 .. 20 loop
        perform tests.post((array[c1, c2])[1 + i % 2], t, 'Warm post ' || i, now() - interval '1 hour' + i * interval '1 minute');
      end loop;
      update presence set seen_at = now() - interval '1 day' where true;
      insert into presence (character, place_kind, place, board, place_since, online_since, seen_at) values (c2, 'thread', t, bd, now(), now(), now())
        on conflict (character) do update set place_kind = 'thread', place = excluded.place, board = excluded.board, seen_at = now();
      perform set_config('warm.ids', jsonb_build_object('admin', ad, 'player', pl)::text, false);
    end $fx$;
    select current_setting('warm.ids');`)) as { admin: string; player: string });
}

/** A ping as the Data API makes it: one transaction, as the service role. */
const PING = `begin; set local role service_role; select public.warm_reads() \\g /dev/null
  commit;`;

/** What a fresh connection keeps after each of `steps`, in bytes, step by step. */
function keptAfter(steps: string[]): number[] {
  const out = sql([HELD, ...steps.flatMap((s) => [s, HELD])].join('\n'));
  const readings = out.split(/\r?\n/).filter((l) => l.startsWith('{'));
  assert.equal(readings.length, steps.length + 1, `a reading is missing in: ${out}`);
  const held: Held[] = readings.map((l, i) => heldPair(`${l}\n${l}`)[0] ?? assert.fail(`no reading ${i}`));
  return steps.map((_, i) => keptBytes(held[i]!, held[i + 1]!));
}

test('after one ping, another player\'s boot() and index_page() make no new plan', () => {
  const { player } = fixture();
  const [ping, visit] = keptAfter([PING, `begin;
    select set_config('request.jwt.claims', '{"sub": "${player}", "role": "authenticated"}', true) \\g /dev/null
    set local role authenticated;
    select public.boot() \\g /dev/null
    select public.index_page() \\g /dev/null
    commit;`]);
  assert.ok(visit! < 0.2 * MB, `the visit added ${(visit! / MB).toFixed(3)} MB to a warmed connection (the ping kept ${(ping! / MB).toFixed(3)} MB): its pages were planned again`);
});

test('what a connection keeps after one ping is within its budget, and the budget is not far above it', () => {
  const major = Math.floor(Number(sql('show server_version_num')) / 10000);
  assert.equal(major, RECORDED_ON, `the budget was recorded on Postgres ${RECORDED_ON} and this is ${major}; the figures differ by major version`);
  fixture();
  const kept = keptAfter([PING])[0]! / MB;
  assert.ok(kept <= WARM_BUDGET_MB, `a ping kept ${kept.toFixed(3)} MB, over its budget of ${WARM_BUDGET_MB} MB`);
  assert.ok(WARM_BUDGET_MB - kept <= Math.max(WARM_BUDGET_MB / 10, 0.6), `a ping kept ${kept.toFixed(3)} MB, far under its budget of ${WARM_BUDGET_MB} MB; lower the budget`);
});

test('a ping leaves no account and no role on the connection once it has committed', () => {
  fixture();
  // Read after the commit, on the ping's own connection, which the Data API gives to the next visitor.
  const after = sql(`${PING}\n    select 'after:' || current_setting('role') || ':' || coalesce(current_setting('request.jwt.claims', true), '');`);
  assert.equal(after.split(/\r?\n/).at(-1), 'after:none:');
});

/** Sets `warmConnections` (null: no row), clears the queue and makes the job's heartbeat old. */
function arrange(warm: number | null): void {
  sql(`delete from settings where key = 'warmConnections';
    ${warm === null ? '' : `insert into settings (key, value) values ('warmConnections', '${warm}');`}
    delete from vault.decrypted_secrets where true;
    insert into vault.decrypted_secrets (name, decrypted_secret) values ('kayfabb_functions_url', 'https://fn.test'), ('kayfabb_jobs_key', 'jobs-key');
    delete from net.http_request_queue where true;
    insert into job_runs (job, last_ok_at) values ('kayfabb-warm-reads', '2020-01-01Z') on conflict (job) do update set last_ok_at = '2020-01-01Z';`);
}
const queued = (): number => Number(sql('select count(*) from net.http_request_queue'));
const recorded = (): boolean => sql(`select last_ok_at > now() - interval '1 minute' from job_runs where job = 'kayfabb-warm-reads'`) === 't';
const running = `state = 'active' and query = 'call public.keep_warm();' and datname = current_database()`;

/** Waits until the queue, read from this connection, holds something; answers the count and whether the call that queued it was still under way. */
async function firstRound(): Promise<{ count: number; during: boolean }> {
  const until = Date.now() + 15_000;
  for (;;) {
    const [count, during] = sql(`select count(*), exists (select 1 from pg_stat_activity where ${running}) from net.http_request_queue`).split('|');
    if (count !== '0') return { count: Number(count), during: during === 't' };
    assert.ok(Date.now() < until, 'no request was ever committed');
    await new Promise((r) => setTimeout(r, 25));
  }
}

test('keep_warm commits a round, waits, and commits the second, holding no lock in the wait', async () => {
  arrange(2);
  const s = session();
  try {
    // Five seconds, so that a loaded machine still sees the first round, and reads the locks, before the second.
    s.send(`set kayfabb.warm_gap_seconds = '5';`);
    const called = Date.now();
    s.send('call public.keep_warm();');
    const first = await firstRound();
    assert.deepEqual(first, { count: 2, during: true }, 'the first round is seen by another connection while the job still waits');
    assert.equal(sql(`select count(*) from pg_locks l join pg_stat_activity a using (pid) where ${running} and l.locktype <> 'virtualxid'`), '0', 'a lock is held through the wait');
    await s.done();
    const took = Date.now() - called;
    assert.equal(s.err, '');
    assert.equal(queued(), 4, 'two rounds of two');
    assert.ok(took >= 5_000, `the second round goes a whole gap after the run began, not ${took} ms`);
    assert.equal(recorded(), false, 'with pings sent, the job leaves the record to them');
  } finally {
    s.close();
  }
});

test('keep_warm canceled in the wait leaves the first round sent, and nothing else', async () => {
  arrange(2);
  const s = session();
  try {
    s.send(`set kayfabb.warm_gap_seconds = '20';`);
    s.send('call public.keep_warm();');
    await firstRound();
    assert.equal(sql(`select pg_cancel_backend(pid) from pg_stat_activity where ${running}`), 't');
    await s.done();
    assert.match(s.err, /canceling statement due to user request/);
    assert.equal(queued(), 2);
    assert.equal(recorded(), false);
  } finally {
    s.close();
  }
});

test('with no gap set, keep_warm waits 30 seconds between its rounds', async () => {
  arrange(2);
  // The length is read from the procedure, so that the suite does not wait it out; that it is waited is seen for two seconds.
  assert.match(sql(`select prosrc from pg_proc where oid = 'public.keep_warm()'::regprocedure`), /current_setting\('kayfabb\.warm_gap_seconds', true\), ''\)::double precision, 30\)/);
  const s = session();
  try {
    s.send('call public.keep_warm();');
    await firstRound();
    await new Promise((r) => setTimeout(r, 2_000));
    assert.equal(sql(`select wait_event from pg_stat_activity where ${running}`), 'PgSleep');
    assert.equal(queued(), 2);
    sql(`select pg_cancel_backend(pid) from pg_stat_activity where ${running}`);
    await s.done();
  } finally {
    s.close();
  }
});

test('with the setting at 0, or none, keep_warm sends nothing and records the run', () => {
  for (const warm of [0, null]) {
    arrange(warm);
    sql('call public.keep_warm();');
    assert.equal(queued(), 0, `warmConnections ${warm}`);
    assert.equal(recorded(), true, `warmConnections ${warm}: the run is recorded`);
  }
});
