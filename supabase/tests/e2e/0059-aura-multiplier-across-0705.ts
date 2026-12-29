/**
 * The release of the Aura multiplier over a database that already settles (supabase/migrations/0705_aura_multiplier.sql; docs/plans/2026-12-27-aura-multiplier-plan.md, Task 4). The nightly release runs the migrations
 * first, so for a while the deployed settle function meets the new database. It counts by the input's multiplier and never sends it: the stand-in here is today's core with `multiplier` taken off its call. On databases
 * of their own, built from the migrations before 0705 with Divided World seeded, its multiplier's numbers among them:
 *   - settlements and a paid vote already held, and a window claimed and its input read before the migration, which the old call applies after it; the new core then settles the next window at what that one set, and the
 *     votes paid before the migration move at 1;
 *   - three missed windows after the migration: the old run settles the first at 1, is refused at the second and stops with nothing half done, and the new core settles the rest in order, each once.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { databaseBefore, psqlDb, scratchSeed, sql } from './psql-db.ts';
import { runSettlement } from '../../functions/settle/core.ts';
import { instance } from '../../functions/_shared/instance.ts';
import type { Db } from '../../functions/_shared/rpc.ts';

const root = path.resolve(import.meta.dirname, '../../..');
const DAY = 24;
/**
 * Numbers that leave a week's multiplier near one more than its posts, with a reaction or two, so that each window sets another. The jobs' graces name the settlement alone:
 * a database before 0705 refuses a job a later migration adds.
 */
const twice = { ...instance, settings: { ...instance.settings, jobGraceMinutes: { 'kayfabb-settle': 30 }, auraMultiplier: { reactionsPerPost: 100, days: 7, typicalPosts: 1, least: 0.25, most: 10 } } };

/** The deployed settle's call: the same run, with `multiplier` left off what it sends. `before` runs once, ahead of the first apply_settlement. */
function oldCall(db: Db, before: () => void = () => {}): Db {
  let ran = false;
  return {
    async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
      if (fn !== 'apply_settlement') return db.rpc<T>(fn, args);
      if (!ran) { ran = true; before(); }
      const { multiplier: _, ...rest } = args;
      return db.rpc<T>(fn, rest);
    },
  };
}

