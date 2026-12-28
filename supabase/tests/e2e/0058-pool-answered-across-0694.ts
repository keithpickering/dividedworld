/**
 * 0694_quotes_wait.sql on an instance that already holds answers and quotes, with players and staff writing as it lands (docs/plans/2026-12-28-staff-quotes-plan.md, Task 4). On a database built from the migrations
 * before 0694: a reply that quotes two personas, answered by one, and others. The migration is then applied as a deploy applies it, held where a test needs a write to meet it.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { databaseBefore } from './psql-db.ts';

const root = path.resolve(import.meta.dirname, '../../..');
const psqlOn = (url: string, text: string) =>
  execFileSync('psql', ['-v', 'ON_ERROR_STOP=1', '-qtAX', url, '-f', '-'], { input: text, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 }).trim();

/** Personas `aq-one` and `aq-two` with a session each and a post in one thread, and a player's replies quoting them, each with a name it is looked up by. */
const SEED = `
  create table public.aq (name text primary key, act uuid not null);
  create function public.aq_q(k text) returns text language sql as $f$ select format('[quote=%s]%s[/quote]', a.id, a.payload ->> 'body') from public.aq s join acts a on a.id = s.act where s.name = k $f$;
  -- A reply to the post named, which is the reply's target: before 0694 that is what a reply waits on.
  create function public.aq_reply(k text, body text, of_post text default 'one') returns void language sql as $f$
    insert into public.aq select k, tests.act((select id from characters where name = 'Aq Ann'), 'post', a.thread, jsonb_build_object('body', body), a.id) from public.aq s join acts a on a.id = s.act where s.name = of_post $f$;
  create function public.aq_turn(k text, r text) returns text language sql as $f$
    select write_staff_turn(k, (select id from staff_sessions where staff = k), a.thread, a.id, array[a.id], 'Answering.', 0) ->> 'turn' from public.aq s join acts a on a.id = s.act where s.name = r $f$;
  do $x$
  declare t uuid := tests.thread('Aq thread'); k text; n text;
  begin
    perform tests.character(tests.account('aq-ann'), 'Aq Ann');
    foreach k in array array['one', 'two'] loop
      insert into characters (name, staff, staff_kind, debuted_at) values ('Aq ' || k, 'aq-' || k, 'persona', now());
      perform write_sessions((now() at time zone 'utc')::date, jsonb_build_array(jsonb_build_object('staff', 'aq-' || k, 'start', 0, 'end', 1440)));
      perform set_config('kayfabb.staff_act_at', (now() - interval '1 hour')::text, true);
      insert into public.aq values (k, (write_staff_act('aq-' || k, 'post', t, null, jsonb_build_object('body', 'Persona ' || k || ' speaks.')) ->> 'id')::uuid);
    end loop;
    perform set_config('kayfabb.staff_act_at', '', true);
    foreach n in array array['both', 'held', 'open', 'other'] loop
      perform public.aq_reply(n, public.aq_q('one') || ' ' || public.aq_q('two') || ' ' || n, case n when 'other' then 'two' else 'one' end);
    end loop;
  end $x$;`;

const sessions: { kill(): void }[] = [];

/** A psql of our own on the database, fed statement by statement. */
function held(url: string) {
  const child = spawn('psql', ['-X', '-qtA', '-v', 'ON_ERROR_STOP=1', url], { stdio: ['pipe', 'pipe', 'pipe'] });
  let out = '';
  let err = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { err += d; });
  const done = new Promise<number | null>((r) => child.on('close', r));
  let n = 0;
  const session = {
    send(text: string) { child.stdin.write(`${text}\n`); },
    async settled() {
      const mark = `<<${++n}>>`;
      child.stdin.write(`\\echo ${mark}\n`);
      for (let i = 0; !out.includes(mark); i++) {
        assert.ok(i < 2400 && child.exitCode === null, `no answer; err ${err}`);
        await new Promise((r) => setTimeout(r, 25));
      }
    },
    async close() { child.stdin.end(); assert.equal(await done, 0, err); },
    kill() { child.kill(); },
  };
  sessions.push(session);
  return session;
}

