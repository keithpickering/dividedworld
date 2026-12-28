/**
 * 0689_post_quotes.sql lists what the posts an instance already holds quote, and catches up what is written while it runs (docs/plans/2026-12-28-staff-quotes-plan.md, Task 1).
 * On a database built from the migrations before 0689, posts, spins and an edit are written. Then the migration is applied as a deploy applies it, but held before it asks for its lock: one post is committed during the fill and another
 * is in flight when the lock is asked for (the migration waits for it). Once the migration holds the lock it is held again, and a third post starts: it waits for the commit and meets the trigger.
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

/** Posts of every shape, each with a name it is looked up by, and what post_quotes should then say (names, in order). */
const SEED = `
  create table public.pq_seed (name text primary key, act uuid not null, want text[] not null);
  do $x$
  declare
    a uuid := tests.character(tests.account('pqx-ann'), 'Pqx Ann'); b uuid := tests.character(tests.account('pqx-bob'), 'Pqx Bob');
    t uuid := tests.thread('Pqx thread'); bot uuid; p uuid; q uuid; r uuid; w uuid;
  begin
    insert into characters (name, staff, staff_kind, debuted_at) values ('Pqx Bot', 'pqx-bot', 'persona', now()) returning id into bot;
    p := tests.post(a, t, 'Alpha words.'); insert into pq_seed values ('p', p, '{}');
    q := tests.post(a, t, 'Bravo words.'); insert into pq_seed values ('q', q, '{}');
    r := tests.post(a, t, 'Charlie words.'); insert into pq_seed values ('r', r, '{}');
    w := tests.post(b, t, format('[quote=%s]Bravo words.[/quote] [quote=%s]Alpha words.[/quote] [quote=%s]Bravo words.[/quote]', q, p, q)); insert into pq_seed values ('two', w, '{q,p}');
    w := tests.post(b, t, format('[quote=%s]Alpha words.[/quote] Delta words.', p)); insert into pq_seed values ('n', w, '{p}');
    w := tests.post(a, t, format('[quote=%s][quote=%s]Alpha words.[/quote] Delta words.[/quote]', w, p)); insert into pq_seed values ('nested', w, '{n}');
    w := tests.post(b, t, format('[quote=%s]Alpha words.[/quote] [quote=%s]nobody wrote this[/quote] [quote=%s]Charlie words.[/quote]', p, q, r)); insert into pq_seed values ('forged', w, '{p,r}');
    w := tests.act(b, 'post', t, '{"body": "A plain reply."}', p); insert into pq_seed values ('targeted', w, '{p}');
    w := tests.act(b, 'post', t, jsonb_build_object('body', format('[quote=%s]Bravo words.[/quote]', q)), p); insert into pq_seed values ('targeted quoting', w, '{p,q}');
    w := tests.act(b, 'edit', t, jsonb_build_object('body', format('[quote=%s]Charlie words.[/quote]', r)), w); insert into pq_seed values ('edit', w, '{}');
    w := tests.post(b, t, format('[QUOTE=%s]Alpha words.[/QUOTE]', upper(p::text))); insert into pq_seed values ('capitals', w, '{p}');
    w := tests.act(b, 'spin', tests.thread('Pqx spun'), jsonb_build_object('body', format('[quote=%s]Alpha words.[/quote]', p)), r); insert into pq_seed values ('spin', w, '{p}');
    perform set_config('kayfabb.staff_writer', 'on', true);
    w := tests.act(bot, 'post', t, jsonb_build_object('body', format('[quote=%s]Bravo words.[/quote]', q)), p); insert into pq_seed values ('staff', w, '{q}');
    w := tests.act(bot, 'post', t, '{"body": "Noted."}', p); insert into pq_seed values ('staff bare', w, '{}');
    perform set_config('kayfabb.staff_writer', '', true);
  end $x$;`;

/** A post quoting `p`, named; committed or left open by whoever runs it. */
const POST = (name: string) => `insert into pq_seed select '${name}', tests.post((select id from characters where name = 'Pqx Bob'), x.thread, format('[quote=%s]Alpha words.[/quote]', x.id)), '{p}'
  from acts x where x.id = (select act from pq_seed where name = 'p');`;

