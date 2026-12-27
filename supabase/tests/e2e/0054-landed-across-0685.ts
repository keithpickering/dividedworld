/**
 * 0685_landed.sql fills `landed` from an instance that already holds rows of every kind, and catches up what is written while it runs (docs/plans/2026-12-27-log-page-reads-plan.md, Task 1).
 * On a database built from the migrations before 0685, the test instance's fixtures and rows of all 14 kinds are written. Then the migration is applied as a deploy applies it, but held before it asks for
 * its write locks: one play is written and committed during the first fill, and another is in flight when the locks are asked for (the migration waits for it). After the commit: every kind has a row,
 * both plays have theirs, and landed_drift() answers nothing. Then 0686 drops the index 0685 replaced: it tries again behind a long read, letting others through between tries,
 * and gives up in the end. A second test: a settlement or a seed in flight when 0685 asks for its locks, and both it and the migration finish.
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

const KINDS = ['beltBack', 'caught', 'close', 'duel', 'endCast', 'endMine', 'lost', 'moved', 'play', 'reversed', 'save', 'scoredAs', 'setEnd', 'write'];

/** Rows of every kind, as the writers leave them, on the schema before 0685. */
const SEED = `
  do $x$
  declare
    ann uuid := tests.account('lx-ann'); bob uuid := tests.account('lx-bob'); boss uuid := tests.account('lx-admin');
    a uuid := tests.character(ann, 'Lx Ann', 'alpha', now() - interval '60 days'); b uuid := tests.character(bob, 'Lx Bob', 'alpha', now() - interval '60 days');
    t uuid := tests.thread('Lx thread'); tm uuid := tests.thread('Lx moved'); mod uuid; sid bigint; applied timestamptz;
    pa uuid; pa2 uuid; pb uuid; k uuid; caught uuid; s_set uuid; s_back uuid; poll uuid; dplay uuid; sc uuid; aw uuid; aw2 uuid; t0 timestamptz := now() - interval '10 days';
  begin
    insert into admins (account) values (boss);
    insert into move_kinds (key, structural) values ('moveThread', false) on conflict do nothing;
    insert into characters (name, staff, staff_kind, debuted_at) values ('Lx Mod', 'lx-mod', 'persona', now()) returning id into mod;
    insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, scores_as, duel) values
      ('lxoff', 'Lx Off', 'salty', 'uncommon', 'cast', '{character}', interval '2 days', true, null),
      ('lxduel', 'Lx Duel', 'salty', 'legendary', 'cast', '{character}', interval '2 days', false, '{"banDays": 1, "restDays": 1}');
    pa := tests.post(a, t, 'A.'); pa2 := tests.post(a, t, 'A two.'); pb := tests.post(b, t, 'B.'); perform tests.post(a, tm, 'A opens.');
    k := tests.act(b, 'card', t, '{"card": "sweetie"}', pa);
    insert into effect_state (play, state, saved_by) values (k, '{}', a);
    insert into card_texts (play, version, text) values (k, pa, 'Words.');
    -- A back caught, one taken back.
    s_set := tests.act(a, 'set', t, '{}', pa2);
    insert into face_down (play, account, card, post, thread, round, ends_at) values (s_set, ann, 'sweetie', pa2, t, 1, now() + interval '1 day');
    perform tests.act(a, 'spring', t, jsonb_build_object('card', 'blot', 'trigger', 'cast', 'outcome', '{}'::jsonb, 'set', s_set), pa2);
    caught := tests.act(b, 'card', t, jsonb_build_object('card', 'splat', 'caught', s_set), pa2);
    insert into card_ledger (account, card, kind, act, price) values (bob, 'splat', 'played', caught, 7);
    s_back := tests.act(a, 'set', t, '{}', pa);
    insert into face_down (play, account, card, post, thread, round, ends_at) values (s_back, ann, 'sweetie', pa, t, 1, now() + interval '1 day');
    perform tests.act(a, 'take_back', t, jsonb_build_object('set', s_back), pa);
    perform set_config('kayfabb.card_end_writer', 'on', true);
    perform tests.act(null::uuid, 'card_end', t, '{"why": "reversed", "by": "admin"}', k);
    perform set_config('kayfabb.card_end_writer', '', true);
    poll := tests.act(a, 'poll', t, '{"question": "?", "options": ["a", "b"], "pick": 1, "secret": false, "closes_at": "2099-01-01T00:00:00Z"}', pa);
    perform tests.act(null::uuid, 'poll_close', t, '{"by": "admin"}', poll);
    perform set_config('kayfabb.staff_writer', 'on', true);
    perform tests.act(mod, 'move', t, jsonb_build_object('kind', 'moveThread', 'params', jsonb_build_object('thread', tm, 'board', (select id from boards where slug = 'the-system')), 'demand', null, 'expires_at', null));
    perform set_config('kayfabb.staff_writer', '', true);
    -- A settlement that decides a duel and names a class.
    insert into settlements (starts_at, ends_at, season) values (t0, t0 + interval '1 day', (select id from seasons where ends_at is null));
    sc := tests.act(b, 'card', t, jsonb_build_object('card', 'lxoff', 'message', '', 'config', '{"class": "beta"}'::jsonb, 'reach', 'character', 'character', a, 'ends', t0 + interval '2 days', 'starts', t0 + interval '1 day', 'targetName', 'x'), pa, t0 + interval '1 hour');
    insert into play_reach (play, reach, "character", ends_at) values (sc, 'character', a, t0 + interval '2 days');
    dplay := tests.act(a, 'card', t, jsonb_build_object('card', 'lxduel', 'message', '', 'config', '{}'::jsonb, 'reach', 'character', 'character', b, 'starts', t0 + interval '1 day', 'ends', t0 + interval '2 days', 'targetName', 'x'), pb, t0 + interval '2 hours');
    insert into play_reach (play, reach, "character", ends_at) values (dplay, 'character', b, t0 + interval '2 days');
    insert into duel_sides (play, "character", opens, closes) values (dplay, a, t0 + interval '1 day', t0 + interval '2 days'), (dplay, b, t0 + interval '1 day', t0 + interval '2 days');
    perform apply_settlement(t0 + interval '1 day', t0 + interval '2 days', '[]');
    -- A belt lost and come back.
    insert into trophy_kinds (key, name, belt) values ('lx-belt', 'Lx Belt', true);
    insert into trophy_awards (trophy, character, by, at) values ('lx-belt', a, 'admin', now() - interval '2 hours');
    insert into trophy_awards (trophy, character, by, at) values ('lx-belt', b, 'admin', now() - interval '1 hour') returning id into aw2;
    insert into trophy_reversals (award, by) values (aw2, boss);
  end $x$;`;