/** Waits for `many` sessions of this database to be waiting for a lock. */
const waitingFor = async (url: string, many: number, what: string) => {
  for (let i = 0; Number(psqlOn(url, "select count(*) from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'")) < many; i++) {
    assert.ok(i < 2400, what);
    await new Promise((r) => setTimeout(r, 25));
  }
};

function seeded(suffix: string) {
  const old = databaseBefore('0694', suffix);
  assert.equal(old.crossing, '0694_quotes_wait.sql');
  psqlOn(old.url, fs.readFileSync(path.join(root, 'supabase/tests/setup/fixtures.sql'), 'utf8'));
  psqlOn(old.url, SEED);
  const migration = old.remaining[0]!;
  /** The migration's text before and from `mark`. */
  const cut = (text: string, mark: string) => {
    const at = text.indexOf(mark);
    assert.ok(at > 0, `the migration has: ${mark}`);
    return [text.slice(0, at), text.slice(at)] as const;
  };
  return { old, migration, cut };
}

/** post_quotes' and pool_answered's grants, row-level security, triggers, constraints and indexes, without what this migration adds. */
const SHAPE = `select c.relname, c.relacl::text, c.relrowsecurity, c.relforcerowsecurity,
    (select string_agg(g.tgname || ':' || g.tgenabled::text, ',' order by g.tgname) from pg_trigger g where g.tgrelid = c.oid and not g.tgisinternal and g.tgname not in ('post_quotes_at', 'pool_answered_staff')),
    (select string_agg(x.conname || ' ' || pg_get_constraintdef(x.oid), ',' order by x.conname) from pg_constraint x where x.conrelid = c.oid and x.contype <> 'n' and x.conname <> 'pool_answered_pkey'),
    (select string_agg(i.indexname || ' ' || i.indexdef, ',' order by i.indexname) from pg_indexes i where i.tablename = c.relname and i.indexname not in ('post_quotes_quoted_at', 'pool_answered_pkey'))
  from pg_class c where c.oid in ('public.post_quotes'::regclass, 'public.pool_answered'::regclass) order by 1`;

/** Whether each post_quotes row has its Act's time, and each answer its turn's persona. */
const OFF = `select (select count(*) from post_quotes q where q.at is distinct from (select a.created_at from acts a where a.id = q.act))
  || ' ' || (select count(*) from pool_answered p where p.staff is distinct from (select t.staff from pool_turns t where t.id = p.turn))`;

const waits = (url: string, name: string, key: string) => psqlOn(url, `select count(*) > 0 from pool_waiting_rows(array['${key}'], now() - interval '1 day') w join aq s on s.act = w.act where s.name = '${name}'`) === 't';

test('0694 keeps who answered and what is quoted, and a reply answered by one persona then waits on the other', () => {
  const { old, migration } = seeded('answered');
  try {
    psqlOn(old.url, `select public.aq_turn('aq-one', 'both'); select public.aq_turn('aq-two', 'other');`);
    const shape = psqlOn(old.url, SHAPE);
    const rows = psqlOn(old.url, 'select act, n, quoted from post_quotes order by 1, 2');
    psqlOn(old.url, migration);
    assert.equal(psqlOn(old.url, "select string_agg(staff, ',' order by turn) from pool_answered"), 'aq-one,aq-two');
    assert.equal(psqlOn(old.url, 'select act, n, quoted from post_quotes order by 1, 2'), rows, 'the list is as it was');
    assert.equal(psqlOn(old.url, OFF), '0 0');
    assert.equal(psqlOn(old.url, SHAPE), shape, 'grants, row-level security, triggers, keys and indexes are as they were');
    assert.ok(!waits(old.url, 'both', 'aq-one'), 'the persona that answered waits no more');
    assert.ok(waits(old.url, 'both', 'aq-two'), 'the other quoted persona waits now');
    assert.equal(psqlOn(old.url, "select public.aq_turn('aq-two', 'both') is not null"), 't');
  } finally {
    old.drop();
  }
});

