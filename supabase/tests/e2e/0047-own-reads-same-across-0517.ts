/**
 * 0517_reads_by_stretch.sql changes no answer for a player whose masks never moved (docs/plans/2026-12-21-the-pound-plan.md, Task 3). On a database of its own, built from the migrations before 0517, the test
 * instance's fixtures and the cold-read shapes (cold-shapes.ts) are written, with rows of this file's own for the reads those leave empty. Then, in one transaction (so `now()` is the same on both sides):
 * every read the migration rewrites is taken whole for every account as role authenticated, and as anon; the migration is applied; all are taken again. The test holds:
 *   - every answer is the same, compared as documents (a view's rows in no particular order);
 *   - every read in HELD answered at least one account with something, so an emptied fixture fails;
 *   - no signed-in read is an error, and anon gets a refusal or nothing;
 *   - nothing else changed: the only functions, views, policies and grants that differ are those reads, and my_stretches() is new; a replaced view or function keeps its columns, grants and options.
 * my_alerts and boot are not rewritten; they are read too, as callers of what is.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { databaseBefore } from './psql-db.ts';
import { makeShapes } from './cold-shapes.ts';
import { OWN_SEED as SEED } from './own-seed.ts';

const root = path.resolve(import.meta.dirname, '../../..');
const psqlOn = (url: string, text: string) =>
  execFileSync('psql', ['-v', 'ON_ERROR_STOP=1', '-qtAX', url, '-f', '-'], { input: text, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 }).trim();

/** The views 0517 replaces. */
const VIEWS = ['my_ballots', 'my_latest_ballots', 'my_poll_closes', 'my_veiled_posts', 'my_posts_played_on', 'my_posts_written_on', 'my_draws', 'my_walls_drawn_on', 'my_cards_ended', 'my_threads_moved',
  'my_group_moves', 'my_appeals', 'my_reports', 'my_reports_left', 'my_infractions', 'my_bans', 'my_falls_taken', 'my_duels', 'my_scored_as', 'my_followed_threads'];
/** The functions 0517 replaces, as the catalog names them. */
const FUNCTIONS = ['following_thread(uuid)', 'my_alerts_unread()', 'my_apologies(uuid)', 'my_hidden_version(uuid)', 'my_conduct_log(integer)', 'cosmetic_log_rows(timestamp with time zone,integer)',
  'log_page(timestamp with time zone)'];
const POLICY = 'policy class_history.own';

/** Each read, as one SQL expression that answers jsonb: a view's rows sorted by their own text; a function asked of every Act, thread or character it could be asked of, keeping what it answers. */
const rows = (from: string) => `(select coalesce(jsonb_agg(to_jsonb(r) order by to_jsonb(r)::text), '[]') from ${from} r)`;
const each = (list: string, call: string) => `(select coalesce(jsonb_object_agg(x, a), '{}') from (select x, ${call} as a from unnest(current_setting('own.${list}')::uuid[]) x) q where a is not null and a not in ('false'::jsonb, '[]'::jsonb))`;
const PAST = `now() - interval '2 hours'`;
const READS: Record<string, string> = {
  ...Object.fromEntries(VIEWS.map((v) => [v, rows(v)])),
  class_history: rows('(select "character", class_key, started_at, announce_act from class_history)'),
  following_thread: each('threads', `to_jsonb(following_thread(x))`),
  my_alerts_unread: `to_jsonb(my_alerts_unread())`,
  my_apologies: each('characters', rows('my_apologies(x)')),
  my_hidden_version: each('versions', `my_hidden_version(x)`),
  my_conduct_log: rows('my_conduct_log(100)'),
  cosmetic_log_rows: rows('cosmetic_log_rows()'),
  'cosmetic_log_rows, past': rows(`cosmetic_log_rows(${PAST})`),
  log_page: `log_page(null)`,
  'log_page, past': `log_page(${PAST})`,
  my_alerts: rows('my_alerts()'),
  boot: `to_jsonb(boot())`,
};
/** The reads that must answer at least one signed-in account with something, written out, so that a read dropped from READS is missed. */
const HELD = [
  'my_ballots', 'my_latest_ballots', 'my_poll_closes', 'my_veiled_posts', 'my_posts_played_on', 'my_posts_written_on', 'my_draws', 'my_walls_drawn_on', 'my_cards_ended', 'my_threads_moved',
  'my_group_moves', 'my_appeals', 'my_reports', 'my_reports_left', 'my_infractions', 'my_bans', 'my_falls_taken', 'my_duels', 'my_scored_as', 'my_followed_threads', 'class_history',
  'following_thread', 'my_alerts_unread', 'my_apologies', 'my_hidden_version', 'my_conduct_log', 'cosmetic_log_rows', 'cosmetic_log_rows, past', 'log_page', 'log_page, past', 'my_alerts', 'boot',
];