/** A play on a post, committed or left open by whoever runs it. */
const PLAY = (label: string) => `do $p$ declare a uuid := tests.character(tests.account('${label}'), '${label}'); t uuid := tests.thread('${label}'); p uuid := tests.post(a, t); c uuid := tests.character(tests.account('${label}-2'), '${label} 2');
  begin perform tests.act(c, 'card', t, '{"card": "sweetie"}', p); end $p$;`;

/** A psql of our own on the database, fed statement by statement. */
function held(url: string) {
  const child = spawn('psql', ['-X', '-qtA', '-v', 'ON_ERROR_STOP=1', url], { stdio: ['pipe', 'pipe', 'pipe'] });
  let out = '';
  let err = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { err += d; });
  const done = new Promise<number | null>((r) => child.on('close', r));
  let n = 0;
  return {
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
  };
}

test('0685 fills landed from the rows an instance holds, and catches up what is written while it runs', async () => {
  const old = databaseBefore('0685', 'landed');
  assert.equal(old.crossing, '0685_landed.sql');
  try {
    psqlOn(old.url, fs.readFileSync(path.join(root, 'supabase/tests/setup/fixtures.sql'), 'utf8'));
    psqlOn(old.url, SEED);
    const migration = old.remaining[0]!;
    const at = migration.indexOf('\nlock table public.acts');
    assert.ok(at > 0, 'the migration has its lock step');

    const m = held(old.url);
    m.send(migration.slice(0, at));
    await m.settled();
    psqlOn(old.url, PLAY('lx-during'));
    // Also during the fill: the effect saved again, and a belt given at an earlier time, which changes a `lost` row the fill already wrote.
    psqlOn(old.url, `update effect_state set saved_at = saved_at + interval '1 second';
      insert into trophy_awards (trophy, character, by, at) select 'lx-belt', id, 'admin', now() - interval '90 minutes' from characters where name = 'lx-during';`);
    const inFlight = held(old.url);
    inFlight.send(`begin;\n${PLAY('lx-flight')}`);
    await inFlight.settled();
    m.send(migration.slice(at));
    for (let i = 0; psqlOn(old.url, "select count(*) from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'") === '0'; i++) {
      assert.ok(i < 2400, 'the migration never waited for the write in flight');
      await new Promise((r) => setTimeout(r, 25));
    }
    inFlight.send('commit;');
    await inFlight.close();
    await m.close();

    assert.equal(psqlOn(old.url, 'select coalesce(jsonb_agg(to_jsonb(d)), \'[]\') from landed_drift() d'), '[]');
    assert.deepEqual(JSON.parse(psqlOn(old.url, 'select jsonb_agg(distinct what order by what) from landed')), KINDS.slice().sort());
    assert.equal(psqlOn(old.url, `select count(*) from landed l join acts k on k.id::text = l.ref join threads t on t.id = k.thread where l.what = 'play' and t.title in ('lx-during', 'lx-flight')`), '2');

    // 0685 leaves the index it replaces, for 0686.
    const there = "select to_regclass('public.acts_fall_for') is not null";
    assert.equal(psqlOn(old.url, there), 't');
    const drop = old.remaining[1]!;
    assert.match(drop, /acts_fall_for/);

    // A statement_timeout of the role's, shorter than the wait below: the loop is not cut by it.
    psqlOn(old.url, "do $d$ begin execute format('alter database %I set statement_timeout = %L', current_database(), '3s'); end $d$;");

    // A read that outlasts several tries.
    const reader = held(old.url);
    reader.send('begin;\nselect count(*) from acts;');
    await reader.settled();
    const dropping = held(old.url);
    dropping.send(drop);
    try {
      await new Promise((r) => setTimeout(r, 3500));
      // Between tries the drop is out of the queue, so another reader gets through while the first still holds its lock.
      for (let i = 0; i < 3; i++) psqlOn(old.url, "set statement_timeout = '8s';\nselect count(*) from acts;");
      await new Promise((r) => setTimeout(r, 3500));
      assert.equal(psqlOn(old.url, there), 't');
    } finally {
      // Ended whatever happened, or the reader's lock would outlive a failure.
      reader.send('commit;');
      await reader.close();
    }
    await dropping.close();
    assert.equal(psqlOn(old.url, there), 'f');
    // Safe to run again, and neither setting is left changed for the next file on the connection.
    const settings = 'show statement_timeout;\nshow lock_timeout;';
    assert.equal(psqlOn(old.url, `${drop}\n${settings}`), psqlOn(old.url, settings));

    // A read that never ends: the file gives up and says why. Its two minutes are cut to five seconds in this copy of the text, so the migration holds no knob for a test.
    const brief = drop.replace("interval '2 minutes'", "interval '5 seconds'");
    assert.notEqual(brief, drop, 'the file bounds its tries at two minutes');
    psqlOn(old.url, 'create index acts_fall_for on public.acts (id);');
    const stuck = held(old.url);
    stuck.send('begin;\nselect count(*) from acts;');
    await stuck.settled();
    try {
      assert.throws(() => psqlOn(old.url, brief), /lock timeout/);
      assert.equal(psqlOn(old.url, there), 't');
    } finally {
      stuck.send('commit;');
      await stuck.close();
    }
  } finally {
    old.drop();
  }
});