/** The same of a spin. */
const SPIN = (name: string) => `insert into pq_seed select '${name}', tests.act((select id from characters where name = 'Pqx Bob'), 'spin', tests.thread('${name}'), jsonb_build_object('body', format('[quote=%s]Alpha words.[/quote]', x.id)), x.id), '{p}'
  from acts x where x.id = (select act from pq_seed where name = 'p');`;

/** The psql sessions a test opened, each ended when it is over. */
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
    /** Waits until everything sent has been answered. */
    async settled() {
      const mark = `<<${++n}>>`;
      child.stdin.write(`\\echo ${mark}\n`);
      for (let i = 0; !out.includes(mark); i++) {
        assert.ok(i < 2400 && child.exitCode === null, `no answer; err ${err}`);
        await new Promise((r) => setTimeout(r, 25));
      }
    },
    async close() { child.stdin.end(); assert.equal(await done, 0, err); },
    /** Ends a session a failed assertion left open, which would otherwise hold the file open for good. */
    kill() { child.kill(); },
  };
  sessions.push(session);
  return session;
}

const waitingFor = async (url: string, many: number, what: string) => {
  for (let i = 0; Number(psqlOn(url, "select count(*) from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'")) < many; i++) {
    assert.ok(i < 2400, what);
    await new Promise((r) => setTimeout(r, 25));
  }
};

const GRANTS = `select proacl::text from pg_proc where oid = 'bbcode_walk(text,uuid,uuid[],boolean)'::regprocedure`;

test('0689 lists what the posts an instance holds quote, and catches up what is written while it runs', async () => {
  const old = databaseBefore('0689', 'quotes');
  assert.equal(old.crossing, '0689_post_quotes.sql');
  try {
    psqlOn(old.url, fs.readFileSync(path.join(root, 'supabase/tests/setup/fixtures.sql'), 'utf8'));
    psqlOn(old.url, SEED);
    const grants = psqlOn(old.url, GRANTS);
    const migration = old.remaining[0]!;
    const lock = migration.indexOf('\nlock table public.acts');
    assert.ok(lock > 0, 'the migration has its lock step');
    const trigger = migration.indexOf('\n', migration.indexOf(';', lock)) + 1;

    const m = held(old.url);
    m.send(migration.slice(0, lock));
    await m.settled();
    // The fill holds no writer: a lock the file had taken by now would fail this at the lock timeout.
    psqlOn(old.url, POST('during'));
    psqlOn(old.url, SPIN('spun during'));
    const inFlight = held(old.url);
    inFlight.send(`begin;\n${POST('in flight')}`);
    await inFlight.settled();
    m.send(migration.slice(lock, trigger));
    await waitingFor(old.url, 1, 'the migration never waited for the write in flight');
    inFlight.send('commit;');
    await inFlight.close();
    await m.settled();
    // The migration now holds the lock. A post that starts here waits for the commit, and is listed by the trigger.
    const after = held(old.url);
    after.send(POST('after'));
    await waitingFor(old.url, 1, 'a post started under the lock did not wait');
    m.send(migration.slice(trigger));
    await m.close();
    await after.close();

    const got = psqlOn(old.url, `select s.name || ': ' || coalesce((select string_agg(coalesce(k.name, p.quoted::text), ',' order by p.n) from post_quotes p left join pq_seed k on k.act = p.quoted where p.act = s.act), '') from pq_seed s order by s.name`);
    const want = psqlOn(old.url, `select s.name || ': ' || array_to_string(s.want, ',') from pq_seed s order by s.name`);
    assert.equal(got, want);
    assert.equal(psqlOn(old.url, "select count(*) from pq_seed where name in ('during', 'spun during', 'in flight', 'after')"), '4');
    assert.equal(psqlOn(old.url, 'select count(*) from post_quotes p where not exists (select 1 from pq_seed s where s.act = p.act)'), '0');
    assert.equal(psqlOn(old.url, GRANTS), grants, 'bbcode_walk\'s grants are as they were');
  } finally {
    for (const s of sessions) s.kill();
    old.drop();
  }
});