/** A database before 0705 with the fixtures, the instance and three players, and this file's `sql` and `psqlDb` pointed at it until `done`. */
async function world(suffix: string) {
  const old = databaseBefore('0705', suffix);
  assert.equal(old.crossing, '0705_aura_multiplier.sql');
  const scratch = process.env.KAYFABB_SCRATCH_URL;
  process.env.KAYFABB_SCRATCH_URL = old.url;
  const done = () => { process.env.KAYFABB_SCRATCH_URL = scratch; old.drop(); };
  const run = (text: string) => {
    const ran = spawnSync('psql', ['-v', 'ON_ERROR_STOP=1', '-qtAX', old.url, '-f', '-'], { input: text, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (ran.status !== 0) throw new Error(`psql: ${ran.stderr.trim()}`);
  };
  run(fs.readFileSync(path.join(root, 'supabase/tests/setup/fixtures.sql'), 'utf8'));
  const db = psqlDb();
  await db.rpc('seed_instance', { payload: scratchSeed(twice) });
  const start = sql(`select to_jsonb(min(starts_at))#>>'{}' from seasons`);
  const at = (hours: number) => new Date(Date.parse(start) + hours * 3_600_000).toISOString();
  const ids = JSON.parse(sql(`
    with u as (insert into auth.users (email) select 'am-' || x || '@test.invalid' from unnest(array['heel', 'fan', 'late', 'third']) x returning id, email),
    a as (insert into accounts (id, created_at) select id, '${at(-48)}' from u returning id)
    select json_object_agg(substr(split_part(email, '@', 1), 4), id) from u`)) as Record<string, string>;
  const characters = JSON.parse(sql(`
    with c as (insert into characters (owner, name, created_at, debuted_at) values
      ('${ids.heel}', 'Am Heel', '${at(-48)}', '${at(-48)}'), ('${ids.fan}', 'Am Fan', '${at(-48)}', '${at(-48)}'), ('${ids.late}', 'Am Late', '${at(-48)}', '${at(-48)}'), ('${ids.third}', 'Am Third', '${at(-48)}', '${at(-48)}')
      returning id, name),
    h as (insert into class_history (character, class_key, started_at) select id, case name when 'Am Heel' then 'heel' else 'face' end, '${at(-48)}' from c returning 1)
    select json_object_agg(lower(substr(name, 4)), id) from c`)) as Record<string, string>;
  const thread = sql(`insert into threads (board, title) select id, 'Across' from boards where slug = 'general' returning id`);
  const post = (hours: number) => sql(`insert into acts (character, kind, thread, payload, created_at) values ('${characters.heel}', 'post', '${thread}', '{"body": "x"}', '${at(hours)}') returning id`);
  const react = (act: string, who: string, kind: string, slot: number, hours: number) => sql(`insert into reactions (act, reactor_character, reactor_account, kind, slot, created_at)
    values ('${act}', '${characters[who]}', '${ids[who]}', '${kind}', ${slot}, '${at(hours)}')`);
  const heat = (hours: number) => Number(sql(`select coalesce(sum(l.amount), 0) from ledger l join settlements s on s.id = l.settlement where l.character = '${characters.heel}' and l.reason = 'heel.drewHeat' and s.ends_at = '${at(hours)}'`));
  const columns = () => JSON.parse(sql(`select coalesce(json_agg(json_build_array(multiplier, next_multiplier) order by ends_at), '[]') from settlements`)) as [number | null, number | null][];
  /** Everything a settlement writes, as one string. */
  const books = () => sql(`select concat_ws(' ', (select count(*) from settlements), (select count(*) from ledger), (select coalesce(sum(amount), 0) from ledger), (select coalesce(sum(balance), 0) from wallets),
    (select count(*) from wallet_events), (select count(*) from paid_votes), (select count(*) from crowd_paid))`);
  return { old, db, run, at, ids, post, react, heat, columns, books, done };
}

test('a window claimed and read before 0705 is applied by the old call after it, and the new code settles the next at what it set, a vote paid before moving at 1', async () => {
  const w = await world('claimed');
  try {
    const { db, at, post, react, heat, columns } = w;
    const p = post(1);
    react(p, 'fan', 'tomato', 1, 2);
    assert.equal((await runSettlement(db, instance, at(DAY))).status, 'applied');
    assert.equal(heat(DAY), 20, 'a vote paid before the migration');

    // The second window: claimed and read by the old database, applied by the old call on the new one.
    post(DAY + 1);
    react(p, 'late', 'tomato', 1, DAY + 2);
    const out = await runSettlement(oldCall(db, () => w.run(w.old.remaining[0]!)), instance, at(2 * DAY));
    assert.equal(out.status, 'applied', JSON.stringify(out));
    assert.equal(heat(2 * DAY), 20, 'counted at 1, as it was read');
    const [first, second] = columns();
    assert.deepEqual(first, [null, null], 'a settlement from before holds neither');
    assert.equal(second![0], null, 'the old call records none');
    const next = second![1]!;
    assert.ok(next > 1, `the second window sets the third's: ${next}`);

    // The third: the new code. The Fan's shrug moves half of the vote paid before the migration, at 1; a new vote is paid at what is in force.
    react(p, 'fan', 'folded-hands', 2, 2 * DAY + 1);
    react(p, 'third', 'tomato', 1, 2 * DAY + 2);
    assert.equal((await runSettlement(db, instance, at(3 * DAY))).status, 'applied');
    assert.equal(columns()[2]![0], next);
    assert.equal(heat(3 * DAY), Math.round(20 * next) - 10, 'the new vote at the multiplier, the old vote\'s half taken back as it was paid');

    assert.equal((await runSettlement(db, instance, at(3 * DAY))).status, 'nothing to settle');
    assert.equal((await db.rpc<{ applied: boolean; reason?: string }>('apply_settlement', { window_start: at(DAY), window_end: at(2 * DAY), entries: [] })).reason, 'already settled');
    assert.equal(columns().length, 3, 'nothing is settled twice');
  } finally {
    w.done();
  }
});

test('three missed windows after 0705: the old run settles the first at 1 and is refused at the second, and the new code settles the rest in order, each once', async () => {
  const w = await world('missed');
  try {
    const { db, at, post, react, columns, books, heat } = w;
    const p = post(1);
    react(p, 'fan', 'tomato', 1, 2);
    assert.equal((await runSettlement(db, instance, at(DAY))).status, 'applied');
    w.run(w.old.remaining[0]!);
    for (const day of [1, 2, 3]) react(post(day * DAY + 1), 'late', 'tomato', 1, day * DAY + 2);

    const refused = /apply_settlement: this window counts at [0-9.]+ and the call sends no multiplier: the settle function is older than the database, and the next run of the new one settles it/;
    await assert.rejects(runSettlement(oldCall(db), instance, at(4 * DAY)), refused);
    assert.equal(columns().length, 2, 'the first of the three is settled, and no more');
    const set = columns()[1]!;
    assert.equal(set[0], null);
    assert.ok(set[1]! > 1, `it sets one that is not 1: ${set[1]}`);
    const held = books();
    await assert.rejects(runSettlement(oldCall(db), instance, at(4 * DAY)), refused, 'the old function is refused again');
    assert.equal(books(), held, 'and writes nothing');

    // The new function: the claim the refused run left on the second window stops nothing.
    const out = await runSettlement(db, instance, at(4 * DAY));
    assert.equal(out.status, 'applied', JSON.stringify(out));
    assert.equal(out.status === 'applied' && out.windows.length, 2);
    const all = columns();
    assert.equal(all.length, 4);
    assert.equal(all[2]![0], all[1]![1], 'the second counts by what the first set');
    assert.equal(all[3]![0], all[2]![1], 'the third by what the second set');
    assert.notEqual(all[3]![0], all[2]![0], 'and the two differ');
    assert.equal(heat(3 * DAY), Math.round(20 * all[2]![0]!));
    assert.equal(heat(4 * DAY), Math.round(20 * all[3]![0]!));

    const after = books();
    assert.equal((await runSettlement(db, instance, at(4 * DAY))).status, 'nothing to settle');
    assert.equal(books(), after, 'a run again settles nothing');
  } finally {
    w.done();
  }
});
