/**
 * 0800_staff_tags_wait.sql lists what the posts of the last 48 hours tag, and catches up what is written while it runs (docs/plans/2026-12-29-summoned-staff-plan.md, Task 1).
 * On a database built from the migrations before 0800, posts, a spin and an edit that tag a persona are written, inside the window and before it. Then the migration is applied as a deploy applies it, but held before it
 * asks for its lock: one post is committed during the fill and another is in flight when the lock is asked for (the migration waits for it). Once the migration holds the lock it is held again, and a third post starts:
 * it waits for the commit and meets the trigger.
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

/** Posts of every shape, each with a name it is looked up by, and whether persona_tags should then list it. */
const SEED = `
  create table public.pt_seed (name text primary key, act uuid not null, want boolean not null);
  do $x$
  declare
    a uuid := tests.character(tests.account('ptx-ann'), 'Ptx Ann'); t uuid := tests.thread('Ptx thread'); bot uuid; tag text; p uuid; w uuid;
  begin
    insert into characters (name, staff, staff_kind, debuted_at) values ('Ptx Bot', 'ptx-bot', 'persona', now() - interval '10 days') returning id into bot;
    tag := format('@[Ptx Bot](%s)', bot);
    w := tests.post(a, t, 'An hour ago ' || tag, now() - interval '1 hour'); insert into pt_seed values ('hour', w, true);
    w := tests.post(a, t, 'Near the edge ' || tag, now() - interval '47 hours'); insert into pt_seed values ('47h', w, true);
    w := tests.post(a, t, 'Past the edge ' || tag, now() - interval '49 hours'); insert into pt_seed values ('49h', w, false);
    w := tests.post(a, t, '[quote]' || tag || '[/quote] no', now() - interval '2 hours'); insert into pt_seed values ('quoted', w, false);
    p := tests.post(a, t, 'Nothing yet.', now() - interval '3 hours'); insert into pt_seed values ('plain', p, false);
    w := tests.act(a, 'edit', t, jsonb_build_object('body', 'Now ' || tag), p, now() - interval '2 hours'); insert into pt_seed values ('edit', w, false);
    w := tests.act(a, 'spin', tests.thread('Ptx spun'), jsonb_build_object('title', 'T', 'body', 'Spun at ' || tag), p, now() - interval '2 hours'); insert into pt_seed values ('spin', w, true);
  end $x$;`;

/** A post tagging the persona, named; committed or left open by whoever runs it. */
const POST = (name: string) => `insert into pt_seed select '${name}', tests.post((select id from characters where name = 'Ptx Ann'), tests.thread('${name}'), format('@[Ptx Bot](%s) ${name}', id)), true
  from characters where staff = 'ptx-bot';`;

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

test('0800 lists the tags of the last 48 hours, and catches up what is written while it runs', async () => {
  const old = databaseBefore('0800', 'tags');
  assert.equal(old.crossing, '0800_staff_tags_wait.sql');
  try {
    psqlOn(old.url, fs.readFileSync(path.join(root, 'supabase/tests/setup/fixtures.sql'), 'utf8'));
    psqlOn(old.url, SEED);
    const migration = old.remaining[0]!;
    const lock = migration.indexOf('\nlock table public.acts');
    assert.ok(lock > 0, 'the migration has its lock step');
    const trigger = migration.indexOf('\n', migration.indexOf(';', lock)) + 1;

    const m = held(old.url);
    m.send(migration.slice(0, lock));
    await m.settled();
    // The fill holds no writer: a lock the file had taken by now would fail this at the lock timeout.
    psqlOn(old.url, POST('during'));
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

    const got = psqlOn(old.url, 'select s.name || \': \' || exists (select 1 from persona_tags g where g.act = s.act) from pt_seed s order by s.name');
    const want = psqlOn(old.url, 'select s.name || \': \' || s.want from pt_seed s order by s.name');
    assert.equal(got, want);
    assert.equal(psqlOn(old.url, "select count(*) from pt_seed where name in ('during', 'in flight', 'after')"), '3');
    // Each row is its Act's own time and thread, and the waiting read finds the tags filled.
    assert.equal(psqlOn(old.url, 'select count(*) from persona_tags g join acts a on a.id = g.act where g.at is distinct from a.created_at or g.thread is distinct from a.thread'), '0');
    assert.equal(psqlOn(old.url, "select count(distinct w.act) from pool_waiting_rows(array['ptx-bot'], now() - interval '48 hours') w join pt_seed s on s.act = w.act and s.want"), psqlOn(old.url, 'select count(*) from pt_seed where want'));
  } finally {
    for (const s of sessions) s.kill();
    old.drop();
  }
});
