/**
 * 1020_threads_started.sql counts the threads an instance's characters have already started, once each, while players write (docs/plans/2027-01-01-profiles-and-people-plan.md, Task 1).
 * On a database built from the migrations before 1020, threads are started and replied to. One more thread is in flight when the migration asks for its lock, which waits for it, and one starts while the lock is held: it
 * waits for the commit and meets the new trigger. Two author veils are live when it runs, one on an opening post and one on a reply: each says which it is on, and the count shown is moved by the first alone.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { databaseBefore } from './psql-db.ts';

const root = path.resolve(import.meta.dirname, '../../..');
const psqlOn = (url: string, text: string) =>
  execFileSync('psql', ['-v', 'ON_ERROR_STOP=1', '-qtAX', url, '-f', '-'], { input: text, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();

const SEED = `
  do $x$
  declare
    a uuid := tests.character(tests.account('tsa-ann'), 'Tsa Ann'); b uuid := tests.character(tests.account('tsa-bob'), 'Tsa Bob'); t uuid := tests.thread('Tsa one'); p uuid; two uuid; reply uuid;
  begin
    p := tests.post(a, t, 'Opening.');
    two := tests.post(a, tests.thread('Tsa two'), 'Opening.');
    reply := tests.post(a, t, 'A reply.');
    perform tests.post(b, t, 'Only a reply.');
    perform tests.act(b, 'spin', tests.thread('Tsa spun'), '{"title": "Tsa spun", "body": "Spun."}', p);
    insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil, stack) values ('tsaveil', 'Tsa Veil', 'salty', 'rare', 'cast', '{post}', interval '3 days', 'author', 1);
    foreach p in array array[two, reply] loop
      insert into post_veils (play, post, veil, author, ends_at)
      values (tests.act(b, 'card', (select thread from acts where id = p), jsonb_build_object('card', 'tsaveil', 'message', '', 'config', '{}'::jsonb, 'layer', 1, 'ends', now() + interval '1 day'), p), p, 'author', a, now() + interval '1 day');
    end loop;
  end $x$;`;

const START = (name: string, title: string) => `select tests.post((select id from characters where name = '${name}'), tests.thread('${title}'), 'Opening.');`;

/** A psql of our own on the database, fed statement by statement. */
const sessions: { kill(): void }[] = [];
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

const waitingFor = async (url: string, many: number, what: string) => {
  for (let i = 0; Number(psqlOn(url, "select count(*) from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'")) < many; i++) {
    assert.ok(i < 2400, what);
    await new Promise((r) => setTimeout(r, 25));
  }
};

test('1020 counts the threads already started, and once each those written while it runs', async () => {
  const old = databaseBefore('1020', 'threads');
  assert.equal(old.crossing, '1020_threads_started.sql');
  try {
    psqlOn(old.url, fs.readFileSync(path.join(root, 'supabase/tests/setup/fixtures.sql'), 'utf8'));
    psqlOn(old.url, SEED);
    const migration = old.remaining[0]!;
    const lock = migration.indexOf('\nlock table public.acts');
    assert.ok(lock > 0, 'the migration has its lock step');
    const taken = migration.indexOf('\n', migration.indexOf(';', lock)) + 1;

    const inFlight = held(old.url);
    inFlight.send(`begin;\n${START('Tsa Bob', 'Tsa in flight')}`);
    await inFlight.settled();
    const m = held(old.url);
    m.send(migration.slice(0, taken));
    await waitingFor(old.url, 1, 'the migration never waited for the write in flight');
    inFlight.send('commit;');
    await inFlight.close();
    await m.settled();
    const after = held(old.url);
    after.send(START('Tsa Ann', 'Tsa after'));
    await waitingFor(old.url, 1, 'a thread started under the lock did not wait');
    m.send(migration.slice(taken));
    await m.close();
    await after.close();

    assert.equal(psqlOn(old.url, "select string_agg(k.name || ' ' || coalesce(to_jsonb(c) ->> 'threads', '?') || ' of ' || c.posts, ', ' order by k.name) from character_post_counts_base c join characters k on k.id = c.character where k.name like 'Tsa %'"),
      'Tsa Ann 3 of 4, Tsa Bob 1 of 2');
    assert.equal(psqlOn(old.url, "select string_agg(k.name || ' ' || coalesce(to_jsonb(c) ->> 'threads', '?') || ' of ' || c.posts, ', ' order by k.name) from character_post_counts c join characters k on k.id = c.character where k.name = 'Tsa Ann'"),
      'Tsa Ann 2 of 2', 'the veils live across the migration hide one thread and two posts');
  } finally {
    for (const s of sessions) s.kill();
    old.drop();
  }
});