test('a staff turn whose old body is waiting as the migration lands completes, and its row has the persona', async () => {
  const { old, migration } = seeded('oldcall');
  try {
    const lock = held(old.url);
    lock.send("begin; select pg_advisory_xact_lock(hashtextextended('kayfabb-staff-turn:aq-one', 0));");
    await lock.settled();
    const turn = held(old.url);
    turn.send("select public.aq_turn('aq-one', 'held');");
    await waitingFor(old.url, 1, 'the turn never waited on its persona\'s lock');
    psqlOn(old.url, migration);
    lock.send('commit;');
    await lock.close();
    await turn.close();
    assert.equal(psqlOn(old.url, "select staff from pool_answered p join aq s on s.act = p.reply where s.name = 'held'"), 'aq-one');
  } finally {
    for (const s of sessions) s.kill();
    old.drop();
  }
});

test('the migration waits for a staff turn that has written and not committed, fills its row, and does not deadlock with it', async () => {
  const { old, migration, cut } = seeded('inturn');
  try {
    const turn = held(old.url);
    turn.send("begin; select public.aq_turn('aq-one', 'open');");
    await turn.settled();
    const [fill, rest] = cut(migration, 'alter table public.pool_answered add column');
    const m = held(old.url);
    m.send(fill);
    await m.settled();
    m.send(rest);
    await waitingFor(old.url, 1, 'the migration never waited for the turn');
    turn.send('commit;');
    await turn.close();
    await m.close();
    assert.equal(psqlOn(old.url, "select staff from pool_answered p join aq s on s.act = p.reply where s.name = 'open'"), 'aq-one');
    assert.equal(psqlOn(old.url, OFF), '0 0');
  } finally {
    for (const s of sessions) s.kill();
    old.drop();
  }
});

test('posts written as the migration runs are all listed, with their time: during the fill, in flight at the lock, and waiting on the list at the commit', async () => {
  const { old, migration, cut } = seeded('posts');
  try {
    const post = (name: string) => `select public.aq_reply('${name}', public.aq_q('one') || ' ${name}');`;
    // Two sessions that have listed a post already, so their trigger's insert is planned against the old table.
    const inFlight = held(old.url);
    inFlight.send(post('before in flight'));
    const late = held(old.url);
    late.send(post('before late'));
    await inFlight.settled();
    await late.settled();

    const [fill, rest] = cut(migration, 'alter table public.pool_answered add column');
    const locking = rest.indexOf('\n', rest.indexOf('\nlock table public.post_quotes') + 1) + 1;
    assert.ok(locking > 0, 'the migration locks the list');
    const m = held(old.url);
    m.send(fill);
    await m.settled();
    psqlOn(old.url, post('during'));
    inFlight.send(`begin; ${post('in flight')}`);
    await inFlight.settled();
    m.send(rest.slice(0, locking));
    await waitingFor(old.url, 1, 'the migration never waited for the write in flight');
    inFlight.send('commit;');
    await inFlight.close();
    await m.settled();
    late.send(post('late'));
    psqlOn(old.url, 'select 1');
    const fresh = held(old.url);
    fresh.send(post('fresh'));
    await waitingFor(old.url, 2, 'posts started under the lock did not wait');
    m.send(rest.slice(locking));
    await m.close();
    await late.close();
    await fresh.close();

    assert.equal(psqlOn(old.url, "select string_agg(s.name, ',' order by s.name) from aq s where s.name in ('during', 'in flight', 'late', 'fresh') and exists (select 1 from post_quotes q where q.act = s.act)"), 'during,fresh,in flight,late');
    assert.equal(psqlOn(old.url, OFF), '0 0');
  } finally {
    for (const s of sessions) s.kill();
    old.drop();
  }
});