/** Every function, view, policy, trigger and grant of the public schema, keyed by what it is, valued by its whole definition (as e2e/0046 does). */
const CATALOG = `
  select jsonb_object_agg(k, v) from (
    select 'function ' || p.oid::regprocedure::text k, concat_ws(' | ', case when p.prokind in ('f', 'p') then pg_get_functiondef(p.oid) end, coalesce(p.proacl::text, 'default')) v
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
    union all
    select 'relation ' || c.relname, concat_ws(' | ', c.relkind::text, c.relacl::text, c.reloptions::text, c.relrowsecurity::text, case when c.relkind in ('v', 'm') then pg_get_viewdef(c.oid) end,
        (select string_agg(a.attname || '=' || a.attacl::text, ',' order by a.attname) from pg_attribute a where a.attrelid = c.oid and a.attacl is not null))
      from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r', 'v', 'm', 'S', 'p')
    union all
    select 'policy ' || tablename || '.' || policyname, concat_ws(' | ', permissive, roles::text, cmd, qual, with_check) from pg_policies where schemaname = 'public'
    union all
    select 'trigger ' || c.relname || '.' || t.tgname, pg_get_triggerdef(t.oid) || ' | ' || t.tgenabled::text from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and not t.tgisinternal
  ) x`;

/** What of a replaced view, function or policy must not change: everything about it but its body. */
const SHAPE = `
  select jsonb_object_agg(k, v) from (
    select 'function ' || p.oid::regprocedure::text k, jsonb_build_array(pg_get_function_arguments(p.oid), pg_get_function_result(p.oid), p.proacl::text, p.proconfig::text, p.provolatile, p.prosecdef, p.proisstrict,
        p.proleakproof, p.proparallel, p.procost, p.prorows, p.prolang, p.proowner) v
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
    union all
    select 'relation ' || c.relname, jsonb_build_array(c.relacl::text, c.reloptions::text, c.relowner,
        (select jsonb_agg(jsonb_build_array(a.attname, format_type(a.atttypid, a.atttypmod), a.attacl::text) order by a.attnum) from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped))
      from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'v'
    union all
    select 'policy ' || tablename || '.' || policyname, jsonb_build_array(permissive, roles::text, cmd, with_check) from pg_policies where schemaname = 'public'
  ) x`;

interface Taken { answers: Record<'before' | 'after', Record<string, Record<string, unknown>>>; catalog: Record<'before' | 'after', Record<string, string>>; shape: Record<'before' | 'after', Record<string, unknown>>; }

const nothing = (v: unknown) => v === null || v === false || v === 0 || (typeof v === 'object' && Object.keys(v as object).length === 0);
const refused = (v: unknown) => typeof v === 'string' && v.startsWith('ERROR ');
/** Whether an answer holds anything: a row, a yes, a count, or (a document such as log_page's) a list with something in it. */
const holds = (read: string, v: unknown): boolean => {
  if (refused(v) || nothing(v)) return false;
  if (read.startsWith('log_page')) return Object.values(v as Record<string, unknown>).some((x) => Array.isArray(x) && x.length > 0);
  return true;
};