// The two writers that write a locked table before acts, each as far as the lock order goes: its own advisory lock, a write of that table, and, once the migration is waiting, a write of acts.
for (const [writer, table] of [['apply_settlement', 'scored_as'], ['seed_instance', 'trophy_kinds']] as const) {
  test(`0685 and a ${writer} in flight both finish`, async () => {
    const old = databaseBefore('0685', writer);
    try {
      const other = held(old.url);
      other.send(`begin;\nselect pg_advisory_xact_lock(hashtext('kayfabb.${writer}'));\ndelete from ${table} where false;`);
      await other.settled();
      const m = held(old.url);
      m.send(old.remaining[0]!);
      for (let i = 0; psqlOn(old.url, "select count(*) from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'") === '0'; i++) {
        assert.ok(i < 2400, 'the migration never waited for the writer in flight');
        await new Promise((r) => setTimeout(r, 25));
      }
      // Past deadlock_timeout, so that a cycle would abort the writer, the worse of the two.
      await new Promise((r) => setTimeout(r, 1500));
      other.send('delete from acts where false;\ncommit;');
      // Both ended before either is judged: a session left open would hold the test past a failure.
      const ended = await Promise.allSettled([other.close(), m.close()]);
      assert.deepEqual(ended.map((e) => (e.status === 'rejected' ? String(e.reason.message).match(/ERROR:.*/)?.[0] : 'finished')), ['finished', 'finished']);
      assert.equal(psqlOn(old.url, "select to_regclass('public.landed') is not null"), 't');
    } finally {
      old.drop();
    }
  });
}