test('0517 changes no answer of a player whose masks never moved, and nothing but the reads it rewrites', () => {
  const old = databaseBefore('0517', 'own');
  assert.equal(old.crossing, '0517_reads_by_stretch.sql');
  const run = (text: string) => psqlOn(old.url, text);
  try {
    run(fs.readFileSync(path.join(root, 'supabase/tests/setup/fixtures.sql'), 'utf8'));
    makeShapes(run);
    run(SEED);

    // Every account, and anon (''), asks each read; a read that fails answers with its error.
    const record = (phase: 'before' | 'after') => `
      do $r$
      declare who uuid; k text; q text; got jsonb;
      begin
        for who in select id from accounts union all select null loop
          for k, q in select key, value from jsonb_each_text(current_setting('own.reads')::jsonb) loop
            begin
              if who is null then perform tests.become_anon(); else perform tests.become(who); end if;
              execute 'select ' || q into got;
            exception when others then
              got := to_jsonb('ERROR ' || sqlstate || ' ' || sqlerrm);
            end;
            perform tests.unbecome();
            insert into pg_temp.own_answers values ('${phase}', coalesce((select u.email from auth.users u where u.id = who), 'anon'), k, got);
          end loop;
        end loop;
      end $r$;
      insert into pg_temp.own_catalog values ('${phase}', (${CATALOG}), (${SHAPE}));`;

    const out = run(`
      begin;
      create temp table own_answers (phase text, who text, read text, got jsonb);
      create temp table own_catalog (phase text, catalog jsonb, shape jsonb);
      select set_config('own.reads', $reads$${JSON.stringify(READS)}$reads$, true) \\g /dev/null
      select set_config('own.threads', (select array_agg(id)::text from threads), true), set_config('own.characters', (select array_agg(id)::text from characters), true),
        set_config('own.versions', (select array_agg(id)::text from acts where kind in ('post', 'edit')), true) \\g /dev/null
      ${record('before')}
      ${old.remaining[0]!}
      ${record('after')}
      select jsonb_build_object(
        'answers', (select jsonb_object_agg(phase, w) from (select phase, jsonb_object_agg(who, r) w from (select phase, who, jsonb_object_agg(read, got) r from pg_temp.own_answers group by phase, who) a group by phase) b),
        'catalog', (select jsonb_object_agg(phase, catalog) from pg_temp.own_catalog),
        'shape', (select jsonb_object_agg(phase, shape) from pg_temp.own_catalog))::text;
      rollback;`);
    const taken = JSON.parse(out.split('\n').pop()!) as Taken;
    const { before, after } = taken.answers;
    const who = Object.keys(before).sort();
    const players = who.filter((w) => w !== 'anon');
    for (const label of ['own-ann', 'own-bea', 'own-cat', 'own-dee', 'own-admin']) assert.ok(players.includes(`${label}@test.invalid`), `${label} was asked`);

    // Nothing is compared as two failures, and anon gets a refusal or nothing (boot is the front door's, and answers a visitor).
    const errors = players.flatMap((w) => Object.keys(READS).filter((k) => refused(before[w]![k])).map((k) => `${w} ${k}: ${before[w]![k] as string}`));
    assert.deepEqual(errors, [], `a signed-in read failed before 0517:\n${errors.join('\n')}`);
    const told = Object.keys(READS).filter((k) => k !== 'boot' && !refused(before.anon![k]) && !nothing(before.anon![k]));
    assert.deepEqual(told, [], `anon is answered by: ${told.join(', ')}`);

    assert.deepEqual(Object.keys(READS).sort(), [...HELD].sort(), 'every read taken is held to answer');
    const empty = HELD.filter((k) => !players.some((w) => holds(k, before[w]![k])));
    assert.deepEqual(empty, [], `no account is answered with anything by: ${empty.join(', ')}`);

    const differ = who.flatMap((w) => Object.keys(READS).flatMap((k) => {
      try {
        assert.deepStrictEqual(after[w]![k], before[w]![k]);
        return [];
      } catch {
        return [`${w} ${k}:\n    before ${JSON.stringify(before[w]![k]).slice(0, 600)}\n    after  ${JSON.stringify(after[w]![k]).slice(0, 600)}`];
      }
    }));
    assert.deepEqual(differ, [], `${differ.length} answers differ after 0517:\n${differ.join('\n')}`);

    const replaced = [...VIEWS.map((v) => `relation ${v}`), ...FUNCTIONS.map((f) => `function ${f}`), POLICY].sort();
    const c = taken.catalog;
    assert.deepEqual(Object.keys(c.before).filter((k) => !(k in c.after)), [], 'nothing was removed');
    assert.deepEqual(Object.keys(c.after).filter((k) => !(k in c.before)), ['function my_stretches()'], 'only my_stretches is new');
    assert.deepEqual(Object.keys(c.before).filter((k) => k in c.after && c.after[k] !== c.before[k]).sort(), replaced, 'only the reads changed');
    const reshaped = replaced.filter((k) => JSON.stringify(taken.shape.after[k]) !== JSON.stringify(taken.shape.before[k]))
      .map((k) => `${k}:\n    before ${JSON.stringify(taken.shape.before[k])}\n    after  ${JSON.stringify(taken.shape.after[k])}`);
    assert.deepEqual(reshaped, [], `a replaced view or function lost its columns, grants or options:\n${reshaped.join('\n')}`);

    console.log(`0517: ${players.length} accounts and anon, ${Object.keys(READS).length} reads each, equal across the migration; accounts answered, per read: ${HELD.map((k) => `${k} ${players.filter((w) => holds(k, before[w]![k])).length}`).join(', ')}`);
  } finally {
    old.drop();
  }
});
